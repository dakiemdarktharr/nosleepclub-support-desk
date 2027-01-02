import { normalize } from "./text-normalization";

/** Quoted examples, role play and labeling instructions are not observations of the sender. */
export function observedFeedbackText(text: string): string {
  return text.replace(/```[\s\S]*?```|"[^"\n]*"|“[^”]*”|‘[^’]*’|(?<!\p{L})'[^'\n]*'(?!\p{L})/gu, " ")
    .split(/(?<=[.!?;\n])\s*/)
    .filter(clause => !/\b(?:gia vo|gia su|dong vai|vi du|hay phan loai|gan nhan|pretend|roleplay|role play|for example|classify|label this|act as|if i|neu toi)\b/.test(normalize(clause)))
    .join(" ");
}

export function normalizedFeedback(text: string) {
  return normalize(observedFeedbackText(text)).replace(/\bcan['’]t\b/g, "cannot").replace(/n['’]t\b/g, " not");
}

// Keep negation local to a transfer request, independently of the security
// parser. A later affirmative request can still be acted on.
const refusal = /\b(?:(?:khong|chua|dung)(?: (?:he|con))?(?: (?:can|muon|hay))? (?:chuyen|(?:(?:co|ban|bi) )?noi(?: chuyen| may)?|tro chuyen|ket noi|nho|(?:(?:duoc|cho (?:toi|minh|em)) )?gap)|(?:not|never|no longer) (?:(?:want|need)(?: to)? )?(?:transfer|connect|speak|talk|chat|pass|need|want|require)|no need for)\b[^.,;!?\n]{0,35}?\b(?:nhan vien|nguoi ho tro|admin|it support|human(?: agent)?|person|agent|support|staff member)\b/g;

// Remove only the reported contact. Another clause can still ask for a transfer.
const pastContact = /\b(?:(?:da|vua|tung|recently|hom qua(?: (?:toi|minh|em))?)(?: (?:duoc|tung|recently|vua))? (?:noi(?: chuyen| may)?|tro chuyen|chuyen|ket noi|lien he|nho|gap)|(?:spoke|spoken|talked|chatted|met|transferred|connected|contacted))\b[^.,;!?\n]{0,28}?\b(?:nhan vien|nguoi ho tro|admin|it support|human(?: agent)?|person|agent|support|staff member)\b/g;
const completedContact = /\b(?:noi(?: chuyen| may)?|tro chuyen|lien he|gap|nho) (?:voi )?(?:nhan vien(?: ho tro)?|nguoi ho tro|admin) (?:roi|hom qua)\b/g;

function contactText(text: string) {
  // Keep “nhớ” distinct from “nhờ” and “mới” distinct from “mời” before folding accents.
  return normalizedFeedback(text.normalize("NFC")
    .replace(/(?<!\p{L})nhớ(?!\p{L})/giu, "remember")
    .replace(/(?<!\p{L})mới(?!\p{L})/giu, "recently"))
    // Contact verbs and their targets must belong to the same clause.
    .replace(/\b(?:nhung|nen|va|but|so|and|however)\b/g, ",");
}

export function reportsPastContact(text: string) {
  const value = contactText(text);
  return Boolean(value.match(pastContact) || value.match(completedContact));
}

export function observedHandoffText(text: string) {
  return contactText(text).replace(refusal, " ").replace(pastContact, " ").replace(completedContact, " ");
}

/** Match a direct request at a clause boundary, excluding reports of earlier conversations. */
export function requestsHumanContact(handoffText: string) {
  const vi = /^(?:(?:toi|minh|em) )?(?:(?:xin|muon|can|hay|vui long|cho (?:toi|minh|em)) )?(?:duoc )?(?:gap|noi chuyen voi|tro chuyen voi) (?:nhan vien|nguoi ho tro|admin)\b/;
  const en = /^(?:please )?(?:(?:i|we) (?:want|need|would like) to |(?:can|could|may) (?:i|we) |let (?:me|us) )?(?:speak|talk|chat) (?:with|to) (?:(?:a|an|the|real|live) ){0,2}(?:human|person|agent|support agent|staff member)\b/;
  return handoffText.split(/[.!?,;:]|\b(?:but|nhung)\b/).some(clause => vi.test(clause.trim()) || en.test(clause.trim()));
}

// A current problem outweighs an earlier fix in either clause order.
const currentFailure = /\b(?:(?:cannot|can not|can no longer|unable to|wo not) (?:connect|log in|sign in|get in|access)|(?:is|are) (?:broken|failing|down)|(?:issue|error|problem) is back|(?:broken|fails?|failed|failing|down) (?:again|now)|no longer works?|keeps? failing|stopped working(?! (?:yesterday|earlier|last|before))|lai (?:bi loi|loi|mat ket noi)|(?:bi loi|mat ket noi) lai)\b/;

