import { createHash } from "node:crypto";
import type { SupportRequest } from "@/domain/contracts";
import { withDataScope, storeNames, type DemoStore, type StoreName } from "./data-scope";
import { demoCookie, demoCookiePattern, demoMaxAgeSeconds, newDemoToken } from "./demo-cookie";
import { clientKey } from "./client-key";
import { liveSupportDatabase, SupportError } from "./support-repository";

/* Sample data for visitors without a reviewer sign-in. One document per visitor so
 * that any serverless instance sees the same sandbox. While a sandbox is active the
 * normal repositories run against its maps and receive no database handle, so no
 * query can reach stored records. */

const collectionName = "v3_demo_sandboxes";
// Worst case is about 150 MB in total, so sample data cannot fill a small database.
const maxBytes = 1_000_000;
const utf8 = new TextEncoder();
const maxSandboxes = 150;
const maxSandboxesPerClient = 20;

export type SandboxDocument = {
  _id: string;
  version: number;
  data: string;
  requestIds: string[];
  client: string;
  updatedAt: Date;
  expiresAt: Date;
};
type Runtime = { demoSandboxes?: Map<string, SandboxDocument>; demoIndexes?: Promise<unknown> };
const runtime = globalThis as typeof globalThis & Runtime;
const memory = () => (runtime.demoSandboxes ??= new Map());
const digest = (value: string) => createHash("sha256").update(value).digest("hex");

async function collection() {
  const db = liveSupportDatabase();
  if (!db) return null;
  const sandboxes = db.collection<SandboxDocument>(collectionName);
  runtime.demoIndexes ??= Promise.all([
    sandboxes.createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 }),
    sandboxes.createIndex({ requestIds: 1 }),
    sandboxes.createIndex({ client: 1, updatedAt: 1 }),
  ]).catch((error: unknown) => {
    runtime.demoIndexes = undefined;
    throw error;
  });
  await runtime.demoIndexes;
  return sandboxes;
}
async function findSandbox(id: string) {
  const sandboxes = await collection();
  return sandboxes ? sandboxes.findOne({ _id: id }) : (memory().get(id) ?? null);
}
async function findSandboxByRequest(requestId: string) {
  const sandboxes = await collection();
  const row = sandboxes
    ? await sandboxes.findOne({ requestIds: requestId, expiresAt: { $gt: new Date() } })
    : ([...memory().values()].find((item) => item.requestIds.includes(requestId) && +item.expiresAt > Date.now()) ?? null);
  return row;
}
/** Bound storage: oldest sandboxes go first, a single client's own before anyone else's. */
async function makeRoom(client: string) {
  const sandboxes = await collection();
  if (sandboxes) {
    for (const [filter, limit] of [[{ client }, maxSandboxesPerClient], [{}, maxSandboxes]] as const) {
      const excess = (await sandboxes.countDocuments(filter)) - limit + 1;
      if (excess <= 0) continue;
      const old = await sandboxes.find(filter, { projection: { _id: 1 } }).sort({ updatedAt: 1 }).limit(excess).toArray();
      await sandboxes.deleteMany({ _id: { $in: old.map((row) => row._id) } });
    }
    return;
  }
  const rows = () => [...memory().values()].sort((a, b) => +a.updatedAt - +b.updatedAt);
  const mine = rows().filter((row) => row.client === client);
  for (const row of mine.slice(0, Math.max(0, mine.length - maxSandboxesPerClient + 1))) memory().delete(row._id);
  const all = rows();
  for (const row of all.slice(0, Math.max(0, all.length - maxSandboxes + 1))) memory().delete(row._id);
}

type Entries = Record<StoreName, Map<string, string>>;
const encode = (value: unknown) =>
  JSON.stringify(value, function (this: Record<string, unknown>, key, current: unknown) {
    // JSON turns dates into strings before the replacer runs; keep previews and incidents typed.
    return this[key] instanceof Date ? { $date: (this[key] as Date).toISOString() } : current;
  });
const decode = <T>(value: string) =>
  JSON.parse(value, (_key, current: unknown) =>
    current && typeof current === "object" && "$date" in current && Object.keys(current).length === 1
      ? new Date(String(current.$date))
      : current,
  ) as T;

