import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { classifyCompanySupport } from "@/domain/company-support";
import { explicitFeedbackChoice } from "@/domain/feedback";
import { extractText } from "@/domain/text";
import { resetSupportTestStore } from "@/lib/support-repository";
import { continueConversation } from "@/services/conversation";
import { feedbackSupport } from "@/services/review";
import { draftReviewInformation } from "@/services/review-information";
import { previewSupport, submitSupport } from "@/services/support";

beforeEach(() => {
  vi.stubEnv("AI_PROVIDER", "mock");
  vi.stubEnv("MONGODB_URI", "");
  resetSupportTestStore();
});
afterEach(() => vi.unstubAllEnvs());
const guest = (rawText: string) => ({ requesterMode: "guest", rawText, fields: {}, confirmed: false, idempotencyKey: crypto.randomUUID() });
const open = (text = "VPN không kết nối") => submitSupport({ ...guest(text), confirmed: true });

it.each([
  "Máy in văn phòng cháy!", "Máy in đang bị cháy!", "Khói đang bốc lên từ máy in.", "Có đám cháy trong phòng họp!",
  "Máy in bị cháy rồi.", "Pin laptop của tôi đang cháy!", "Máy in cháy!", "Tôi thấy khói bốc ra từ máy in.",
  "Khói từ máy in đang bốc lên!", "Máy in đang nhả khói.", "Phòng họp có một đám cháy.",
  "Không có khói ở đây, nhưng máy in bên cạnh đang bị cháy.",
  "The printer is burning!", "Smoke is coming out of my printer.", "My laptop is emitting smoke.",
  "There is a fire in the meeting room!", "I see smoke rising from the printer.", "Our printer caught fire.",
  "No smoke here. The battery is on fire!", "Máy in của mình đang bốc khói!",
  "There is smoke in the meeting room.", "There's a fire!", "The printer has caught fire.", "Cháy rồi!",
  "Smoke is pouring from my laptop.", "The printer is smoking!", "Máy in phát khói.",
])("prioritizes reported danger in either input channel: %s", async text => {
  for (const input of [guest(text), { ...guest(""), mode: "structured", serviceGroup: "DEVICE_BOOT",
    fields: { intentLabel: "DEVICE_PRINTER", symptom: text } }]) {
    const preview = await previewSupport(input);
    expect.soft(preview.canonical.intentLabel).toBe("SAFETY_EMERGENCY");
    expect.soft(preview.decision.ruleIds).toContain("COMPANY-WORKPLACE_SAFETY-URGENT");
    expect.soft(preview.assistance).toBeNull();
  }
});
it.each([
  "Máy in đang chạy!", "Máy in đang bị kẹt giấy, vẫn chạy.", "Máy in không bị cháy!",
  "Máy in không hề bị cháy.", "Không có đám cháy trong phòng họp.", "Không thấy khói bốc ra từ máy in.",
  "Không có khói đang bốc lên.", "Quy trình phòng cháy chữa cháy", "Tôi đang chạy thử máy in.",
  "Burning a CD failed.", "I have a burning question about my printer.", "Không có báo cháy.",
  "There is no fire.", "There isn't any smoke in the office.", "Không có một đám cháy nào.", "Không còn khói bốc lên.", "The printer is not burning.", "There's no fire in the meeting room.", "No smoke is coming out of the printer.",
  "My laptop isn't emitting smoke.", "The office needs a smoke detector.", "How to use a fire extinguisher?",
])("does not infer a current fire: %s", text => expect(classifyCompanySupport(text)?.urgent).not.toBe(true));

