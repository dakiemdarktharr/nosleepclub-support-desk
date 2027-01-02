import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { explicitFeedbackChoice } from "@/domain/feedback";
import { declinesHumanSupport, reportsPastContact } from "@/domain/interaction-feedback";
import { resetSupportTestStore } from "@/lib/support-repository";
import { continueConversation } from "@/services/conversation";
import { feedbackSupport } from "@/services/review";
import { submitSupport } from "@/services/support";

beforeEach(() => {
  vi.stubEnv("AI_PROVIDER", "mock");
  vi.stubEnv("MONGODB_URI", "");
  resetSupportTestStore();
});
afterEach(() => vi.unstubAllEnvs());

const open = (rawText = "VPN không kết nối") => submitSupport({
  requesterMode: "guest", rawText, confirmed: true, idempotencyKey: crypto.randomUUID(),
});
async function reply(question: string, text?: string) {
  const row = await open(text);
  return continueConversation(row.id, { version: row.version, question });
}

it.each([
  "I can't connect now, but it was fixed.", "The VPN is broken again. It was fixed.",
  "I cannot log in. It was fixed.", "It is broken now. It was fixed.",
  "I can’t sign in anymore, but it was fixed.", "The VPN no longer works. It was fixed.",
  "I can no longer connect. It was fixed.", "The VPN won't connect. It was fixed.",
  "The VPN keeps failing. It was fixed.", "I can't get in. It was fixed.",
  "The issue is back. It was fixed!", "My VPN stopped working. It was fixed.",
  "We can not connect right now. It was fixed.", "The VPN fails again. It was fixed.",
  "VPN lại bị lỗi. Tôi đã vào được.", "VPN lại mất kết nối. Tôi đã làm được.",
  "I can't connect now. It works for others.", "It was fixed. The VPN is broken again.",
])("does not close or learn from a past fix during a current failure: %s", async question => {
  expect.soft(explicitFeedbackChoice(question)).toBeNull();
  const result = await reply(question);
  expect.soft(result.status).not.toBe("COMPLETED");
  expect.soft(result.knowledgeCandidate).toBeUndefined();
  const row = await open();
  await expect(feedbackSupport(row.id, { version: row.version, choice: "RESOLVED", replyText: question }))
    .rejects.toMatchObject({ code: "FEEDBACK_REQUIRES_CONVERSATION" });
});

it.each(["My VPN stopped working yesterday. It works now.", "VPN is back. It works now.", "It was broken yesterday. It works now.", "I couldn't connect earlier, but it is fixed.",
  "I fixed it!", "VPN đã hoạt động.", "Tôi đã kết nối được rồi."])("keeps a current confirmation: %s", async question => {
  expect((await reply(question)).status).toBe("COMPLETED");
});

it.each([
  "Tôi muốn tiếp tục với Luna, đừng nối máy cho nhân viên.", "Đừng nối máy cho nhân viên.",
  "Đừng có nối máy cho nhân viên.", "Tôi không muốn bạn nối máy cho nhân viên.",
  "Đừng nối tôi với nhân viên hỗ trợ.", "Dung noi may cho nhan vien.",
  "Em chưa muốn nối máy đến nhân viên.", "Tôi không cần nối máy cho nhân viên.",
  "Tôi đã nói với nhân viên rồi.", "Mình vừa nói với người hỗ trợ.",
  "Tôi đã nối máy với nhân viên.", "Toi noi voi nhan vien roi.", "Hôm qua em nói với nhân viên.",
  "Tôi đã nói chuyện với nhân viên rồi.", "Tôi đã nói với nhân viên hỗ trợ hôm qua.",
  "Please don't connect me to an agent.", "I already spoke to a human.",
])("keeps past contact and refusal out of handoff: %s", async question => {
  expect.soft(declinesHumanSupport(question) || reportsPastContact(question)).toBe(true);
  expect.soft(explicitFeedbackChoice(question)).toBeNull();
  const result = await reply(question);
  expect.soft(result.status).toBe("AUTO_APPROVED");
  expect.soft(result.feedback.at(-1)?.choice).toBe("COMMENT");
  const row = await open();
  await expect(feedbackSupport(row.id, { version: row.version, choice: "ADMIN", replyText: question }))
    .rejects.toMatchObject({ code: "FEEDBACK_REQUIRES_CONVERSATION" });
});

