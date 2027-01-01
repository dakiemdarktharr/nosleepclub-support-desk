import { extractIntake } from "@/domain/text";
import { evaluatePolicy } from "@/domain/policy";
import type { CanonicalRequest, Decision, SupportInput } from "@/domain/contracts";
import { divisionForCanonical } from "@/domain/support-divisions";
import type { Line } from "./store";

export function lineForDecision(canonical: CanonicalRequest, decision: Decision): Line {
  return decision.action === "ESCALATE" ? "PERSON" : (decision.division ?? divisionForCanonical(canonical));
}
/** The same rules the server uses, run early so the plug can move while someone types. */
export function lineForText(rawText: string): Line | null {
  if (rawText.trim().length < 6) return null;
  const input: SupportInput = { mode: "freeform", serviceGroup: "OTHER", rawText, fields: {}, confirmed: false, idempotencyKey: "" };
  const canonical = extractIntake(input);
  if (canonical.intentLabel === "UNKNOWN_SUPPORT_REQUEST") return null;
  return lineForDecision(canonical, evaluatePolicy(canonical));
}
