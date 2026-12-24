import { AsyncLocalStorage } from "node:async_hooks";

/** Which data a server operation may touch. Chosen only from the server-side
 * identity session (see support-access.ts); no request field can select "live". */
export type StoreName = "requests" | "previews" | "verifyRuns" | "groupReplies" | "incidents";
export const storeNames: readonly StoreName[] = ["requests", "previews", "verifyRuns", "groupReplies", "incidents"];
export type DemoStore = Record<StoreName, Map<string, unknown>>;
export type ModelCaller = { tier: "demo" | "employee" | "reviewer"; client: string };
/** demo: this visitor's private sample sandbox. null: stored (live) data. */
export type DataScope = { demo: DemoStore | null; caller: ModelCaller };

const storage = new AsyncLocalStorage<DataScope>();

export function withDataScope<T>(scope: DataScope, work: () => Promise<T>): Promise<T> {
  return storage.run(scope, work);
}

export function dataScope(): DataScope {
  const scope = storage.getStore();
  if (scope) return scope;
  // Unit tests call services directly. A served request that forgot to choose a
  // scope must fail instead of silently reading stored data.
  if (process.env.NODE_ENV === "test") return { demo: null, caller: { tier: "reviewer", client: "test" } };
  throw new Error("DATA_SCOPE_REQUIRED");
}

/** Sandbox map for demo callers; otherwise the process-local store used without MongoDB. */
export function scopedMap<T>(name: StoreName, live: () => Map<string, T>): Map<string, T> {
  const { demo } = dataScope();
  return demo ? (demo[name] as Map<string, T>) : live();
}
