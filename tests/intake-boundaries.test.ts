import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { classifyCompanySupport } from "@/domain/company-support";
import { classifyPostAnswerFeedback, explicitFeedbackChoice } from "@/domain/feedback";
import { extractText } from "@/domain/text";
import { resetSupportTestStore } from "@/lib/support-repository";
import { continueConversation } from "@/services/conversation";
import { previewSupport, submitSupport } from "@/services/support";

beforeEach(() => {
  vi.stubEnv("AI_PROVIDER", "mock");
  vi.stubEnv("MONGODB_URI", "");
  resetSupportTestStore();
});
afterEach(() => vi.unstubAllEnvs());

const guest = (rawText: string) => ({ requesterMode: "guest", rawText, fields: {}, confirmed: false, idempotencyKey: crypto.randomUUID() });
const urgent = { action: "ESCALATE", ruleIds: ["COMPANY-WORKPLACE_SAFETY-URGENT"] };
it.each([
  ["DEVICE_BOOT", "DEVICE_PRINTER", "symptom", "Có khói ở văn phòng."],
  ["DEVICE_BOOT", "DEVICE_PRINTER", "symptom", "Máy in bốc cháy."],
  ["DEVICE_BOOT", "DEVICE_PRINTER", "symptom", "Printer on fire."],
  ["SECURITY", "PHISHING_REPORT", "issue", "Có khói ở văn phòng."],
  ["OTHER", "UNKNOWN_SUPPORT_REQUEST", "summary", "Có khói ở văn phòng."],
])("routes a hazard reported in %s %s %s: %s", async (serviceGroup, intentLabel, field, message) => {
  const preview = await previewSupport({ ...guest(""), mode: "structured", serviceGroup, fields: { intentLabel, [field]: message } });
  expect(preview.decision).toMatchObject(urgent);
  expect(preview.assistance).toBeNull();
  const saved = await submitSupport({ ...preview.input, confirmed: true });
  expect(saved.status).toBe("ESCALATED");
  expect(saved.decision).toMatchObject(urgent);
});
it("prioritizes an urgent symptom over an otherwise routine description", async () => {
  const preview = await previewSupport({ ...guest("Máy in offline"), mode: "structured", serviceGroup: "DEVICE_BOOT",
    fields: { intentLabel: "DEVICE_PRINTER", symptom: "Có khói ở văn phòng" } });
  expect(preview.decision).toMatchObject(urgent);
});
it.each(["Máy in đang cháy.", "Máy in cháy rồi.", "Printer on fire.", "My printer is on fire.",
  "There is smoke coming from my printer.", "Smoke from the printer.", "My printer is smoking."])(
  "does not offer ordinary diagnostics for %s", async text => {
    const preview = await previewSupport(guest(text));
    expect(preview.decision).toMatchObject(urgent);
    expect(preview.assistance).toBeNull();
  });
it.each(["Máy in đang chạy.", "Máy in không cháy.", "Máy in không bị cháy.", "Máy in không đang cháy.",
  "My printer is not on fire.", "My printer isn't on fire.", "Printer isn’t on fire.", "Máy in chạy rồi.", "There is no smoke coming from my printer.", "Printer is not smoking."])(
  "does not infer fire from %s", text => { expect(classifyCompanySupport(text)?.urgent).not.toBe(true); });

async function reply(question: string) {
  const row = await submitSupport({ ...guest("VPN không kết nối"), confirmed: true });
  return continueConversation(row.id, { question, version: row.version });
}
it.each(["It isn't fixed.", "It wasn’t fixed.", "I haven't solved it.", "It wasn't fixed.", "It hasn’t been fixed.",
  "I couldn't get it fixed.", "It is not fixed."])("rejects a negated resolution: %s", async question => {
    expect.soft(explicitFeedbackChoice(question)).toBeNull();
    expect.soft(classifyPostAnswerFeedback(question)).toBe("neutral");
    const row = await reply(question);
    expect.soft(row.status).not.toBe("COMPLETED");
    expect.soft(row.feedback.at(-1)?.choice).toBe("STILL_BROKEN");
    expect.soft(row.canonical?.intentLabel).toBe("VPN_NOT_CONNECTING");
    expect(row.knowledgeCandidate).toBeUndefined();
  });
it.each(["Đừng chuyển cho nhân viên.", "Tôi chưa muốn chuyển cho nhân viên.", 'Ví dụ: "chuyển cho nhân viên".', '"chuyển cho nhân viên".', "'chuyển cho nhân viên'",
  "Đừng chuyển admin.", "Tôi chưa muốn chuyển admin.", "Don’t transfer me to a human agent.", "Don't transfer me to an agent.", "I don’t want to speak to support.", 'For example: "transfer to a human agent".'])(
  "does not hand off a refusal or example: %s", async question => {
    expect.soft(explicitFeedbackChoice(question)).toBeNull();
    const row = await reply(question);
    expect(row.status).toBe("AUTO_APPROVED");
    expect(row.events.at(-1)?.action).not.toBe("HANDOFF");
  });
