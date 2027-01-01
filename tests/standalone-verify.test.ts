import { afterEach, expect, it, vi } from "vitest";
import { POST as create } from "@/app/api/support/verify-runs/route";
import { POST as runCase } from "@/app/api/support/verify-runs/[id]/cases/route";
import { GET as read } from "@/app/api/support/verify-runs/[id]/route";
import { demoCookie, newDemoToken } from "@/lib/demo-cookie";
import { resetDemoSandboxesForTest } from "@/lib/demo-sandbox";

vi.mock("node:async_hooks", () => import("../standalone/shims/async-hooks"));
afterEach(() => { resetDemoSandboxesForTest(); vi.unstubAllEnvs(); });

it("keeps every case and the completed Verify status under the one-file scope shim", async () => {
  vi.stubEnv("AI_PROVIDER", "mock");
  vi.stubEnv("MONGODB_URI", "");
  vi.stubEnv("IDENTITY_MONGODB_URI", "");
  vi.stubEnv("SUPPORT_ACCESS_MODE", "public-demo");
  const cookie = demoCookie + "=" + newDemoToken();
  const api = (path: string, body?: object) => new Request("http://localhost/api/support/verify-runs" + path, {
    method: body ? "POST" : "GET", headers: { cookie, "content-type": "application/json" }, body: JSON.stringify(body),
  });
  const created = await create(api("", { pack: "de-a-v3" }));
  expect(created.status).toBe(201);
  const { data: run } = await created.json();
  expect(run.cases).toHaveLength(5);
  const context = { params: Promise.resolve({ id: run.id }) };
  for (const [i, entry] of run.cases.entries()) {
    const result = await runCase(api("/" + run.id + "/cases", { caseId: entry.caseId }), context);
    expect(result.status).toBe(200);
    const { data: current } = await result.json();
    expect(current.results).toHaveLength(i + 1);
    const { data: saved } = await (await read(api("/" + run.id), context)).json();
    expect(saved.results).toEqual(current.results);
    expect(saved.status).toBe(i === 4 ? "COMPLETE" : "RUNNING");
  }
});
