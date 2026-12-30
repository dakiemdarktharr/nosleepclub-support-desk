// One rule for what counts as proof that stored requests survive an app restart.
// A skipped, failed, unfinished or older check is never reported as a pass.
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { dirname } from "node:path";

export const receiptPath = "artifacts/persistence-results.json";
export const persistenceChecks = ["restartReadBack", "reviewAuditRestart", "concurrentCas", "unavailableReadWrite"];

/** status: PASSED | FAILED | NOT_PERFORMED. `result` is the harness output and exists only after a full run. */
export function persistenceReceipt(status, { reason, result, checkedAt = new Date().toISOString() } = {}) {
  return { status, performed: status === "PASSED", checkedAt, ...(reason ? { reason } : {}), ...(result ? { result } : {}) };
}
export function writePersistenceReceipt(receipt, file = receiptPath) {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, JSON.stringify(receipt, null, 2) + "\n");
}
export function readPersistenceReceipt(file = receiptPath) {
  try { return JSON.parse(readFileSync(file, "utf8")); }
  catch { return undefined; }
}

/** The claim is recomputed from the evidence; a receipt that only says "PASSED" is not enough. */
export function evaluatePersistence(receipt, sourceRevision) {
  if (!receipt || receipt.status === "NOT_PERFORMED")
    return { status: "NOT_PERFORMED", releaseClaim: "BLOCKED", reasons: [receipt?.reason ?? "No persistence receipt: the restart check has not run."] };
  const { result } = receipt, readBack = result?.readBack, reasons = [];
  if (receipt.status !== "PASSED") reasons.push(receipt.reason ?? "The restart check did not pass.");
  if (result?.persistenceVerification !== "APP_RESTART_VERIFIED") reasons.push("No APP_RESTART_VERIFIED result.");
  for (const check of persistenceChecks) if (result?.[check] !== "PASS") reasons.push(`${check} is not PASS.`);
  if (!readBack?.requestId || !(readBack.appRestarts >= 2) || readBack.versionAfterReview !== readBack.versionBeforeReview + 1)
    reasons.push("No read-back of the same synthetic request across app restarts.");
  if (reasons.length) return { status: "FAILED", releaseClaim: "BLOCKED", reasons };
  if (!sourceRevision || result.sourceRevision !== sourceRevision) reasons.push("The receipt belongs to another commit.");
  if (result.workingTreeClean !== true) reasons.push("The checked files had uncommitted changes.");
  return { status: "PASSED", releaseClaim: reasons.length ? "BLOCKED" : "ALLOWED", reasons, requestId: readBack.requestId };
}
