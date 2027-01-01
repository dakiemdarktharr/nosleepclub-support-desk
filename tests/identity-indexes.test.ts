import { expect, it, vi } from "vitest";
import { identityStore } from "@/lib/identity-store";

const index = vi.hoisted(() => vi.fn());
vi.mock("mongodb", async (original) => ({
  ...(await original<typeof import("mongodb")>()),
  MongoClient: class {
    connect = vi.fn();
    db = () => ({
      command: vi.fn(),
      createCollection: vi.fn(),
      collection: (name: string) => ({ createIndex: (key: unknown) => index(name, key) }),
    });
  },
}));

it("covers unfiltered identity lists including the tie breaker for pagination", async () => {
  vi.stubEnv("IDENTITY_MONGODB_URI", "mongodb://synthetic.invalid");
  vi.stubEnv("IDENTITY_MONGODB_DB", "synthetic");
  try {
    await identityStore();
    expect.soft(index).toHaveBeenCalledWith("identity_applications", { createdAt: -1, id: 1 });
    expect.soft(index).toHaveBeenCalledWith("identity_audit", { at: -1, id: 1 });
  } finally {
    vi.unstubAllEnvs();
  }
});
