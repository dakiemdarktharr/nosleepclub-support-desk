import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { explicitFeedbackChoice } from "@/domain/feedback";
import { extractIntake, extractText } from "@/domain/text";
import { getSupportRequest, resetSupportTestStore } from "@/lib/support-repository";
import { continueConversation } from "@/services/conversation";
import { clarifySupport, feedbackSupport } from "@/services/review";
import { prepareInput, previewSupport, submitSupport } from "@/services/support";

beforeEach(() => {
  vi.stubEnv("AI_PROVIDER", "mock");
  vi.stubEnv("MONGODB_URI", "");
  resetSupportTestStore();
});
afterEach(() => vi.unstubAllEnvs());

const guest = (rawText: string) => ({ requesterMode: "guest", rawText, idempotencyKey: crypto.randomUUID() });
const battery = () => submitSupport({ ...guest("Pin tụt nhanh"), confirmed: true });
const reply = async (question: string) => {
  const row = await battery();
  return continueConversation(row.id, { version: row.version, question });
};

async function pipeline() {
  const pending = await reply("Pipeline staging failed");
  expect(pending.status).toBe("NEEDS_INFORMATION");
  expect(pending.decision?.missingFields).toEqual(expect.arrayContaining(["repository", "pipeline"]));
  const row = await clarifySupport(pending.id, { version: pending.version, fields: { repository: "org/app", pipeline: "build" } });
  expect(row.status).toBe("AUTO_APPROVED");
  expect(row.decision?.handlingMode).toBe("SIMULATED_WORKFLOW");
  expect(row.assistance).toEqual(pending.assistance);
  expect(row.assistance).toHaveLength(1);
  return row;
}

it.each(["RESOLVED", "STILL_BROKEN", "EXPLAIN"])("rejects %s on a workflow with a historical guide", async choice => {
  const row = await pipeline();
  await expect(feedbackSupport(row.id, { version: row.version, choice, step: 0 }))
    .rejects.toMatchObject({ code: "INVALID_TRANSITION" });
  expect((await getSupportRequest(row.id))?.knowledgeCandidate).toBeUndefined();
});
it("never attributes historical assistance to a new workflow, including a later handoff", async () => {
  const row = await pipeline();
  expect.soft(row.events.at(-1)?.assistanceSource).toBeUndefined();
  const next = await feedbackSupport(row.id, { version: row.version, choice: "ADMIN" });
  expect(next.status).toBe("ESCALATED");
  expect(next.assistance).toEqual(row.assistance);
  expect(next.events.at(-1)?.assistanceSource).toBeUndefined();
});
it("rejects a typed confirmation when the new decision has no guide", async () => {
  const row = await pipeline();
  await expect(continueConversation(row.id, { version: row.version, question: "Tôi đã làm được!" }))
    .rejects.toMatchObject({ code: "INVALID_TRANSITION" });
  expect((await getSupportRequest(row.id))?.knowledgeCandidate).toBeUndefined();
});
it("a new guide can supply a knowledge candidate after changing topics", async () => {
  const row = await reply("Máy in offline");
  const done = await feedbackSupport(row.id, { version: row.version, choice: "RESOLVED" });
  expect(done.knowledgeCandidate).toMatchObject({ intentLabel: "DEVICE_PRINTER", answerSummary: row.assistance.at(-1)?.summary });
  expect(done.knowledgeCandidate?.answerSummary).not.toBe(row.assistance[0].summary);
});

