import type { SupportRequest } from "./contracts";

// The array is the full history. Only an automatic guide or chat can supply
// an answer for the current decision.
export function currentAssistance(request: SupportRequest) {
  const decision = request.decision;
  if (decision?.action === "AUTO_APPROVE" &&
      (decision.handlingMode === "GUIDE" || decision.handlingMode === "LLM_ASSIST"))
    return request.assistance.at(-1);
  return undefined;
}