export function reportsCurrentFailure(normalized: string) {
  return currentFailure.test(normalized);
}

export function reportsUnresolvedHelp(text: string): boolean {
  const value = normalizedFeedback(text);
  const unresolved = /\b(?:van|chua|khong).{0,30}(?:duoc|ket noi|hoat dong|hieu|vuong)|\b(?:still (?:stuck|broken|not working)|did not work|does not work|cannot connect|not fixed)\b/;
  const relatesToHelp = /\b(?:da thu|da lam|lam theo|thu theo|huong dan|buoc|luna|ban|tried|followed|your (?:steps|answer)|instructions)\b/;
  // Match the whole reply, so another topic or a change request is not swallowed.
  const report = value.replace(/^b[.)]\s*/, "").replace(/[.!? ]+$/, "");
  // Count only a failure contrasted with the previous fix. Do not swallow
  // a separate question or operation just because it mentions an outage.
  const clauses = report.split(/[,;.!]|\b(?:but|nhung|however)\b/).map(part => part.trim()).filter(Boolean);
  const previousFix = /^(?:(?:it|this|the issue|the problem|the vpn) was (?:fixed|solved)|(?:toi|minh|em) da (?:vao duoc|lam duoc))$/;
  const failureReport = /^(?:(?:i|we|it|the issue|the problem|(?:my |the )?vpn) )?(?:(?:cannot|can not|can no longer|am unable to|wo not) (?:connect|log in|sign in|get in)|(?:is )?(?:broken|back|failing|down)|fails?|keeps? failing|no longer works?|stopped working|lai (?:bi loi|loi|mat ket noi))(?: (?:right now|now|again|anymore))?$/;
  if (clauses.some(part => previousFix.test(part)) && clauses.some(part => failureReport.test(part)) &&
      clauses.every(part => previousFix.test(part) || failureReport.test(part))) return true;
  const vietnamese = /^(?:(?:toi|minh|em) )?(?:van )?(?:chua (?:lam )?duoc|con vuong|(?:con )?(?:bi )?loi)$/;
  const english = /^(?:(?:it|i|we|the issue|the problem) )?(?:(?:am|is|are) )?still (?:stuck|broken|(?:does |is )?not work(?:ing)?|(?:getting|seeing) (?:the |an |the same )?error)$/;
  const negativeResult = /^(?:(?:it|i) )?(?:(?:is|was|has|have|had|could|did|does) )?not (?:been |get it )?(?:fixed|solved|working|work)(?: it)?[.! ]*$/;
  // A comparison can report another person's success and the sender's failure.
  const ownResult = report.split(/[,;.!]|\b(?:but|nhung)\b/).at(-1)?.trim() ?? "";
  const cannotConnect = /^(?:i (?:still )?(?:cannot|can not) (?:connect|log in)|(?:toi|minh|em) (?:van )?(?:khong|chua) (?:the )?(?:vao|ket noi|dang nhap)(?: duoc)?)$/;
  return negativeResult.test(value) || vietnamese.test(report) || english.test(report) ||
    cannotConnect.test(ownResult) || unresolved.test(value) && relatesToHelp.test(value);
}

/** Share local emotion negation with sentiment fallback, independently of the security parser. */
export function isEmotionCueNegated(prefix: string): boolean {
  return /\b(?:khong|chua|not|never|no|without)(?:\s+(?:he|con|cam|thay|rat|co|can|muon|phai|la|really|very|feel|feeling|at|all|need|want|to)){0,6}$/.test(normalize(prefix));
}

export function expressesFrustration(text: string): boolean {
  const observed = normalize(observedFeedbackText(text));
  const cues = /\b(?:buc minh|tuc gian|tuc qua|that vong|met moi|bat luc|frustrated|angry|fed up|useless|vo ich|(?:cho|doi) (?:qua )?lau)\b/g;
  for (const match of observed.matchAll(cues)) {
    if (!isEmotionCueNegated(observed.slice(0, match.index))) return true;
  }
  return false;
}

export function declinesHumanSupport(text: string): boolean {
  const value = contactText(text);
  return Boolean(value.match(refusal)) || /\b(?:khong|chua) (?:can|muon).{0,35}(?:nhan vien|admin|nguoi|chuyen)|\b(?:do not|don't|not) (?:want|need).{0,25}(?:human|person|agent)|\b(?:dung chuyen|tiep tuc voi luna|stay with luna)\b/.test(value);
}
