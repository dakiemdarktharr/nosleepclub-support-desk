import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync, execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { evaluatePersistence, persistenceReceipt, writePersistenceReceipt } from "./persistence-receipt.mjs";
import { summarizeDevelopment } from "./development-report.mjs";

const head = execFileSync("git", ["rev-parse", "HEAD"], { encoding: "utf8" }).trim();
const result = {
  sourceRevision: head, workingTreeClean: true, persistenceVerification: "APP_RESTART_VERIFIED",
  restartReadBack: "PASS", reviewAuditRestart: "PASS", concurrentCas: "PASS", unavailableReadWrite: "PASS",
  readBack: { requestId: "11111111-1111-4111-8111-111111111111", appRestarts: 2, versionBeforeReview: 1, versionAfterReview: 2 },
};
function inTemp(work) {
  const folder = mkdtempSync(join(tmpdir(), "persistence-receipt-"));
  try { return work(join(folder, "receipt.json")); }
  finally { rmSync(folder, { recursive: true, force: true }); }
}
const gate = (file) => spawnSync(process.execPath, ["scripts/persistence-gate.mjs", file], { encoding: "utf8", env: { ...process.env, GITHUB_STEP_SUMMARY: "" } });

test("a check without a test database is recorded as NOT_PERFORMED and blocks the release claim", () => inTemp((file) => {
  const env = { ...process.env, SUPPORT_PERSISTENCE_RECEIPT: file };
  // The runner's own marker would make the nested run report to this process instead.
  for (const key of ["SUPPORT_TEST_MONGO_URI", "SUPPORT_TEST_MONGO_ACK", "NODE_TEST_CONTEXT"]) delete env[key];
  const run = spawnSync(process.execPath, ["--test", "--test-reporter=tap", "scripts/mongo-restart.integration.test.mjs"], { encoding: "utf8", env });
  assert.equal(run.status, 0);
  assert.match(run.stdout, /# skipped 1/);
  assert.ok(existsSync(file), "a skipped check must leave a receipt that says so");
  const receipt = JSON.parse(readFileSync(file, "utf8"));
  assert.equal(receipt.status, "NOT_PERFORMED");
  assert.equal(receipt.performed, false);
  const verdict = gate(file);
  assert.equal(verdict.status, 1);
  assert.equal(JSON.parse(verdict.stdout).releaseClaim, "BLOCKED");
}));
test("an unsafe target is recorded as FAILED, never as skipped or passed", () => inTemp((file) => {
  const env = { ...process.env, SUPPORT_PERSISTENCE_RECEIPT: file, SUPPORT_TEST_MONGO_URI: "mongodb://example.test:27028/", SUPPORT_TEST_MONGO_ACK: "isolated-local-synthetic" };
  delete env.NODE_TEST_CONTEXT;
  const run = spawnSync(process.execPath, ["--test", "scripts/mongo-restart.integration.test.mjs"], { encoding: "utf8", env });
  assert.equal(run.status, 1);
  assert.equal(JSON.parse(readFileSync(file, "utf8")).status, "FAILED");
  assert.equal(gate(file).status, 1);
}));
test("only a complete restart read-back of this commit allows the claim", () => inTemp((file) => {
  writePersistenceReceipt(persistenceReceipt("PASSED", { result }), file);
  const verdict = gate(file);
  assert.equal(verdict.status, 0, verdict.stdout);
  assert.deepEqual(JSON.parse(verdict.stdout), { sourceRevision: head, status: "PASSED", releaseClaim: "ALLOWED", reasons: [], requestId: result.readBack.requestId });
}));
test("missing, incomplete, older or uncommitted evidence stays blocked", () => {
  const verdict = (change) => evaluatePersistence(persistenceReceipt("PASSED", { result: { ...result, ...change } }), head);
  assert.equal(evaluatePersistence(undefined, head).status, "NOT_PERFORMED");
  assert.equal(evaluatePersistence({ status: "PASSED" }, head).status, "FAILED");
  for (const change of [{ restartReadBack: "NOT_PERFORMED" }, { persistenceVerification: "NOT_PERFORMED" }, { readBack: undefined },
    { readBack: { ...result.readBack, appRestarts: 0 } }, { readBack: { ...result.readBack, versionAfterReview: 1 } }])
    assert.deepEqual([verdict(change).status, verdict(change).releaseClaim], ["FAILED", "BLOCKED"], JSON.stringify(change));
  for (const change of [{ sourceRevision: "0".repeat(40) }, { workingTreeClean: false }])
    assert.deepEqual([verdict(change).status, verdict(change).releaseClaim], ["PASSED", "BLOCKED"], JSON.stringify(change));
});
test("the development report never presents its in-process read-back as restart persistence", () => {
  const report = summarizeDevelopment({ results: [{ caseId: "a", expected: { action: "ESCALATE", bucket: "TEST" }, persistence: { pass: true } }] });
  assert.equal(report.readbackPassed, 1);
  assert.equal(report.persistence.status, "NOT_PERFORMED");
  assert.equal(report.persistence.releaseClaim, "BLOCKED");
});
