import { assessSupportNeed, interactionHandoffDecision } from "@/domain/support-need";
import { reportsUnresolvedHelp } from "@/domain/interaction-feedback";
import { REVIEW_MESSAGE_MAX_LENGTH } from "@/domain/reviewer-messages";
import { createConversationAnswer } from "@/lib/conversation-model";
import {
  isContinuationOnly,
  explicitFeedbackChoice,
  newGuidanceTopic,
  requiresFeedbackAnalysis,
} from "@/domain/feedback";
import type { Decision, SentimentAssessment, SupportRequest } from "@/domain/contracts";
import { analyzeSupportSentiment } from "@/lib/feedback-model";
import { explainStep } from "@/domain/guidance";
import { z } from "zod";
import { canReview } from "@/domain/transitions";
import { redact } from "@/domain/redaction";
import { extractIntake, normalizeFact } from "@/domain/text";
import { evaluatePolicy, requiresApproval } from "@/domain/policy";
import {
  getSupportRequest,
  SupportError,
  updateSupportRequest,
} from "@/lib/support-repository";
import { createAssistanceWithFallback as createAssistance, modelFailure, type ModelOptions } from "@/lib/support-model";
import { currentAssistance } from "@/domain/current-assistance";
import { completeAnalysis, auditEvent, prepareInput } from "./support";
import { verifyApproval } from "./approvals";
import { isEmployeeIdentityField, isSupportFact } from "@/domain/employee-identity";
import { maxRequestText } from "@/domain/input";

const reviewSchema = z
  .object({
    version: z.number().int().nonnegative(),
    action: z.enum([
      "SEND_MESSAGE",
      "APPROVE",
      "REJECT",
      "REQUEST_INFORMATION",
      "STOP",
      "OVERRIDE",
      "FULFILL",
    ]),
    reason: z.string().trim().max(REVIEW_MESSAGE_MAX_LENGTH).default(""),
    target: z
      .enum(["APPROVED_BY_HUMAN", "REJECTED", "NEEDS_INFORMATION"])
      .optional(),
  })
  .strict()
  .superRefine((input, ctx) => {
    const minimumLength = input.action === "SEND_MESSAGE" ? 1 : 8;
    if (input.action !== "APPROVE" && input.reason.length < minimumLength)
      ctx.addIssue({
        code: "custom",
        path: ["reason"],
        message: input.action === "SEND_MESSAGE"
          ? "Nhập tin nhắn trước khi gửi."
          : "Cần lý do cụ thể tối thiểu 8 ký tự.",
      });
    if (input.action === "OVERRIDE" && !input.target)
      ctx.addIssue({
        code: "custom",
        path: ["target"],
        message: "Chọn trạng thái đích.",
      });
  });
