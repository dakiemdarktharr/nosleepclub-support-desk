import { asserted, normalize } from "./text";
import { guidanceRules } from "./policy-source";
import type { CanonicalRequest, SupportInput } from "./contracts";
import { isCompanyService } from "./company-support";
import { conversationRoute } from "./conversation";
import { normalizedFeedback, observedFeedbackText, observedHandoffText, reportsCurrentFailure, requestsHumanContact } from "./interaction-feedback";

export type FeedbackSentiment = "positive" | "neutral" | "negative";

export function newGuidanceTopic(input: SupportInput, reply: CanonicalRequest, previousIntent?: string) {
  // A named chat route is independent of an earlier question. A generic
  // follow-up ("what next?") still needs the conversational context.
  const chat = conversationRoute(input, reply);
  if (chat && !["GENERAL_GUIDE", "GREETING"].includes(chat.label) &&
      (!isCompanyService(reply.serviceGroup) || chat.label === "COMPANY_POLICY"))
    return previousIntent !== `CHAT_${chat.label}`;
  if (isCompanyService(reply.serviceGroup) && reply.requestKind === "GUIDANCE")
    return reply.intentLabel !== previousIntent;
  return reply.intentLabel !== previousIntent &&
    !reply.intentLabel.startsWith("CHAT_") &&
    reply.intentLabel !== "GENERAL_HOW_TO" &&
    guidanceRules.some(rule => rule.labels.some(label => label === reply.intentLabel));
}

