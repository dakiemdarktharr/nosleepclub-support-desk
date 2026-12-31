import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { resetSupportTestStore, saveSupportPreview } from "@/lib/support-repository";
import { indexOnce, resetIndexOnceForTest } from "@/lib/index-once";
import type { SupportPreview } from "@/domain/contracts";

const sent = vi.hoisted(() => ({ commands: [] as string[], fail: false }));
vi.mock("mongodb", async (original) => ({
  ...(await original<typeof import("mongodb")>()),
  MongoClient: class {
    db = () => ({ collection: () => ({
      createIndex: async () => {
        sent.commands.push("createIndex");
        if (sent.fail) throw new Error("synthetic outage");
        return "index";
      },
      insertOne: async () => { sent.commands.push("insertOne"); },
    }) });
  },
}));
beforeEach(() => { vi.stubEnv("MONGODB_URI", "mongodb://synthetic.invalid/none"); resetSupportTestStore(); sent.commands = []; sent.fail = false; });
afterEach(() => { vi.unstubAllEnvs(); });

const preview = () => ({ id: crypto.randomUUID(), expiresAt: new Date(Date.now() + 60_000) }) as SupportPreview;

it("asks for the preview indexes before the first write only", async () => {
  for (let count = 0; count < 5; count++) await saveSupportPreview(preview());
  expect(sent.commands.filter((name) => name === "createIndex")).toHaveLength(2);
  expect(sent.commands.filter((name) => name === "insertOne")).toHaveLength(5);
  expect(sent.commands.indexOf("insertOne")).toBe(2);
});

it("writes nothing without its indexes, and tries them again on the next write", async () => {
  sent.fail = true;
  await expect(saveSupportPreview(preview())).rejects.toThrow("synthetic outage");
  expect(sent.commands).not.toContain("insertOne");
  sent.fail = false;
  await saveSupportPreview(preview());
  expect(sent.commands.at(-1)).toBe("insertOne");
});

it("shares one attempt between writes that start together", async () => {
  resetIndexOnceForTest();
  const create = vi.fn(async () => "index");
  await Promise.all([indexOnce("synthetic", create), indexOnce("synthetic", create)]);
  expect(create).toHaveBeenCalledTimes(1);
});