export async function reviewSupport(id: string, value: unknown, actor: string) {
  const input = reviewSchema.parse(value);
  const redactedReason = redact(input.reason);
  const reason =
    redactedReason.text ||
    (input.action === "APPROVE"
      ? "Nhân viên hỗ trợ đã duyệt yêu cầu."
      : "Reviewer xác nhận thao tác demo.");
  return updateSupportRequest(id, input.version, (request) => {
    if (!canReview(request.status, input.action))
      throw new SupportError(
        "INVALID_TRANSITION",
        "Không thể thực hiện thao tác từ trạng thái hiện tại.",
        409,
      );
    const target =
      input.action === "OVERRIDE"
        ? input.target!
        : (
            {
              APPROVE: "APPROVED_BY_HUMAN",
              REJECT: "REJECTED",
              REQUEST_INFORMATION: "NEEDS_INFORMATION",
              SEND_MESSAGE: request.status,
              STOP: "STOPPED",
              FULFILL: "COMPLETED",
            } as const
          )[input.action];
    // Explicit reviewer approval records the human's decision on any waiting
    // ticket. It does not replace the policy assessment or verify entitlement.
    // Execution/fulfillment and generic status overrides retain their guards.
    const requiresPolicyCheck = input.action === "FULFILL" ||
      (input.action === "OVERRIDE" && target === "APPROVED_BY_HUMAN");
    if (
      requiresPolicyCheck &&
      request.decision?.bucket === "SECURITY_RISK"
    )
      throw new SupportError(
        "SECURITY_REVIEW_REQUIRED",
        "Không thể điều chỉnh sang đã duyệt hoặc hoàn tất khi còn rủi ro bảo mật.",
        409,
      );
    if (requiresPolicyCheck) {
      const canonical = request.canonical;
      const approval = canonical ? verifyApproval(canonical) : null;
      const current =
        canonical && approval
          ? evaluatePolicy(canonical, verifyApproval)
          : null;
      const handoffOnly =
        current?.ruleIds.length === 1 &&
        current.ruleIds[0] === "HANDOFF-001";
      if (
        request.status === "NEEDS_INFORMATION" ||
        !current ||
        current.missingFields.length ||
        current.action === "NEEDS_INFORMATION" ||
        (current.action === "ESCALATE" &&
          current.bucket === "BEYOND_AUTHORITY" &&
          !handoffOnly) ||
        (requiresApproval(canonical!) && approval?.status !== "verified")
      )
        throw new SupportError(
          "MISSING_INFORMATION",
          "Cần bổ sung đủ thông tin và phê duyệt đúng phạm vi trước khi điều chỉnh sang đã duyệt hoặc hoàn tất.",
          409,
        );
      if (current.bucket === "SECURITY_RISK")
        throw new SupportError(
          "SECURITY_REVIEW_REQUIRED",
          "Yêu cầu bảo mật cần người có thẩm quyền xử lý.",
          409,
        );
    }
    if (
      requiresPolicyCheck &&
      (request.status === "NEEDS_INFORMATION" ||
        request.decision?.action === "NEEDS_INFORMATION" ||
        Boolean(request.decision?.missingFields.length))
    )
      throw new SupportError(
        "MISSING_INFORMATION",
        "Không thể điều chỉnh sang đã duyệt hoặc hoàn tất khi dữ kiện hoặc approval bắt buộc còn thiếu.",
        409,
      );
    if (
      requiresPolicyCheck &&
      request.decision?.ruleIds.includes("AUTH-007") &&
      (!request.canonical ||
        verifyApproval(request.canonical).status !== "verified")
    )
      throw new SupportError(
        "APPROVAL_INVALID",
        "Approval vẫn chưa hợp lệ; cần bổ sung và phân tích lại trước khi approve.",
        409,
      );
    if (
      input.action === "FULFILL" &&
      request.status === "AUTO_APPROVED" &&
      request.decision?.handlingMode !== "SIMULATED_WORKFLOW"
    )
      throw new SupportError(
        "INVALID_TRANSITION",
        "Guidance cần phản hồi của người dùng; không phải workflow cấp quyền.",
        409,
      );
    if (
      input.action === "FULFILL" &&
      request.status === "AUTO_APPROVED" &&
      request.canonical
    ) {
      const current = evaluatePolicy(request.canonical, verifyApproval);
      if (
        current.action !== "AUTO_APPROVE" ||
        current.handlingMode !== "SIMULATED_WORKFLOW"
      )
        throw new SupportError(
          "APPROVAL_RECHECK_FAILED",
          "Policy hoặc approval không còn hợp lệ tại thời điểm fulfill.",
          409,
        );
    }
    const before = request.status;
    request.status = target;
    const event = auditEvent(
      request,
      before,
      input.action,
      actor,
      reason +
        (input.action === "APPROVE"
          ? " Nhân viên duyệt thủ công; giữ nguyên đánh giá policy và dữ kiện còn thiếu. Chỉ cập nhật hồ sơ hỗ trợ."
          : "") +
        (target === "COMPLETED"
          ? " Chỉ hoàn tất mô phỏng; không gọi công cụ hạ tầng."
          : ""),
    );
    event.redactions = [
      ...new Set([...event.redactions, ...redactedReason.markers]),
    ];
    // One atomic write stores the status, audit and requester-facing message.
    // A generated/selected draft alone never reaches this mutation.
    event.senderMessage = reason;
    request.events.push(event);
  });
}

const feedbackSchema = z
  .object({
    version: z.number().int().nonnegative(),
    choice: z.enum([
      "RESOLVED",
      "STILL_BROKEN",
      "CONFUSED",
      "ADMIN",
      "EXPLAIN",
    ]),
    step: z.number().int().nonnegative().optional(),
    replyText: z.string().trim().max(2000).optional(),
  })
  .strict();