it.each(["Nối máy cho nhân viên.", "Tôi muốn nói với nhân viên.", "Hãy nối tôi với nhân viên hỗ trợ.",
  "Đừng nối máy cho nhân viên. Nhưng bây giờ hãy chuyển tôi cho nhân viên.",
  "Tôi đã nói với nhân viên rồi, giờ nhờ nhân viên hỗ trợ tiếp."])("keeps an explicit request: %s", async question => {
  expect((await reply(question)).decision?.ruleIds).toContain("HANDOFF-001");
});

it("keeps emergency precedence despite a refusal", async () => {
  expect((await reply("Đừng nối máy cho nhân viên. Có khói từ máy in.")).decision?.ruleIds)
    .toContain("COMPANY-WORKPLACE_SAFETY-URGENT");
});

it.each([
  ["Tôi chưa hiểu cách làm đơn nghỉ phép, bạn giúp được không?", "HR_LEAVE"],
  ["Tôi không hiểu hướng dẫn đăng ký nghỉ phép năm.", "HR_LEAVE"],
  ["Tôi chưa hiểu hướng dẫn chấm công.", "HR_ATTENDANCE"],
  ["Tôi không hiểu cách nghỉ phép.", "HR_LEAVE"],
  ["Tôi chưa hiểu hướng dẫn vệ sinh văn phòng.", "FAC_CLEANING"],
])("switches to the requested company guide: %s", async (question, intent) => {
  expect.soft((await open(question)).canonical?.intentLabel).toBe(intent);
  const result = await reply(question);
  expect.soft(result.canonical?.intentLabel).toBe(intent);
  expect.soft(result.decision).toMatchObject({ action: "AUTO_APPROVE", division: "HR" });
  expect.soft(result.supportNeed?.reportedFailedRounds).toBe(0);
  expect.soft(result.assistance.at(-1)?.summary).not.toContain("VPN");
  const row = await open();
  await expect(feedbackSupport(row.id, { version: row.version, choice: "STILL_BROKEN", replyText: question }))
    .rejects.toMatchObject({ code: "FEEDBACK_REQUIRES_CONVERSATION" });
});

it.each([
  ["Tôi muốn biết chính sách nghỉ phép năm", "Làm thế nào để khôi phục tài khoản Google?", "CHAT_GOOGLE_RECOVERY"],
  ["Tôi muốn biết chính sách nghỉ phép năm", "How do I recover my Gmail account?", "CHAT_GOOGLE_RECOVERY"],
  ["How do I recover my Google account?", "What is the company policy?", "CHAT_COMPANY_POLICY"],
  ["How do I recover my Google account?", "How do I use cloud GPU?", "CHAT_CLOUD_GPU_GUIDE"],
  ["Tôi muốn biết chính sách nghỉ phép năm", "Tôi chưa hiểu cách làm đơn nghỉ phép", "HR_LEAVE"],
])("separates a named topic from prior chat: %s -> %s", async (text, question, intent) => {
  const first = await open(text);
  expect(first.canonical?.conversation).toBeTruthy();
  const fresh = await open(question);
  expect(fresh.canonical?.intentLabel).toBe(intent);
  const result = await continueConversation(first.id, { question, version: first.version });
  expect(result.input.rawText).toBe(question);
  expect(result.canonical?.intentLabel).toBe(intent);
  expect(result.supportNeed?.reportedFailedRounds).toBe(0);
});

it.each(["Tôi không muốn nghỉ phép.", "Tôi không cần hướng dẫn chấm công."])(
  "does not infer an unwanted HR request: %s", async text => {
    expect((await open(text)).decision?.division).not.toBe("HR");
  },
);

it("keeps context when the sender asks for a detail about the previous answer", async () => {
  const result = await reply("Tôi không nhận được mã xác minh", "Làm sao khôi phục tài khoản Google?");
  expect(result.canonical?.intentLabel).toBe("CHAT_GOOGLE_RECOVERY");
  expect(result.input.rawText).toContain("Google");
});
