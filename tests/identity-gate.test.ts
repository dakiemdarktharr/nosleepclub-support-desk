import { afterEach, expect, it, vi } from "vitest";

const store = vi.hoisted(() => vi.fn(async () => { throw new Error("the identity store must not be reached"); }));
vi.mock("@/lib/identity-store", () => ({ identityStore: store, identityTransaction: store }));
import { POST } from "@/app/api/identity/[...path]/route";

afterEach(() => vi.unstubAllEnvs());

it.each([
  ["login", { employeeId: "EMP-001" }],
  ["applications", { fullName: "Synthetic Person" }],
  ["authority/request", {}],
])("refuses POST %s outside the public demo before anything is read or written", async (route, body) => {
  vi.stubEnv("NODE_ENV", "production");
  vi.stubEnv("SUPPORT_ACCESS_MODE", "organization");
  const response = await POST(
    new Request(`https://example.test/api/identity/${route}`, { method: "POST", headers: { "content-type": "application/json", origin: "https://example.test" }, body: JSON.stringify(body) }),
    { params: Promise.resolve({ path: route.split("/") }) },
  );
  expect(response.status).toBe(403);
  expect((await response.json()).error.code).toBe("ORGANIZATION_AUTH_REQUIRED");
  expect(response.headers.get("set-cookie")).toBeNull();
  expect(store).not.toHaveBeenCalled();
});