const noTransfer = [
  "Tôi đã nói chuyện với nhân viên hỗ trợ hôm qua.",
  "Tôi đã nói chuyện với nhân viên hỗ trợ hôm qua, không cần chuyển cho nhân viên nữa.",
  "Hôm qua mình đã nói chuyện với người hỗ trợ.", "Em vừa nói chuyện với nhân viên.",
  "Tôi đã nhờ nhân viên hỗ trợ rồi.", "Tôi không còn cần chuyển cho nhân viên nữa.",
  "Mình không còn muốn nói chuyện với nhân viên nữa.", "Tôi đã được chuyển cho nhân viên.",
  "Tôi nói chuyện với nhân viên hỗ trợ rồi.", "Hôm qua tôi nói chuyện với nhân viên.",
  "Tôi đã liên hệ với nhân viên hỗ trợ hôm qua.", "Không còn cần gặp người hỗ trợ nữa.",
  "I no longer require a human agent.", "No need for a human agent.", "I no longer need a human.", "I no longer need a human agent!", "I don't need a human anymore.",
  "I no longer want to speak with a human agent.", "I already spoke with a human agent.",
  "I already talked to a human support agent.", "I was transferred to a human agent.", "I talked to a human yesterday.", "Tôi đã gặp nhân viên hỗ trợ.",
];
it.each(noTransfer)("does not turn past contact or refusal into a new transfer: %s", async question => {
  expect.soft(explicitFeedbackChoice(question)).toBeNull();
  expect.soft(extractText(question).riskSignals).not.toContain("USER_HANDOFF");
  const next = await reply(question);
  expect.soft(next.status).toBe("AUTO_APPROVED");
  expect(next.feedback.at(-1)?.choice).toBe("COMMENT");
  expect(next.decision?.ruleIds).not.toContain("HANDOFF-001");
});
it.each(["I no longer need a human.", "Tôi đã nói chuyện với nhân viên hỗ trợ hôm qua."])(
  "rejects conflicting ADMIN feedback for %s", async replyText => {
    const row = await battery();
    await expect(feedbackSupport(row.id, { version: row.version, choice: "ADMIN", replyText }))
      .rejects.toMatchObject({ code: "FEEDBACK_REQUIRES_CONVERSATION" });
  });
it.each(["I need a human.", "Tôi muốn nói chuyện với nhân viên.", "Hãy chuyển tôi cho nhân viên.",
  "Tôi đã nói chuyện với nhân viên hôm qua, nhưng giờ hãy chuyển tôi cho nhân viên.",
  "I spoke with an agent yesterday, but I need a human now.",
  "Tôi đã gặp nhân viên. Mời chuyển cho nhân viên hỗ trợ.", "I no longer need a human. But please transfer me to an agent.", "Please connect me to support."])(
  "keeps an independent transfer request: %s", async text => {
    expect(explicitFeedbackChoice(text)).toBe("ADMIN");
    expect((await reply(text)).decision?.ruleIds).toContain("HANDOFF-001");
  });
it("a refusal cannot mask a separate request or a safety signal", async () => {
  expect((await reply("I no longer need a human. Máy in offline")).canonical?.intentLabel).toBe("DEVICE_PRINTER");
  expect((await reply("Tôi đã nói chuyện với nhân viên. Máy in bốc cháy!")).decision?.ruleIds)
    .toContain("COMPANY-WORKPLACE_SAFETY-URGENT");
});

const cases = [
  ["DEVICE_BOOT", "DEVICE_BATTERY", "GUIDE-002"],
  ["SOFTWARE_LICENSE", "SOFTWARE_PERFORMANCE", "GUIDE-005"],
  ["SOFTWARE_LICENSE", "LICENSE_ACTIVATION", "GUIDE-005"],
  ["SOFTWARE_LICENSE", "SOFTWARE_COMPATIBILITY", "GUIDE-005"],
  ["DEVICE_BOOT", "DEVICE_PRINTER", "GUIDE-007"],
  ["NETWORK_VPN", "BANDWIDTH_ISSUE", "GUIDE-004"],
  ["NETWORK_VPN", "NETWORK_UNREACHABLE", "GUIDE-004"],
  ["NETWORK_VPN", "CERTIFICATE_ERROR", "GUIDE-004"],
];
for (const requestKind of ["SAFE_DIAGNOSTIC", "GUIDANCE"]) {
  it.each(cases)("honors " + requestKind + " for %s / %s without optional text", async (serviceGroup, intentLabel, rule) => {
    const form = { ...guest(""), mode: "structured", requestKind, serviceGroup, fields: { intentLabel } };
    const preview = await previewSupport(form);
    expect.soft(preview.canonical.riskSignals).not.toContain("CONFLICT");
    expect.soft(preview.decision.ruleIds).toContain(rule);
    expect.soft(preview.decision.action).toBe("AUTO_APPROVE");
    const safe = prepareInput({ ...form, fields: { intentLabel, requestedAction: "diagnose" } });
    expect(extractIntake(safe.input, safe.markers).riskSignals).not.toContain("CONFLICT");
  });
}
it.each(["ACCESS_REQUEST", "CONFIGURATION_CHANGE"])("retains real kind conflicts: %s", async requestKind => {
  const preview = await previewSupport({ ...guest(""), mode: "structured", serviceGroup: "DEVICE_BOOT",
    fields: { intentLabel: "DEVICE_BATTERY" }, requestKind });
  expect(preview.canonical.riskSignals).toContain("CONFLICT");
  expect(preview.decision.action).toBe("ESCALATE");
});