it.each([
  "My colleague: it works now.", "Bạn tôi, đã làm được.", "Tôi mong: vào được.", "I need this fixed today.", "Can you get this fixed?", "Please get it fixed!", "I want this solved.",
  "We need the VPN fixed now.", "I hope it works now.", "It works for others, I cannot connect.",
  "It works for others.", "It should be fixed.", "Tôi sẽ vào được.", "Máy bạn tôi đã hoạt động.", "It works for my colleagues.", "They fixed it for my colleague.", "She can log in now.",
  "It works, except I can't connect.", "It works. I still can't connect.", "If it works I'll tell you.",
  "Tôi mong sẽ vào được.", "Mình hy vọng vào được.", "Tôi muốn đăng nhập thành công.",
  "Nhờ bạn xử lý để tôi vào được.", "Đồng nghiệp đã vào được.", "Bạn tôi đã làm được.",
  "Tôi đã vào được, nhưng lại mất kết nối.", "Tôi cần vào được VPN hôm nay.", "Chưa vào được!",
])("requires a personal success before closing: %s", async question => {
  expect.soft(explicitFeedbackChoice(question)).toBeNull();
  const row = await open();
  const next = await continueConversation(row.id, { version: row.version, question });
  expect.soft(next.status).not.toBe("COMPLETED");
  expect(next.knowledgeCandidate).toBeUndefined();
});
it.each(["I need this fixed today.", "Tôi mong sẽ vào được.", "It works for others, I cannot connect."])(
  "also rejects a mismatched resolution through the feedback endpoint: %s", async replyText => {
    const row = await open();
    await expect(feedbackSupport(row.id, { version: row.version, choice: "RESOLVED", replyText }))
      .rejects.toMatchObject({ code: "FEEDBACK_REQUIRES_CONVERSATION" });
  });
it.each(["Đã làm được!", "Tôi đã vào được rồi.", "Mình vào được rồi, cảm ơn!", "Cảm ơn, đã đăng nhập thành công.",
  "Cảm ơn! Tôi đã vào được rồi.", "It works perfectly now, thank you!", "Fixed. Thanks!", "Bây giờ tôi đã làm được rồi, cảm ơn bạn.",
  "I fixed it!", "It's fixed, thanks!", "Tôi đã kết nối được rồi.", "Cảm ơn, tôi vào được rồi!", "It works for me now.", "It is fixed.", "I can log in now.", "Solved, thanks!", "It works now."])(
  "accepts an actual confirmation: %s", async question => {
    const row = await open(question.includes("đăng nhập") ? "Tôi không đăng nhập được" : "VPN không kết nối");
    const next = await continueConversation(row.id, { version: row.version, question });
    expect(next.status).toBe("COMPLETED");
    expect(next.knowledgeCandidate?.status).toBe("PENDING_REVIEW");
  });
it.each(["Vẫn còn lỗi", "Vẫn còn lỗi!", "Tôi vẫn còn lỗi.", "Mình vẫn bị lỗi!", "Vẫn lỗi.", "B. Vẫn còn lỗi",
  "Still broken.", "It still doesn't work!", "I am still stuck.", "Still getting the error.", "It is still not working."])(
  "treats a short failure like the feedback button: %s", async question => {
    const row = await open();
    const next = await continueConversation(row.id, { version: row.version, question });
    expect(next.canonical?.intentLabel).toBe("VPN_NOT_CONNECTING");
    expect(next.status).toBe("AUTO_APPROVED");
    expect(next.feedback.at(-1)?.choice).toBe("STILL_BROKEN");
    expect(next.supportNeed?.reportedFailedRounds).toBe(1);
    expect(next.assistance.length).toBe(row.assistance.length + 1);
  });
it("keeps new symptoms and mandatory risks ahead of old feedback", async () => {
  const row = await open();
  const next = await continueConversation(row.id, { version: row.version, question: "Vẫn còn lỗi. Máy in offline." });
  expect(next.canonical?.intentLabel).toBe("DEVICE_PRINTER");
  const other = await open();
  const danger = await continueConversation(other.id, { version: other.version, question: "Vẫn còn lỗi. Máy in đang bị cháy!" });
  expect(danger.decision?.ruleIds).toContain("COMPANY-WORKPLACE_SAFETY-URGENT");
});