it("does not let a refusal cancel an independent risk", async () => {
  expect((await reply("Đừng chuyển cho nhân viên. Máy in bốc cháy.")).decision).toMatchObject(urgent);
});
it("honors a real outcome and a later, independent request for a person", async () => {
  expect((await reply("It works now.")).status).toBe("COMPLETED");
  expect((await reply("Nhờ nhân viên hỗ trợ.")).status).toBe("ESCALATED");
  expect(explicitFeedbackChoice("Đừng chuyển admin. Nhờ nhân viên hỗ trợ.")).toBe("ADMIN");
});

it.each([
  { rawText: "a".repeat(5987) + " a@b.co", fields: {} },
  { rawText: "VPN không kết nối", fields: { reason: "a".repeat(290) + " a@b.co" } },
])("rejects an oversized masked value at preview time", async body => {
  await expect(previewSupport({ ...guest(""), ...body })).rejects.toMatchObject({ name: "ZodError" });
});
it.each([
  { rawText: "\u200B VPN không kết nối", fields: {} },
  { rawText: "Máy in offline", fields: { symptom: "\u200B giấy kẹt \u200B" } },
])("round trips masked values with invisible edges", async body => {
  const preview = await previewSupport({ ...guest(""), ...body });
  const row = await submitSupport({ ...preview.input, confirmed: true });
  expect(row.input.rawText).toBe(preview.input.rawText);
  expect(row.input.fields).toEqual(preview.input.fields);
});

it.each(["non_sensitive", "synthetic", "confidential", "customer"])("treats %s explicitly when suggesting duration", async dataSensitivity => {
  const preview = await previewSupport({ ...guest(""), mode: "structured", serviceGroup: "GIT_PERMISSION", fields: {
    intentLabel: "GIT_READ_ACCESS", permission: "read-only", provider: "github", repository: "demo/docs",
    environment: "staging", dataSensitivity,
  } });
  if (["non_sensitive", "synthetic"].includes(dataSensitivity)) expect(preview.durationProposal?.hours).toBe(8);
  else expect(preview.durationProposal).toBeNull();
  expect(preview.canonical.entities.duration).toBeUndefined();
  expect(preview.decision.action).not.toBe("AUTO_APPROVE");
});
it.each(["0,5 giờ", "1,5 giờ", "1,25 hours", "0.5 giờ", "0,5 phút"])("preserves the whole duration %s", async value => {
  const preview = await previewSupport(guest(`Xin quyền read-only GitHub repo demo/docs trong ${value} để xem tài liệu`));
  expect(preview.canonical.entities.duration).toBe(value.replace(",", "."));
  expect(preview.decision.action).not.toBe("AUTO_APPROVE");
});
it("keeps a labelled decimal interval intact and ambiguous ranges unresolved", () => {
  expect(extractText("GitHub repo demo/docs; TTL: 0,5 giờ").entities.duration).toBe("0.5 giờ");
  expect(extractText("GitHub repo demo/docs trong 0,5 đến 1,5 giờ").entities.duration).toContain("đến");
});
it.each([".", ","])("preserves resource decimals with %s", async sep => {
  const text = `Need VM with 0${sep}5 vCPU, 1${sep}5 GB RAM and 15${sep}5 GB disk for 8 hours to test synthetic data in sandbox.`;
  const preview = await previewSupport(guest(text));
  expect(preview.canonical.entities).toMatchObject({ cpu: "0.5", ram: "1.5", disk: "15.5" });
  expect(preview.decision.action).not.toBe("AUTO_APPROVE");
  expect(extractText(`VM disk 15${sep}5 GB`).entities.disk).toBe("15.5");
  expect(extractText(`Need 0${sep}5 GPU`).entities.quantity).toBe("0.5");
});

it("keeps independent export risk when a structured symptom reports an emergency", async () => {
  const preview = await previewSupport({ ...guest(""), mode: "structured", serviceGroup: "DATABASE", fields: {
    intentLabel: "DATABASE_EXPORT", symptom: "Máy in bốc cháy", dataSensitivity: "customer",
  } });
  expect(preview.canonical.intentLabel).toBe("SAFETY_EMERGENCY");
  expect(preview.canonical.riskSignals).toContain("DATA_EXPORT");
  expect(preview.decision.action).toBe("ESCALATE");
});