function parseEntries(row: SandboxDocument | null): Entries {
  const live = row && +row.expiresAt > Date.now() ? (JSON.parse(row.data) as Record<string, [string, string][]>) : {};
  return Object.fromEntries(storeNames.map((name) => [name, new Map(live[name] ?? [])])) as Entries;
}
const serialize = (entries: Entries) =>
  JSON.stringify(Object.fromEntries(storeNames.map((name) => [name, [...entries[name]]])));

type Change = { name: StoreName; key: string; before: string | undefined; after: string | undefined };
function changes(base: Entries, store: DemoStore): Change[] {
  return storeNames.flatMap((name) => {
    const keys = new Set([...base[name].keys(), ...store[name].keys()]);
    return [...keys].flatMap((key) => {
      const before = base[name].get(key);
      const after = store[name].has(key) ? encode(store[name].get(key)) : undefined;
      return before === after ? [] : [{ name, key, before, after }];
    });
  });
}
type Run = { version: number; status: string; results: Array<{ caseId: string }>; cases: unknown[] };
/** Apply only what this request changed to the newest copy, so parallel calls do not erase each other. */
function merge(latest: Entries, changed: Change[]) {
  for (const { name, key, before, after } of changed) {
    const current = latest[name].get(key);
    if (current !== before && current !== after) {
      if (name === "groupReplies" && current && after) {
        const fingerprint = (reply: string) => decode<{ fingerprint: string }>(reply).fingerprint;
        if (fingerprint(current) !== fingerprint(after))
          throw new SupportError("IDEMPOTENCY_CONFLICT", "Mã gửi đã được dùng cho nội dung khác.", 409);
      }
      // Concurrent seeding or a repeated reply with identical content: first writer wins.
      if (before === undefined || name === "previews" || name === "groupReplies") continue;
      if (name !== "verifyRuns" || current === undefined || after === undefined)
        throw new SupportError("VERSION_CONFLICT", "Dữ liệu mẫu vừa thay đổi. Tải lại trước khi thao tác.", 409);
      // Stop/resume may arrive while a case is still running: keep both.
      const theirs = decode<Run>(current), ours = decode<Run>(after), base = decode<Run>(before);
      const results = [...theirs.results, ...ours.results.filter((row) => !theirs.results.some((old) => old.caseId === row.caseId))];
      latest[name].set(key, encode({
        ...theirs,
        results,
        status: results.length === theirs.cases.length ? "COMPLETE" : ours.status === base.status ? theirs.status : ours.status,
        version: Math.max(theirs.version, ours.version) + 1,
      }));
      continue;
    }
    if (after === undefined) latest[name].delete(key);
    else latest[name].set(key, after);
  }
}

// Parallel submissions can each create a new incident before either snapshot is saved.
// Reconcile only the just-created group and ticket, on each attempt at the versioned write.
function joinExistingIncident(latest: Entries, created: Change, changed: Change[]) {
  const incident = changed.find((item) => item.name === "incidents" && item.before === undefined);
  if (!incident?.after || !created.after) return;
  const { activeKey } = decode<{ activeKey?: string }>(incident.after);
  if (!activeKey) return;
  for (const [id, value] of latest.incidents) {
    if (id === incident.key) continue;
    const other = decode<{ activeKey?: string; expiresAt: Date }>(value);
    if (other.activeKey !== activeKey || +other.expiresAt <= Date.now()) continue;
    const receipt = decode<SupportRequest>(created.after);
    if (receipt.incidentId !== incident.key) return;
    receipt.incidentId = id;
    for (const event of receipt.events) {
      if (event.action === "INCIDENT_LINKED") event.explanation = event.explanation.replace(incident.key, id);
    }
    latest.requests.set(created.key, encode(receipt));
    latest.incidents.delete(incident.key);
    return receipt;
  }
}