export async function feedbackSupport(
  id: string,
  value: unknown,
  precomputedAssessment?: SentimentAssessment,
  options: ModelOptions = {},
) {
  const input = feedbackSchema.parse(value);
  // Reject invalid/stale targets before spending the shared model budget.
  // updateSupportRequest still checks the version atomically after model work.
  const snapshot = await getSupportRequest(id);
  if (!snapshot)
    throw new SupportError("NOT_FOUND", "Không tìm thấy yêu cầu.", 404);
  if (snapshot.version !== input.version)
    throw new SupportError(
      "VERSION_CONFLICT",
      "Yêu cầu đã thay đổi. Tải lại.",
      409,
    );
  if (snapshot.canonical?.workEvidence &&
      ["ADMIN", "CONFUSED"].includes(input.choice))
    throw new SupportError(
      "REVIEW_NOT_READY",
      "Cần bản nháp hoàn chỉnh, bằng chứng, diff hoặc output kiểm tra, rủi ro và quyết định cụ thể trước khi review. Hãy bổ sung nguồn trước.",
      409,
    );
  if (
    ["RECEIVED", "PROCESSING", "APPROVED_BY_HUMAN", "COMPLETED", "STOPPED", "REJECTED"].includes(
      snapshot.status,
    )
  )
    throw new SupportError(
      "INVALID_TRANSITION",
      "Yêu cầu chưa sẵn sàng hoặc đã kết thúc.",
      409,
    );
  const guide = currentAssistance(snapshot);
  if (
    ["RESOLVED", "STILL_BROKEN", "EXPLAIN"].includes(input.choice) &&
    (snapshot.status !== "AUTO_APPROVED" || !guide)
  )
    throw new SupportError(
      "INVALID_TRANSITION",
      "Lựa chọn này chỉ áp dụng cho hướng dẫn đang mở.",
      409,
    );
  if (input.replyText) {
    const safe = prepareInput({ rawText: input.replyText, idempotencyKey: id });
    const baseline = extractIntake(safe.input, safe.markers);
    if (requiresFeedbackAnalysis(baseline) ||
        (["RESOLVED", "STILL_BROKEN"].includes(input.choice) &&
          newGuidanceTopic(safe.input, baseline, snapshot.canonical?.intentLabel)))
      throw new SupportError("FEEDBACK_REQUIRES_CONVERSATION", "Nội dung mới cần được kiểm tra policy trong luồng hội thoại.", 422);
  }
  const safeReply = input.replyText ? redact(input.replyText) : null;
  if (
    safeReply &&
    !(input.choice === "STILL_BROKEN" && (isContinuationOnly(safeReply.text) || reportsUnresolvedHelp(safeReply.text))) &&
    explicitFeedbackChoice(safeReply.text) !== input.choice
  )
    throw new SupportError(
      "FEEDBACK_REQUIRES_CONVERSATION",
      "Chưa có xác nhận kết quả hoặc yêu cầu chuyển người khớp lựa chọn; hãy tiếp tục qua hội thoại.",
      422,
    );
  const assessment = safeReply
    ? precomputedAssessment ?? await analyzeSupportSentiment(safeReply.text, "post-answer", options)
    : undefined;
  // Clicking a workflow option is not an expression of emotion.
  const sentiment = assessment?.sentiment ?? "neutral";
  if (input.choice === "EXPLAIN") {
    const step =
      guide?.stepByStepInstructions[input.step ?? -1];
    if (!step)
      throw new SupportError("INVALID_STEP", "Chọn bước cần giải thích.", 422);
    return updateSupportRequest(id, input.version, (request) => {
      const text = explainStep(step);
      (request.stepExplanations ??= []).push({
        step: input.step!,
        assistanceRound: request.assistance.length,
        text,
        timestamp: new Date().toISOString(),
      });
      request.feedback.push({
        choice: "EXPLAIN",
        timestamp: new Date().toISOString(),
        sentiment: "neutral",
      });
      request.events.push(
        auditEvent(request, request.status, "EXPLAIN", "employee-demo", text),
      );
    });
  }
  let nextAssistance = null;
  let failedCanonical = null;
  const supportNeed = assessSupportNeed(snapshot, safeReply?.text || (input.choice === "ADMIN" ? "Nhờ nhân viên hỗ trợ" : input.choice === "STILL_BROKEN" ? "Vẫn chưa được" : ""), assessment);
  const interactionHandoff = input.choice === "STILL_BROKEN" ? interactionHandoffDecision(snapshot, supportNeed) : null;
  if (
    input.choice === "STILL_BROKEN" && !interactionHandoff &&
    (snapshot.canonical?.conversation || snapshot.assistance.length < 3) &&
    snapshot.canonical
  ) {
    try {
      nextAssistance = snapshot.canonical.conversation
        ? await createConversationAnswer(snapshot.canonical, options)
        : await createAssistance(
            snapshot.canonical,
            snapshot.decision?.handlingMode === "LLM_ASSIST",
            { ...options, assistanceRound: snapshot.assistance.length },
          );
    } catch (error) {
      failedCanonical = modelFailure(snapshot.canonical, error);
    }
  }
  return updateSupportRequest(id, input.version, (request) => {
    const before = request.status;
    request.supportNeed = supportNeed;
    request.feedback.push({
      choice: input.choice,
      timestamp: new Date().toISOString(),
      sentiment,
      ...(assessment ? { sentimentAssessment: assessment } : {}),
      ...(safeReply?.text ? { replyText: safeReply.text } : {}),
      assistanceRound: request.assistance.length,
      supportIntent: request.canonical?.intentLabel,
    });
    if (nextAssistance) request.assistance.push(nextAssistance);
    if (
      input.choice === "RESOLVED" &&
      request.canonical &&
      !request.canonical.conversation &&
      guide
    ) {
      const answer = guide;
      const safeAnswer = redact(answer.answer?.text || answer.summary).text;
      request.knowledgeCandidate = {
        status: "PENDING_REVIEW",
        sourceRequestId: request.id,
        serviceGroup: request.canonical.serviceGroup,
        intentLabel: request.canonical.intentLabel,
        symptom: redact(request.input.rawText).text,
        answerSummary: safeAnswer,
        steps: answer.stepByStepInstructions.map((step) => redact(step).text),
        employeeFeedback:
          safeReply?.text || "Người dùng xác nhận đã giải quyết.",
        createdAt: new Date().toISOString(),
      };
    }
    if (interactionHandoff) {
      request.decision = interactionHandoff;
      request.status = "ESCALATED";
    } else if (failedCanonical) {
      request.canonical = failedCanonical;
      request.decision = evaluatePolicy(failedCanonical, verifyApproval);
      request.status = "ESCALATED";
    } else if (input.choice === "RESOLVED") request.status = "COMPLETED";
    else if (
      input.choice === "CONFUSED" ||
      input.choice === "ADMIN" ||
      (input.choice === "STILL_BROKEN" && !nextAssistance)
    ) {
      request.status = "ESCALATED";
      if (request.decision && request.decision.bucket !== "SECURITY_RISK")
        request.decision = handedToPerson(request.decision, request.canonical,
          "User yêu cầu hỗ trợ trực tiếp hoặc đã thử nhiều lần chưa giải quyết.");
    }
    request.events.push(
      auditEvent(
        request,
        before,
        request.status === "ESCALATED" ? "HANDOFF" : "FEEDBACK",
        "employee-demo",
        `Phản hồi sentiment ${sentiment}; lựa chọn ${input.choice}. Giữ lịch sử hướng dẫn; không có side effect bên ngoài.`,
        nextAssistance ?? guide,
      ),
    );
  });
}

