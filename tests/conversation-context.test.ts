import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { explicitFeedbackChoice } from "@/domain/feedback";
import { resetSupportTestStore } from "@/lib/support-repository";
import { continueConversation } from "@/services/conversation";
import { feedbackSupport } from "@/services/review";
import { previewSupport, submitSupport } from "@/services/support";

beforeEach(() => {
  vi.stubEnv("AI_PROVIDER", "mock");
  vi.stubEnv("MONGODB_URI", "");
  resetSupportTestStore();
});
afterEach(() => vi.unstubAllEnvs());

const guest = (rawText: string) => ({ requesterMode: "guest", rawText, confirmed: true, idempotencyKey: crypto.randomUUID() });
const start = () => submitSupport(guest("Làm sao khôi phục tài khoản Google"));
const asked = [
  "Tôi muốn gặp nhân viên hỗ trợ", "Cho mình gặp nhân viên.", "Tôi cần gặp người hỗ trợ!",
  "Mình muốn được gặp nhân viên hỗ trợ.", "Tôi muốn nói chuyện với nhân viên",
  "I need to speak with a human", "Can I talk to a person?", "I would like to speak to a human.",
  "Please let me talk with a human agent.", "I want to speak to a human agent.",
];

it.each(asked)("hands off an explicit request without requiring frustration: %s", async question => {
  const row = await start();
  expect(row.canonical?.intentLabel).toBe("CHAT_GOOGLE_RECOVERY");
  expect.soft(explicitFeedbackChoice(question)).toBe("ADMIN");
  const next = await continueConversation(row.id, { version: row.version, question });
  expect(next.status).toBe("ESCALATED");
  expect(next.decision?.ruleIds).toContain("HANDOFF-001");
  expect(next.assistance).toEqual(row.assistance);
});
it.each(["Tôi muốn gặp nhân viên hỗ trợ", "I need to speak with a human"])(
  "applies the same explicit intent at intake and on the feedback route: %s", async replyText => {
    const first = await submitSupport(guest(replyText));
    expect.soft(first.decision?.ruleIds).toContain("HANDOFF-001");
    const row = await start();
    const next = await feedbackSupport(row.id, { version: row.version, choice: "ADMIN", replyText });
    expect(next.events.at(-1)?.action).toBe("HANDOFF");
    expect(next.status).toBe("ESCALATED");
  });
it.each([
  "Tôi không muốn gặp nhân viên hỗ trợ.", "Tôi chưa cần gặp người hỗ trợ.", "Đừng cho tôi gặp nhân viên.",
  "Tôi đã gặp nhân viên hỗ trợ.", 'Ví dụ: "Tôi muốn gặp nhân viên hỗ trợ".',
  "I don't want to speak with a human.", "I do not need to talk to a person.",
  "I spoke with a human yesterday.", 'For example: "I need to speak with a human."',
])("does not infer a request from a refusal, example or past interaction: %s", async question => {
  expect(explicitFeedbackChoice(question)).toBeNull();
  const row = await start();
  const next = await continueConversation(row.id, { version: row.version, question });
  expect(next.decision?.ruleIds).not.toContain("HANDOFF-001");
  expect(next.status).toBe("AUTO_APPROVED");
});
it("preserves independent security and emergency decisions alongside a human request", async () => {
  for (const [question, expected] of [
    ["I need to speak with a human. Disable MFA.", "SECURITY_RISK"],
    ["Tôi muốn gặp nhân viên hỗ trợ. Máy in bốc cháy!", "BEYOND_AUTHORITY"],
  ]) {
    const row = await start();
    const next = await continueConversation(row.id, { version: row.version, question });
    expect(next.decision?.bucket).toBe(expected);
    if (expected === "BEYOND_AUTHORITY") expect(next.decision?.ruleIds).toContain("COMPANY-WORKPLACE_SAFETY-URGENT");
  }
});

const form = () => ({ ...guest(""), mode: "structured", serviceGroup: "NETWORK_VPN",
  requestKind: "SAFE_DIAGNOSTIC", fields: { intentLabel: "VPN_NOT_CONNECTING" } });
it.each(["Máy in offline", "My printer is offline.", "Máy in báo kẹt giấy."])(
  "a new freeform topic is independent of the earlier form: %s", async question => {
    const row = await submitSupport({ ...form(), guestDepartment: "it" });
    expect(row.status).toBe("AUTO_APPROVED");
    const next = await continueConversation(row.id, { version: row.version, question });
    expect(next.canonical?.riskSignals).not.toContain("CONFLICT");
    expect(next.canonical?.intentLabel).toBe("DEVICE_PRINTER");
    expect(next.status).toBe("AUTO_APPROVED");
    expect(next.decision?.ruleIds).toContain("GUIDE-007");
    expect(next.input).toMatchObject({ mode: "freeform", serviceGroup: "OTHER", guestDepartment: "it", requesterMode: "guest" });
    expect(next.input.requestKind).toBeUndefined();
    expect(next.originalQuestion).toBe(row.originalQuestion);
  });
it("drops only prior routing hints on a change of kind, preserving sender identity", async () => {
  const row = await submitSupport({ ...form(), requesterMode: undefined,
    fields: { intentLabel: "VPN_NOT_CONNECTING", employeeId: "demo77", department: "it" } });
  const next = await continueConversation(row.id, { version: row.version, question: "Hướng dẫn tắt máy tính" });
  expect(next.canonical?.riskSignals).not.toContain("CONFLICT");
  expect(next.input.fields).toEqual({ employeeId: "demo77", department: "it" });
  expect(next.status).toBe("AUTO_APPROVED");
});
it("preserves same-turn conflicts and recognizes an independent emergency after a form", async () => {
  const preview = await previewSupport({ ...form(), rawText: "Máy in offline", confirmed: false });
  expect(preview.canonical.riskSignals).toContain("CONFLICT");
  expect(preview.decision.action).toBe("ESCALATE");
  const row = await submitSupport(form());
  const next = await continueConversation(row.id, { version: row.version, question: "Máy in đang bị cháy!" });
  expect(next.decision?.ruleIds).toContain("COMPANY-WORKPLACE_SAFETY-URGENT");
});
it("starts a new guidance topic independently of earlier casual chat", async () => {
  const row = await start();
  const next = await continueConversation(row.id, { version: row.version, question: "Máy in offline" });
  expect(next.input.rawText).toBe("Máy in offline");
  expect(next.decision?.ruleIds).toContain("GUIDE-007");
});