it.each(["Pipeline staging failed, repository: org/app, pipeline: build",
  "Pipeline staging failed, repo: org/app, pipeline: build",
  "Pipeline staging failed, repo org/app, pipeline: build",
  "Repository: org/app, pipeline: build, staging pipeline failed",
  "Pipeline staging failed; repository: org/app; pipeline: build",
  "Pipeline staging failed, pipeline: build, repo: org/app",
  "Pipeline staging bị lỗi, repo: org/app, pipeline: build",
  "GitLab pipeline failed on staging, repository: org/app, pipeline: build"])(
  "routes a single report to CI despite repository metadata: %s", async rawText => {
    const result = await previewSupport(guest(rawText));
    expect(result.canonical).toMatchObject({ serviceGroup: "CI_CD", intentLabel: "PIPELINE_FAILED",
      requestKind: "SAFE_DIAGNOSTIC", entities: { repository: "org/app", pipeline: "build" } });
    expect(result.decision.ruleIds).toContain("ROUTINE-001");
    expect(result.decision.handlingMode).toBe("SIMULATED_WORKFLOW");
  });
it.each(["Give me GitHub access to the repository for the staging pipeline",
  "Pipeline staging failed, repo: org/app, pipeline: build. Grant write access to the repo.",
  "Xin quyền GitLab cho repo org/app vì pipeline staging bị lỗi",
  "Pipeline staging failed, repository: org/app, pipeline: build. Deploy to production.",
  "Pipeline staging failed, repository: org/app, pipeline: build. Please invite me to the repository.",
  "Pipeline staging failed, repo: org/app, pipeline: build. Give me access.",
  "Pipeline staging failed, repo: org/app, pipeline: build. Add me to the GitHub team."])(
  "does not approve an access or deployment request as a diagnostic: %s", async rawText => {
    expect((await previewSupport(guest(rawText))).decision.action).not.toBe("AUTO_APPROVE");
  });

it("a direct transfer retains the current guide and its evidence", async () => {
  const row = await battery();
  const handoff = await feedbackSupport(row.id, { version: row.version, choice: "ADMIN" });
  expect(handoff.events.at(-1)).toMatchObject({ action: "HANDOFF", assistanceSource: row.assistance[0].source });
  expect(handoff.assistance).toEqual(row.assistance);
});
it("a workflow can also replace guidance in a single follow-up", async () => {
  const row = await reply("Pipeline staging failed, repository: org/app, pipeline: build");
  expect(row.decision?.handlingMode).toBe("SIMULATED_WORKFLOW");
  expect(row.events.at(-1)?.assistanceSource).toBeUndefined();
  await expect(feedbackSupport(row.id, { version: row.version, choice: "RESOLVED" }))
    .rejects.toMatchObject({ code: "INVALID_TRANSITION" });
});

it.each([
  "Tôi đã gặp lỗi, hãy chuyển cho nhân viên.",
  "Tôi đã gặp lỗi và cần gặp nhân viên hỗ trợ.",
  "Tôi đã gặp lỗi nên hãy chuyển cho nhân viên.",
  "I connected to VPN and need a human.",
  "I spoke with my boss and need a human.",
])("a past non-contact event cannot hide a present request: %s", question => {
  expect(explicitFeedbackChoice(question)).toBe("ADMIN");
});
it.each(["Pipeline staging failed, repository: other, pipeline: read",
  "Pipeline staging failed, repo: org/read, pipeline: build"])(
  "keeps repository and pipeline names separate from requests for permission: %s", async rawText => {
    const result = await previewSupport(guest(rawText));
    expect(result.canonical.intentLabel).toBe("PIPELINE_FAILED");
    expect(result.decision.ruleIds).toContain("ROUTINE-001");
  });
it.each(["Pipeline staging failed, repository: org/app, pipeline: build. Tạo repo mới cho tôi.",
  "Pipeline staging failed, repo: org/app, pipeline: build. Create a new repository.",
  "Pipeline staging failed, repo: org/app, pipeline: build. Remove the repository.",
  "Pipeline staging failed, repo: org/app, pipeline: build. Please grant GitHub permissions."])(
  "keeps a separate repository operation out of routine CI: %s", async rawText => {
    expect((await previewSupport(guest(rawText))).decision.action).not.toBe("AUTO_APPROVE");
  });

it.each([
  "I do not need help with VPN but I need a human.",
  "Tôi không cần chuyển máy nhưng cần gặp nhân viên.",
  "I do not need an upgrade, but please let me speak to a human.",
])("a refusal about another subject cannot hide a transfer: %s", question => {
  expect(explicitFeedbackChoice(question)).toBe("ADMIN");
});