function handedToPerson(decision: Decision, canonical: SupportRequest["canonical"], adminReason: string): Decision {
  return {
    ...decision,
    action: "ESCALATE",
    handlingMode: "HUMAN_REVIEW",
    bucket: "BEYOND_AUTHORITY",
    uncertaintyClass: "AUTHORITY_REQUIRED",
    assignedTeam: canonical?.conversation ? "Support reviewer" : decision.assignedTeam,
    ruleIds: [...new Set([...decision.ruleIds, "HANDOFF-001"])],
    userReason: "Đã chuyển người phụ trách cùng toàn bộ lịch sử hướng dẫn.",
    adminReason,
    nextStep: "Reviewer tiếp nhận và trao đổi bước tiếp theo.",
  };
}
/** The question came from a person, not from the missing-field check. */
function askedByReviewer(request: SupportRequest) {
  return request.events.findLast((event) => ["REQUEST_INFORMATION", "OVERRIDE", "CLARIFICATION"].includes(event.action))
    ?.action !== "CLARIFICATION" && request.events.some((event) => ["REQUEST_INFORMATION", "OVERRIDE"].includes(event.action));
}

const clarificationSchema = z
  .object({
    version: z.number().int().nonnegative(),
    rawText: z.string().trim().max(6000).default(""),
    fields: z.record(z.string(), z.string().max(300)).default({}),
  })
  .strict();