// Accept a completed outcome from the speaker (including a terse confirmation).
// A past participle inside a request, wish or third-party report is not enough.
// Leave room for thanks or an emotional comment before the confirmation.
function personalConfirmation(text: string, success: RegExpExecArray) {
  const before = text.slice(0, success.index).trim();
  // Commas and colons may separate a subject from the reported result.
  const clause = before.split(/[.;!]|\b(?:but|nhung|however|tuy nhien)\b/).at(-1) ?? "";
  const subject = clause.replace(/[,\s:]+/g, " ").trim().replace(/^(?:cam on(?: ban)?|thanks|thank you|ok)\b\s*/, "");
  if (!/^(?:(?:toi|minh|em|da|gio|bay gio|hien tai|cuoi cung|i|we|it|it['’]s|is|was|have|has|been|now|finally|my vpn|vpn|the issue|the problem|this)(?: |$))*$/.test(subject)) return false;
  // The remainder can confirm the speaker, the affected service, or gratitude.
  // Other beneficiaries, exceptions, remaining symptoms or requests stay open.
  const tail = text.slice(success.index + success[0].length).replace(/[.,;!:\s]+/g, " ").trim();
  return /^(?:(?:roi|nhe|nha|a|vpn|cho toi|cho minh|cam on(?: ban| nhieu)?|it|now|again|perfectly|fine|for me|for us|thanks|thank you|finally)(?: |$))*$/.test(tail);
}

/** Explicit user intent, independent of a model's emotional-tone prediction. */
export function explicitFeedbackChoice(text: string): "RESOLVED" | "ADMIN" | null {
  const normalized = normalizedFeedback(text);
  const handoffText = observedHandoffText(text);
  if (requestsHumanContact(handoffText) || asserted(handoffText, /(?:chuyen|noi|ket noi|nho|transfer|connect).{0,35}\b(?:nhan vien|nguoi ho tro|admin|it support|human|agent|support|staff member)\b|need a human|speak to support/))
    return "ADMIN";
  // Questions, reported/conditional statements and unresolved clauses do not
  // confirm completion. A frustrated user may still explicitly report success.
  const unresolved = normalized.replace(/\bkhong con bi loi\b/g, "resolved");
  const recurringFailure =
    /\b(?:loi|su co|mang|vpn|wifi|ket noi|network|connection)\b.{0,70}\b(?:lai xuat hien|quay lai|rot tiep|roi tiep|ngat tiep|mat ket noi lai|disconnect(?:ed)? again|dropped again|failed again)\b|\b(?:rot|roi|ngat|disconnect(?:ed)?|drop(?:ped)?|fail(?:ed)?)\b.{0,40}\b(?:lai|tiep|again|once more)\b|\b(?:again|once more)\b.{0,40}\b(?:disconnect|drop|fail|break)/.test(
      unresolved,
    );
  if (reportsCurrentFailure(unresolved) || recurringFailure || /[?？]|\b(?:neu|if|khi nao|when|ban noi|you said|van loi|van con|van vuong|chua|still|next step|buoc tiep theo)\b|\bkhong.{0,25}(?:duoc|ket noi|hoat dong)|\b(?:not|never).{0,20}(?:fixed|solved|work)/.test(unresolved))
    return null;
  // An apparent success followed by a qualification is not a confirmation.
  for (const pattern of resolvedPatterns) {
    const success = pattern.exec(normalized);
    if (!success || !asserted(normalized, pattern)) continue;
    const after = normalized.slice(success.index + success[0].length);
    if (/\b(?:nhung|tuy nhien|bao loi|bi loi|gap loi|lai loi|lai mat ket noi|mat ket noi lai|but|however|not (?:for|on|with) (?:me|my)|fails?|failed|failing|broken|errors?)\b/.test(after)) return null;
    if (personalConfirmation(normalized, success)) return "RESOLVED";
  }
  return null;
}

/** Only whole courtesy/affect statements; never swallow a new task or question. */
export function isFeedbackComment(text: string) {
  const observed = observedFeedbackText(text).trim();
  if ((!observed || /^[.!]+$/.test(observed)) && text.trim()) return true;
  return /^(?:(?:toi|minh|i am|i'm)\s+)?(?:(?:rat |that su |very )?(?:hai long|buc minh|that vong|tuc gian|tuc qua|frustrated|angry|fed up)|cam on(?: ban| nhe)?|thanks|thank you)[.! ]*$/.test(normalize(observed));
}

export function requiresFeedbackAnalysis(request: CanonicalRequest) {
  // USER_HANDOFF is a policy rule too: emotional tone cannot cancel it.
  return [request, ...request.subrequests].some((part) =>
    part.riskSignals.length > 0 ||
    ["ACCESS_REQUEST", "CONFIGURATION_CHANGE", "ROUTINE_WORKFLOW", "INCIDENT"].includes(part.requestKind),
  );
}

// Terse replies refer to the last answer, not a fresh ticket with missing facts.
export function isContinuationOnly(text: string) {
  // An explicit request to finish *this* issue is neither a resolution nor
  // proof that another attempt failed. Do not consume new tasks or targets.
  const followup = normalizedFeedback(text).replace(/[.!? ]+$/, "");
  if (/^(?:(?:i|we) (?:need|want)|(?:please|can you|could you) (?:please )?get) (?:it|this|this issue|this problem) (?:fixed|solved|resolved)(?: today| now| please)?$/.test(followup) ||
      /^(?:(?:toi|minh|em) )?(?:mong|hy vong|hi vong|muon|can) (?:se )?(?:vao|ket noi|dang nhap) duoc$/.test(followup)) return true;
  return /^(?:(?:toi|minh)\s+)?(?:van\s+)?(?:chua duoc|chua lam duoc|van con vuong|con vuong|tiep tuc|buoc tiep theo(?: la gi)?|xong buoc nay|what next|next step|still stuck|still not working)[.!? ]*$/.test(normalize(text));
}

const negativePatterns = [
  /\b(?:ban ngu|ngu phet|khong hieu toi noi gi|bat luc|that vong|qua buc minh|vo ich|khong giai quyet duoc)\b/,
  /\b(?:chuyen|noi|ket noi|transfer|connect).{0,35}\b(?:nhan vien|nguoi ho tro|it support|human|agent|support|employee|staff member)\b/,
  /\b(?:need a human|speak to support|you do not understand me|are you even listening|useless|frustrated|helpless)\b/,
  /\b(?:khong giup duoc gi|van khong hieu|vo dung|khong nghe dieu toi noi|buc minh)\b/,
  /\b(?:noi|chuyen|noi chuyen|ket noi).{0,40}\b(?:nhan vien|bo phan ho tro|it)\b/,
];

const resolvedPatterns = [
  /\b(?:da lam duoc|khong con bi loi|vao duoc|da dang nhap duoc|da on|da hoat dong|fixed|it works|working now|solved|works now)\b/,
  /\b(?:dang nhap thanh cong|mo duoc roi|dung duoc roi|loi da het|da ket noi.{0,15}duoc roi|hieu qua roi|da xu ly xong|can log in now)\b/,
];

const gratitudePatterns = [
  /\b(?:cam on|thank you|thanks)\b/,
];

const continuationPatterns = [
  /[?？]|\b(?:giai thich|noi ro hon|huong dan them)\b/,
  /\b(?:buoc tiep theo|lam the nao|lam cai nay nhu nao|how do i|what next|next step|can you explain|help me|van con|van vuong|chua duoc|still need|still stuck|but|nhung)\b/,
  /\b(?:khong|chua).{0,35}(?:duoc|thanh cong|hoat dong)|\b(?:not|never).{0,20}(?:fixed|solved|work)|\b(?:tiep theo|van loi|still broken|still failing)\b/,
];

/** Legacy development-corpus heuristic; never use its label as workflow authority. */
export function classifyPostAnswerFeedback(text: string): FeedbackSentiment {
  const normalized = normalizedFeedback(text);
  if (negativePatterns.some((pattern) => asserted(normalized, pattern)))
    return "negative";
  // A still-broken clause or a next-step request wins over gratitude/resolution.
  // Exclude the explicit "no longer failing" resolution from that check.
  const continuation = normalized.replace(/\bkhong con bi loi\b/g, "resolved");
  if (continuationPatterns.some((pattern) => pattern.test(continuation)))
    return "neutral";
  if (resolvedPatterns.some((pattern) => asserted(normalized.replace(/\bchua\b/g, "khong"), pattern)))
    return "positive";
  if (
    gratitudePatterns.some((pattern) => pattern.test(normalized)) &&
    !continuationPatterns.some((pattern) => pattern.test(normalized))
  )
    return "positive";
  return "neutral";
}
