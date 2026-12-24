import { createHash } from "node:crypto";
import type { Db } from "mongodb";
import type { ModelCaller } from "./data-scope";

/* Daily caps on paid provider calls. Counters live in MongoDB so every serverless
 * instance shares them; they hold no ticket or identity data. */

const limits = {
  demo: ["AI_DEMO_DAILY_LIMIT", 300],
  employee: ["AI_EMPLOYEE_DAILY_LIMIT", 500],
  reviewer: ["AI_REVIEWER_DAILY_LIMIT", 500],
  client: ["AI_CLIENT_DAILY_LIMIT", 100],
} as const;
function limit(name: keyof typeof limits) {
  const [variable, fallback] = limits[name];
  const raw = process.env[variable]?.trim();
  if (!raw) return fallback;
  const value = Number(raw);
  // A mistyped cap stops spending rather than removing the cap.
  return Number.isInteger(value) && value >= 0 ? value : 0;
}
type Counter = { _id: string; count: number; expiresAt: Date };
const runtime = globalThis as typeof globalThis & { modelBudget?: Map<string, number>; modelBudgetIndex?: Promise<unknown> };

async function take(db: Db | null, key: string, max: number, expiresAt: Date) {
  if (max <= 0) return false;
  if (!db) {
    const counts = (runtime.modelBudget ??= new Map());
    if (counts.size > 5000) counts.clear();
    const count = (counts.get(key) ?? 0) + 1;
    counts.set(key, count);
    return count <= max;
  }
  const counters = db.collection<Counter>("v3_model_budget");
  runtime.modelBudgetIndex ??= counters.createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 })
    .catch(() => { runtime.modelBudgetIndex = undefined; });
  await runtime.modelBudgetIndex;
  const row = await counters.findOneAndUpdate(
    { _id: key },
    { $inc: { count: 1 }, $setOnInsert: { expiresAt } },
    { upsert: true, returnDocument: "after" },
  );
  return Boolean(row && row.count <= max);
}

/** false means: do not call the provider. The app then uses its reviewed fallbacks. */
export async function reserveDailyModelCall(database: () => Db | null, caller: ModelCaller, now = new Date()) {
  const day = now.toISOString().slice(0, 10);
  const expiresAt = new Date(Date.parse(`${day}T00:00:00.000Z`) + 3 * 86_400_000);
  try {
    const db = database();
    // Check the client first: one blocked visitor must not consume the shared allowance.
    if (caller.tier !== "reviewer") {
      const client = createHash("sha256").update(caller.client).digest("hex").slice(0, 32);
      if (!(await take(db, `${day}:client:${client}`, limit("client"), expiresAt))) return false;
    }
    return await take(db, `${day}:${caller.tier}`, limit(caller.tier), expiresAt);
  } catch {
    return false;
  }
}
export function resetModelBudgetForTest() {
  if (process.env.NODE_ENV !== "test") throw new Error("TEST_ONLY");
  runtime.modelBudget = new Map();
}