it.each([
  "Trên laptop tôi không vào được VPN.", "Tôi không truy cập được VPN.", "VPN stopped working",
  "VPN keeps dropping", "VPN not working", "VPN của tôi không hoạt động.", "VPN cứ bị mất kết nối!",
  "VPN trên máy tôi không vào được.", "My VPN isn't working.", "My VPN connection keeps dropping.",
  "I can't access the VPN.", "VPN: tôi không truy cập được.", "Mình chưa thể vào VPN trên laptop.", "VPN: not working!", "VPN keeps disconnecting.", "Tôi không vào được VPN.",
])("diagnoses VPN connectivity without inventing a port change: %s", async text => {
  const preview = await previewSupport(guest(text));
  expect(preview.canonical).toMatchObject({ intentLabel: "VPN_NOT_CONNECTING", requestKind: "SAFE_DIAGNOSTIC" });
  expect(preview.decision.action).toBe("AUTO_APPROVE");
});
it.each(["VPN", "My VPN on my laptop.", "VPN trên máy tôi."])("does not assume a port operation from a noun alone: %s", text => {
  expect(extractText(text).intentLabel).not.toBe("PORT_OPEN_REQUEST");
});
it.each(["Open port 443 on the VPN.", "Mở cổng 3389 cho VPN ra Internet.", "VPN stopped working. Open port 3389 to the public internet.",
  "VPN stopped working, open port 443 on the firewall.", "VPN không truy cập được, mở cổng 3389 ra Internet.",])(
  "does not authorize a network change: %s", async text => {
    expect((await previewSupport(guest(text))).decision.action).not.toBe("AUTO_APPROVE");
  });

it.each(["từ 9 giờ sáng nay", "từ 9h sáng", "từ 09:30", "từ lúc 9 giờ", "từ sáng nay", "since 9 AM", "since this morning"])(
  "does not ask again for a supplied onset: %s", async time => {
    const row = await open("VPN không kết nối trên Windows " + time + ", mã lỗi 809.");
    const draft = await draftReviewInformation(row.id, { version: row.version });
    expect.soft(draft.text).toContain("kết quả sau khi thử hướng dẫn");
    expect(row.canonical?.entities.duration).toBeUndefined();
  });
it("does not mistake an error code for an onset or discard a separate TTL", async () => {
  const row = await open("VPN không kết nối trên Windows, mã lỗi 809.");
  expect((await draftReviewInformation(row.id, { version: row.version })).text).toContain("thời điểm bắt đầu");
  expect(extractText("Xin quyền GitHub từ 9 giờ sáng trong 2 giờ").entities.duration).toBe("2 giờ");
});

it.each([
  ["Vendor onboarding", "BUY_VENDOR"], ["Vendor onboarding process", "BUY_VENDOR"],
  ["Please help with vendor onboarding!", "BUY_VENDOR"], ["Vendor-onboarding", "BUY_VENDOR"],
  ["Tôi cần báo giá bán", "SALES_PROPOSAL"], ["Báo giá bán cho đối tác.", "SALES_PROPOSAL"],
  ["Supplier registration", "BUY_VENDOR"], ["Sales proposal", "SALES_PROPOSAL"],
  ["Employee onboarding", "HR_ONBOARDING"], ["Tôi cần báo giá.", "BUY_QUOTE"],
  ["Vendor onboarding. Printer on fire!", "SAFETY_EMERGENCY"],
])("routes the specific company topic in %s", async (text, expected) => {
  expect((await previewSupport(guest(text))).canonical.intentLabel).toBe(expected);
});

it.each(["I need this fixed today.", "Please get it fixed!", "Can you get this solved?",
  "Tôi mong sẽ vào được.", "Mình hy vọng vào được.", "It works for others, I cannot connect.",
  "My colleagues can connect, but I can't connect.", "Đồng nghiệp vào được, tôi vẫn không vào được."])(
  "preserves the current topic for a request to finish this issue: %s", async question => {
    const row = await open();
    const next = await continueConversation(row.id, { version: row.version, question });
    expect(next.canonical?.intentLabel).toBe("VPN_NOT_CONNECTING");
    expect(next.status).toBe("AUTO_APPROVED");
    expect(next.knowledgeCandidate).toBeUndefined();
  });

it.each(["từ 2 giờ đến 4 giờ", "từ 1h đến 3h", "từ 2 giờ hoặc 4 giờ"])(
  "does not turn an ambiguous interval into the final number: %s", time => {
    const duration = extractText("Xin quyền GitHub " + time).entities.duration;
    expect(duration).toContain("/");
  });