async function save(id: string, client: string, changed: Change[], isSubmission: boolean) {
  const created = isSubmission && changed.find((item) => item.name === "requests" && item.before === undefined);
  for (let attempt = 0; attempt < 6; attempt++) {
    const row = await findSandbox(id);
    const latest = parseEntries(row);
    // A competing submit may have committed while this one was being analysed.
    // Discard the entire losing attempt, including its incident changes.
    if (created && created.after) {
      const stored = latest.requests.get(created.key);
      if (stored) {
        const winner = decode<SupportRequest>(stored);
        if (winner.fingerprint !== decode<SupportRequest>(created.after).fingerprint)
          throw new SupportError("IDEMPOTENCY_CONFLICT", "Mã gửi này đã dùng cho nội dung khác.", 409);
        return winner;
      }
    }
    const sizeBefore = row && +row.expiresAt > Date.now() ? utf8.encode(row.data).byteLength : 0;
    merge(latest, changed);
    const linked = created ? joinExistingIncident(latest, created, changed) : undefined;
    const data = serialize(latest);
    const size = utf8.encode(data).byteLength;
    if (size > maxBytes && size > sizeBefore)
      throw new SupportError("SAMPLE_FULL", "Vùng dữ liệu mẫu đã đầy. Thử lại sau 24 giờ.", 429);
    const next: SandboxDocument = {
      _id: id,
      version: (row?.version ?? 0) + 1,
      data,
      requestIds: [...latest.requests.keys()],
      client: row?.client ?? client,
      updatedAt: new Date(),
      expiresAt: new Date(Date.now() + demoMaxAgeSeconds * 1000),
    };
    if (!row) await makeRoom(client);
    const sandboxes = await collection();
    if (sandboxes) {
      if (row) {
        if ((await sandboxes.replaceOne({ _id: id, version: row.version }, next)).matchedCount) return linked;
      } else {
        try {
          await sandboxes.insertOne(next);
          return linked;
        } catch (error) {
          if ((error as { code?: number }).code !== 11000) throw error;
        }
      }
    } else if ((memory().get(id)?.version ?? 0) === (row?.version ?? 0)) {
      memory().set(id, next);
      return linked;
    }
  }
  throw new SupportError("VERSION_CONFLICT", "Dữ liệu mẫu đang cập nhật. Thử lại.", 409);
}

export function demoToken(request: Request) {
  const value = request.headers.get("cookie")?.split(";").map((item) => item.trim())
    .find((item) => item.startsWith(`${demoCookie}=`))?.slice(demoCookie.length + 1);
  return value && demoCookiePattern.test(value) ? value : newDemoToken();
}

export async function withDemoSandbox<T>(
  request: Request,
  options: {
    /** A full tracking link works in another browser, for sample records only. */
    requestId?: string;
    /** Fills a sandbox that has no records or test runs yet. */
    seed?: (seedKey: string) => Promise<void>;
    submissionReceipt?: (winner: SupportRequest) => T;
  },
  work: () => Promise<T>,
): Promise<T> {
  const client = digest(clientKey(request));
  const token = demoToken(request);
  let id = digest(token);
  let row = await findSandbox(id);
  if (options.requestId && !parseEntries(row).requests.has(options.requestId)) {
    const owner = await findSandboxByRequest(options.requestId);
    if (owner) { row = owner; id = owner._id; }
  }
  const base = parseEntries(row);
  const store = Object.fromEntries(storeNames.map((name) =>
    [name, new Map([...base[name]].map(([key, value]) => [key, decode(value)]))])) as DemoStore;
  return withDataScope({ demo: store, caller: { tier: "demo", client: clientKey(request) } }, async () => {
    if (options.seed && !store.requests.size && !store.verifyRuns.size) await options.seed(token);
    let result: T;
    try {
      result = await work();
    } catch (error) {
      // Keep partial receipts without masking the original failure.
      const changed = changes(base, store);
      if (changed.length) await save(id, client, changed, !!options.submissionReceipt).catch(() => undefined);
      throw error;
    }
    const changed = changes(base, store);
    if (!changed.length) {
      // Refresh activity without rewriting a concurrent writer's snapshot or
      // bringing back a sandbox that expired while the request was running.
      const now = new Date();
      if (row && row.expiresAt > now) {
        const expiresAt = new Date(+now + demoMaxAgeSeconds * 1000);
        const sandboxes = await collection();
        if (sandboxes) {
          await sandboxes.updateOne({ _id: id, expiresAt: { $gt: now } },
            { $max: { updatedAt: now, expiresAt } });
        } else if (memory().get(id) === row) {
          row.updatedAt = now;
          row.expiresAt = expiresAt;
        }
      }
      return result;
    }
    const receipt = await save(id, client, changed, !!options.submissionReceipt);
    return receipt && options.submissionReceipt ? options.submissionReceipt(receipt) : result;
  });
}

export function resetDemoSandboxesForTest() {
  if (process.env.NODE_ENV !== "test") throw new Error("TEST_ONLY");
  memory().clear();
}
