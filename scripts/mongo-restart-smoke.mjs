// Synthetic integration check. Never prints credentials, response bodies or DB errors.
import assert from "node:assert/strict";
import { createHash, createHmac, randomBytes, randomUUID } from "node:crypto";
import { spawn, execFileSync } from "node:child_process";
import { readdir } from "node:fs/promises";
import { createServer } from "node:net";
import { once } from "node:events";
import { setTimeout as delay } from "node:timers/promises";
import { MongoClient } from "mongodb";
import { validateMongoSmokeConfig } from "./mongo-smoke-guard.mjs";
import { pathToFileURL } from "node:url";

const base = "http://127.0.0.1:3227";
let child, client, unavailable;
// Names the step that failed without exposing a database error or response body.
let stage = "checking the isolated test configuration";
export const smokeStage = () => stage;
// Synthetic reviewer that exists only in the disposable database of this run.
const reviewerId = "smokeit";
const adminSecret = randomBytes(24).toString("hex");
const sessionToken = randomBytes(32).toString("hex");
async function stop() {
  if (child && child.exitCode === null && child.signalCode === null) {
    const exited = once(child, "exit");
    child.kill();
    await exited;
  }
  child = undefined;
}
async function api(path, body, signedIn = true) {
  const response = await fetch(base + path, {
    redirect: "error", signal: AbortSignal.timeout(20000),
    headers: { ...(body ? { "content-type": "application/json" } : {}), ...(signedIn ? { cookie: `vng_identity=${sessionToken}` } : {}) },
    ...(body ? { method: "POST", body: JSON.stringify(body) } : {}),
  });
  return { status: response.status, body: await response.json() };
}
async function start(uri, database, revision, expectUnavailable = false) {
  // Refuse occupied ports; never reuse or kill another application's server.
  const probe = createServer();
  probe.listen(3227, "127.0.0.1");
  await once(probe, "listening");
  await new Promise((resolve) => probe.close(resolve));
  const env = {};
  for (const [key, value] of Object.entries(process.env))
    if (/^(path|systemroot|windir|temp|tmp|home|userprofile)$/i.test(key)) env[key] = value;
  Object.assign(env, { NODE_ENV: "production", NEXT_TELEMETRY_DISABLED: "1", AI_PROVIDER: "mock", OPENAI_API_KEY: "", MONGODB_URI: uri, MONGODB_DB: database, SUPPORT_ACCESS_MODE: "public-demo", APP_REVISION: revision, IDENTITY_MONGODB_DB: database, ADMIN_LOGIN_SECRET: adminSecret });
  child = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "--hostname", "127.0.0.1", "--port", "3227"], { env, stdio: "ignore", windowsHide: true });
  let launchFailed = false;
  child.on("error", () => { launchFailed = true; });
  const deadline = Date.now() + 40_000;
  for (let i = 0; i < 40 && Date.now() < deadline; i++) {
    if (launchFailed || child.exitCode !== null) throw new Error("Owned server failed to start.");
    try {
      // A static page establishes startup even when Mongo health must fail.
      const page = await fetch(base, { redirect: "error", signal: AbortSignal.timeout(2000) });
      if (page.ok) {
        const health = await api("/api/support/health", undefined, false);
        if (expectUnavailable) assert.equal(health.status, 503);
        else {
          assert.equal(health.status, 200);
          assert.equal(health.body.data.sourceRevision, revision);
          assert.equal(health.body.data.storage, "MONGODB");
          assert.equal(health.body.data.provider, "mock");
        }
        return;
      }
    } catch { /* Retry startup; only a bounded, generic failure escapes. */ }
    await delay(250);
  }
  throw new Error("Owned server readiness failed.");
}
async function run() {
  const uri = validateMongoSmokeConfig(process.env, await readdir("."));
  const sourceRevision = execFileSync("git", ["rev-parse", "HEAD"], { encoding: "utf8" }).trim();
  const workingTreeClean = !execFileSync("git", ["status", "--porcelain"], { encoding: "utf8" }).trim();
  assert.match(sourceRevision, /^[a-f0-9]{40}$/);
  const database = `support_persistence_test_${randomUUID().replaceAll("-", "")}`;
  const revision = `${sourceRevision}:synthetic-${randomUUID()}`;
  stage = "preparing the empty synthetic database";
  client = new MongoClient(uri, { serverSelectionTimeoutMS: 3000 });
  const db = client.db(database);
  assert.equal((await db.listCollections().toArray()).length, 0);
  const mongodbVersion = (await db.admin().serverInfo()).version;
  await db.collection("identity_employees").insertOne({ id: reviewerId, fullName: "Synthetic Reviewer", department: "engineering", status: "ACTIVE", profileId: "smoke", profileVersion: 1, roles: ["identity-admin"], applicationId: "smoke", createdAt: new Date().toISOString() });
  await db.collection("identity_sessions").insertOne({ hash: createHash("sha256").update(sessionToken).digest("hex"), employeeId: reviewerId, assurance: "demo", expiresAt: new Date(Date.now() + 60 * 60_000), adminProof: createHmac("sha256", adminSecret).update("vng-admin-session-v1").digest("hex") });
  stage = "starting the app";
  await start(uri, database, revision);
  stage = "creating the synthetic request";
  const payload = { rawText: "VPN lỗi; client_secret: SYNTHETIC_RESTART_ONLY", fields: { department: "engineering", employeeId: reviewerId }, confirmed: true, idempotencyKey: randomUUID() };
  const before = await api("/api/support/requests", payload);
  assert.equal(before.status, 201);
  const request = before.body.data;
  assert.ok(request.id);
  assert.ok(!JSON.stringify(request).includes("SYNTHETIC_RESTART_ONLY"));
  assert.deepEqual((await db.collection("v3_support_requests").findOne({ _id: request.id })).data, request);
  assert.equal((await api(`/api/support/requests/${request.id}`, undefined, false)).status, 404);
  stage = "reading the request back after the first restart";
  await stop();
  await start(uri, database, revision);
  const after = await api(`/api/support/requests/${request.id}`);
  assert.equal(after.status, 200);
  assert.deepEqual(after.body.data, request);
  const firstAudit = await api(`/api/support/events?requestId=${request.id}`);
  assert.equal(firstAudit.status, 200);
  assert.deepEqual(firstAudit.body.data, request.events);
  stage = "recording one of two concurrent reviewer decisions";
  const review = { version: request.version, action: "STOP", reason: "Synthetic persistence concurrency check" };
  const updates = await Promise.all([api(`/api/review/${request.id}`, review), api(`/api/review/${request.id}`, review)]);
  assert.deepEqual(updates.map((result) => result.status).sort(), [200, 409]);
  const stored = (await api(`/api/support/requests/${request.id}`)).body.data;
  assert.equal(stored.version, request.version + 1);
  assert.equal(stored.events.filter((event) => event.action === "STOP").length, 1);
  stage = "reading the decision and audit back after the second restart";
  await stop();
  // A second restart must preserve the human decision and its complete audit,
  // not merely the initial request document created before review.
  await start(uri, database, revision);
  const reviewed = await api(`/api/support/requests/${request.id}`);
  assert.equal(reviewed.status, 200);
  assert.deepEqual(reviewed.body.data, stored);
  const reviewedAudit = await api(`/api/support/events?requestId=${request.id}`);
  assert.equal(reviewedAudit.status, 200);
  assert.deepEqual(reviewedAudit.body.data, stored.events);
  assert.deepEqual((await db.collection("v3_support_requests").findOne({ _id: request.id })).data, stored);
  stage = "refusing reads and writes without a database";
  await stop();
  // Owned non-Mongo listener models a broken DB connection without stopping Mongo.
  unavailable = createServer((socket) => socket.destroy());
  unavailable.listen(0, "127.0.0.1");
  await once(unavailable, "listening");
  await start(`mongodb://127.0.0.1:${unavailable.address().port}/`, database, revision, true);
  assert.equal((await api(`/api/support/requests/${request.id}`)).status, 503);
  assert.equal((await api("/api/support/requests", { ...payload, idempotencyKey: randomUUID() })).status, 503);
  assert.deepEqual((await db.collection("v3_support_requests").findOne({ _id: request.id })).data, stored);
  // Restarts between a write and its read-back; the last start has no database.
  const readBack = { requestId: request.id, appRestarts: 2, versionBeforeReview: request.version, versionAfterReview: stored.version, auditEvents: stored.events.length };
  return { readBack, sourceRevision, workingTreeClean, node: process.version, mongodbVersion, database, evidence: "local-synthetic-mongo", provider: "mock", persistenceVerification: "APP_RESTART_VERIFIED", restartReadBack: "PASS", reviewAuditRestart: "PASS", concurrentCas: "PASS", unavailableReadWrite: "PASS", mongoServerRestart: "NOT_PERFORMED", identityTransactions: "NOT_PERFORMED", productionPersistence: "NOT_TESTED", cleanup: "No data deleted; retain disposable database for inspection." };
}
export async function runMongoSmoke() {
  try { return await run(); }
  finally {
    await stop();
    if (unavailable) await new Promise((resolve) => unavailable.close(resolve));
    await client?.close();
  }
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try { console.log(JSON.stringify(await runMongoSmoke(), null, 2)); }
  catch { console.error("Mongo smoke failed or refused. Check isolation guards, local Mongo, free port 3227 and a completed build. persistenceVerification=NOT_PERFORMED."); process.exitCode = 1; }
}
