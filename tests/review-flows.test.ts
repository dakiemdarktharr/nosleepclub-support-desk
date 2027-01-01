import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { lineForText } from "@/components/exchange/route-line";
import { classifyCompanySupport } from "@/domain/company-support";
import { supportInputSchema } from "@/domain/input";
import { knowledgeSeed } from "@/domain/knowledge";
import { dataScope } from "@/lib/data-scope";
import { demoCookie, newDemoToken } from "@/lib/demo-cookie";
import { resetDemoSandboxesForTest, withDemoSandbox } from "@/lib/demo-sandbox";
import { resetSupportTestStore } from "@/lib/support-repository";
import { feedbackSupport } from "@/services/review";
import { continueConversation } from "@/services/conversation";
import { previewSupport, submitSupport } from "@/services/support";

beforeEach(() => {
  vi.stubEnv("AI_PROVIDER", "mock");
  vi.stubEnv("MONGODB_URI", "");
  resetSupportTestStore();
  resetDemoSandboxesForTest();
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllEnvs(); });
const guest = (rawText: string) => ({ rawText, requesterMode: "guest", fields: {}, confirmed: true, idempotencyKey: crypto.randomUUID() });

it.each([
  "Có cháy ở văn phòng", "Có khói ở văn phòng. Máy in offline.", "Có khói ở văn phòng. VPN không kết nối.",
  "VPN không kết nối. Có khói ở văn phòng.",
])("preserves urgent instructions for %s", async rawText => {
  const result = await previewSupport(guest(rawText));
  expect(result.decision.action).toBe("ESCALATE");
  expect(result.decision.ruleIds).toContain("COMPANY-WORKPLACE_SAFETY-URGENT");
  expect(result.decision.nextStep).toContain("Không chờ phản hồi trong ứng dụng.");
});
it.each(["Không có cháy ở văn phòng", "Không có khói ở văn phòng", "Có chạy ở văn phòng"])(
  "does not invent a workplace emergency for %s", rawText => {
    expect(classifyCompanySupport(rawText)?.urgent).not.toBe(true);
  });

it.each([
  ["SECURITY", "PHISHING_REPORT"], ["SECURITY", "MALWARE_SUSPECTED"],
  ["SECURITY", "LOST_DEVICE_SECURITY"], ["SECURITY", "SECURITY_INCIDENT"],
  ["OTHER", "UNCLASSIFIED_INCIDENT"], ["DEVICE_BOOT", "DEVICE_LOST_STOLEN"],
  ["DATABASE", "DATABASE_PRODUCTION_INCIDENT"],
])("accepts incident details requested by %s / %s", async (serviceGroup, intentLabel) => {
  const body = { ...guest(""), mode: "structured", serviceGroup, fields: {
    intentLabel, symptom: "thư giả lập", affectedScope: "một người", startTime: "8 giờ",
  } };
  expect(supportInputSchema.safeParse(body).success).toBe(true);
  const preview = await previewSupport(body);
  expect(preview.input.fields).toMatchObject(body.fields);
});

it.each(["It works for others, not for me.", "Có vẻ đã ổn, xong lại mất kết nối.", "Tôi đã làm được. Bây giờ máy in offline."])(
  "does not close an unresolved conversation: %s", async question => {
    const row = await submitSupport(guest("VPN không kết nối"));
    const next = await continueConversation(row.id, { version: row.version, question });
    expect(next.status).not.toBe("COMPLETED");
    expect(next.knowledgeCandidate).toBeUndefined();
    if (question.includes("máy in")) expect(next.canonical?.intentLabel).toBe("DEVICE_PRINTER");
  });

it("rejects a preview whose cited recovery article expired before confirmation", async () => {
  const article = knowledgeSeed.find(row => row._id === "support-kb-v2-recovery-device")!;
  const expiry = Date.parse(article.expiresAt);
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(expiry - 1000);
  const preview = await previewSupport(guest("How can I recover my Gmail account?"));
  expect(preview.assistance?.answer?.knowledgeIds).toContain(article._id);
  vi.setSystemTime(expiry);
  await expect(submitSupport({ ...preview.input, confirmed: true })).rejects.toMatchObject({ code: "PREVIEW_EXPIRED" });
});

function sandbox() {
  const request = new Request("http://localhost", { headers: { cookie: `${demoCookie}=${newDemoToken()}` } });
  return <T>(work: (rows: Map<string, unknown>) => T) =>
    withDemoSandbox(request, {}, async () => work(dataScope().demo!.requests));
}
it("renews the 24-hour window on reads without reviving inactive sandboxes", async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  const start = Date.now(), hour = 3_600_000, inSandbox = sandbox();
  await inSandbox(rows => rows.set("ticket", "demo"));
  const read = () => inSandbox(rows => rows.get("ticket"));
  vi.setSystemTime(start + 23 * hour);
  expect(await read()).toBe("demo");
  vi.setSystemTime(start + 25 * hour);
  expect(await read()).toBe("demo");
  vi.setSystemTime(start + 50 * hour);
  expect(await read()).toBeUndefined();
  expect(await read()).toBeUndefined();
});
it("limits sandbox JSON in UTF-8 bytes", async () => {
  const inSandbox = sandbox();
  const save = (letter: string) => inSandbox(rows => {
    for (let i = 0; i < 60; i++) rows.set(String(i), { rawText: letter.repeat(6000) });
  });
  await save("a");
  await expect(save("ỗ")).rejects.toMatchObject({ code: "SAMPLE_FULL" });
  expect(await inSandbox(rows => rows.get("0"))).toEqual({ rawText: "a".repeat(6000) });
});
it.each(["I never got my Google code", "Tôi không nhận được mã Google"])(
  "uses the code recovery article for %s", async text => {
    const preview = await previewSupport(guest(text));
    expect(preview.decision.action).toBe("AUTO_APPROVE");
    expect(preview.assistance?.answer?.knowledgeIds).toContain("support-kb-v2-recovery-code");
  });
it.each(["Xin chào", "Tôi không nhận được mã Google"])("leaves the switchboard blank for unclassified input %s", text => {
  expect(lineForText(text)).toBeNull();
});

it("does not accept a second topic as direct resolution feedback", async () => {
  const row = await submitSupport(guest("VPN không kết nối"));
  await expect(feedbackSupport(row.id, { version: row.version, choice: "RESOLVED",
    replyText: "Tôi đã làm được. Bây giờ máy in offline." })).rejects.toMatchObject({ code: "FEEDBACK_REQUIRES_CONVERSATION" });
});