export async function clarifySupport(id: string, value: unknown, options: ModelOptions = {}) {
  const input = clarificationSchema.parse(value);
  if (
    !input.rawText &&
    !Object.entries(input.fields).some(
      entry => isSupportFact(entry) && !/^(unknown|not_provided)$/i.test(entry[1].trim()),
    )
  )
    throw new SupportError(
      "EMPTY_CLARIFICATION",
      "Điền ít nhất một thông tin bổ sung.",
      422,
    );
  const current = await getSupportRequest(id);
  if (!current)
    throw new SupportError("NOT_FOUND", "Không tìm thấy yêu cầu.", 404);
  if (
    current.status !== "NEEDS_INFORMATION" ||
    current.version !== input.version
  )
    throw new SupportError(
      "INVALID_TRANSITION",
      "Chỉ bổ sung cho yêu cầu đang chờ thông tin và đúng phiên bản.",
      409,
    );
  const clarificationText = normalizeFact(input.rawText);
  const resolvedRestart =
    current.decision?.missingFields.includes("resetType") &&
    /\b(?:restart|reboot|khoi dong lai)\b/.test(clarificationText) &&
    /\b(?:khong|not)\s+factory reset\b/.test(clarificationText);
  const rawText = [current.input.rawText, input.rawText].filter(Boolean).join("\n");
  // Never shorten either part silently: a dropped sentence could hold a risk or a decision.
  if (input.rawText && rawText.length > maxRequestText)
    throw new SupportError(
      "TEXT_TOO_LONG",
      "Nội dung đã gửi cộng phần bổ sung dài quá 6.000 ký tự. Rút gọn phần bổ sung, chỉ điền các ô còn thiếu, hoặc gửi yêu cầu mới.",
      422,
    );
  const safe = prepareInput({
    ...current.input,
    rawText,
    fields: {
      ...current.input.fields,
      // The sender identity decides who may open this ticket; a reply cannot change it.
      ...Object.fromEntries(Object.entries(input.fields).filter(([field]) => !isEmployeeIdentityField(field))),
      ...(resolvedRestart ? { resetType: "restart" } : {}),
    },
  });
  // The stored text is already masked, so what was masked before must be carried over.
  const markers = [...new Set([...safe.markers, ...(current.canonical?.redactions ?? [])])];
  const result = await completeAnalysis(safe.input, markers, options);
  // The answer goes back to the reviewer who asked; a new automatic guide would hide it from them.
  const returnsToReviewer = askedByReviewer(current) && result.decision.action !== "ESCALATE";
  if (returnsToReviewer)
    result.decision = handedToPerson(result.decision, result.canonical, "Người gửi đã trả lời câu hỏi của reviewer.");
  const assistance = returnsToReviewer ? null : result.assistance;
  return updateSupportRequest(id, input.version, (request) => {
    request.originalQuestion ??= request.input.rawText;
    request.input = safe.input;
    request.canonical = result.canonical;
    request.decision = result.decision;
    request.status =
      result.decision.action === "AUTO_APPROVE"
        ? "AUTO_APPROVED"
        : result.decision.action === "ESCALATE"
          ? "ESCALATED"
          : "NEEDS_INFORMATION";
    if (assistance) request.assistance.push(assistance);
    request.events.push(
      auditEvent(
        request,
        "NEEDS_INFORMATION",
        "CLARIFICATION",
        "employee-demo",
        result.decision.adminReason,
      ),
    );
  });
}
