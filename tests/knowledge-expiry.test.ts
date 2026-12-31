import { createHash } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { knowledgeSeed, supersededKnowledgeIds, type KnowledgeArticle } from "@/domain/knowledge";
import { rankKnowledge, retrieveKnowledge } from "@/lib/support-knowledge";
import { resetSupportTestStore, supportDatabase } from "@/lib/support-repository";
import { submitSupport } from "@/services/support";
import { supportInputSchema } from "@/domain/input";
import recorded from "./fixtures/knowledge-revisions.json";
import { TEST_NOW } from "./helpers/pinned-clock.mjs";

vi.mock("@/lib/support-repository", async (original) => {
  const actual = await original<typeof import("@/lib/support-repository")>();
  return { ...actual, supportDatabase: vi.fn(actual.supportDatabase) };
});

const article = (id: string) => knowledgeSeed.find((row) => row._id === id)!;
const recovery = knowledgeSeed.find((row) => row.label === "GOOGLE_RECOVERY")!;
const askRecovery = ["How can I recover my Gmail account?", "GOOGLE_RECOVERY"] as const;
const ids = (rows: { _id: string }[]) => rows.map((row) => row._id);

it("runs on a pinned date that every reviewed article covers", () => {
  if (process.env.SUPPORT_TEST_NOW) return; // Another day was asked for on purpose.
  expect(Math.abs(Date.now() - Date.parse(TEST_NOW))).toBeLessThan(10 * 60_000);
  expect(new Date()).toBeInstanceOf(Date);
  for (const row of knowledgeSeed) expect(Date.parse(row.expiresAt), row._id).toBeGreaterThan(Date.parse(TEST_NOW));
});

describe.each(knowledgeSeed.map((row) => [row._id, row] as const))("%s", (_id, row) => {
  const question = `${row.title} ${row.keywords.join(" ")} ${row.answer}`, expiry = Date.parse(row.expiresAt);
  const found = (now: number) => ids(rankKnowledge([row], question, row.label, now));
  it("is used until the last millisecond before expiry, and not at or after it", () => {
    expect(found(expiry - 1)).toEqual([row._id]);
    expect(found(expiry)).toEqual([]);
    expect(found(expiry + 1)).toEqual([]);
  });
  it("is not used before its review date", () => {
    expect(found(Date.parse(row.reviewedAt) - 1)).toEqual([]);
    expect(found(Date.parse(row.reviewedAt))).toEqual([row._id]);
  });
});

describe("retrieval with a given time", () => {
  const expiry = Date.parse(recovery.expiresAt);
  it("applies the boundary to the built-in articles", async () => {
    const at = async (now: number) => ids((await retrieveKnowledge(...askRecovery, now)).articles);
    expect(await at(expiry - 1)).toContain(recovery._id);
    expect(await at(expiry)).toEqual([]);
    expect(await at(expiry + 1)).toEqual([]);
  });

  /** Just enough of a collection to run the real seeding and lookup. It is not a Mongo persistence check. */
  function storedKnowledge(documents: KnowledgeArticle[]) {
    const rows = new Map(documents.map((row) => [row._id, structuredClone(row)]));
    type Upsert = { updateOne: { filter: { _id: string }; update: Record<string, KnowledgeArticle>; upsert: boolean } };
    const collection = {
      createIndex: async () => "index",
      bulkWrite: async (operations: Upsert[]) => {
        for (const { updateOne: { filter, update, upsert } } of operations) {
          // An operator other than $setOnInsert could rewrite a reviewed revision in place.
          expect(Object.keys(update)).toEqual(["$setOnInsert"]);
          if (upsert && !rows.has(filter._id)) rows.set(filter._id, structuredClone(update.$setOnInsert));
        }
      },
      find: (filter: { _id: { $in: string[] }; expiresAt: { $gt: string } }) => ({ limit: () => ({ toArray: async () =>
        [...rows.values()].filter((row) => filter._id.$in.includes(row._id) && row.expiresAt > filter.expiresAt.$gt) }) }),
    };
    return { rows, collection };
  }
  beforeEach(() => { vi.resetModules(); });
  afterEach(() => { vi.mocked(supportDatabase).mockReset(); });
  /** A fresh module, as after an app start, so the stored articles are seeded again. */
  async function startApp(collection: unknown) {
    const repository = await import("@/lib/support-repository");
    vi.mocked(repository.supportDatabase).mockReturnValue({ collection: () => collection } as unknown as ReturnType<typeof supportDatabase>);
    return (await import("@/lib/support-knowledge")).retrieveKnowledge;
  }

  it("applies the boundary to stored articles", async () => {
    const { collection } = storedKnowledge([]), retrieve = await startApp(collection);
    const at = async (now: number) => ids((await retrieve(...askRecovery, now)).articles);
    expect(await at(expiry - 1)).toContain(recovery._id);
    expect(await at(expiry)).toEqual([]);
    expect(await at(expiry + 1)).toEqual([]);
  });

  it("adds a new revision beside the stored one, never over it, and never revives the old one", async () => {
    const oldId = "support-kb-v1-google_recovery";
    expect(supersededKnowledgeIds).toContain(oldId);
    // Even an old revision with a much later expiry must stay out of answers.
    const old = { ...recovery, _id: oldId, version: 1, answer: "Earlier reviewed text", expiresAt: "2099-01-01T00:00:00.000Z" };
    const kept = { ...recovery, answer: "Changed in storage" };
    const { rows, collection } = storedKnowledge([old]), retrieve = await startApp(collection);
    expect(ids((await retrieve(...askRecovery, expiry - 1)).articles)).toContain(recovery._id);
    expect(rows.get(oldId)).toEqual(old);
    expect(rows.get(recovery._id)).toEqual(recovery);
    expect(rows.size).toBe(knowledgeSeed.length + 1);
    expect(ids((await retrieve(...askRecovery, expiry)).articles)).toEqual([]);

    // A stored document under a current ID is left as found, and used only while it equals the reviewed text.
    const edited = storedKnowledge([kept]);
    expect(ids((await (await startApp(edited.collection))(...askRecovery, expiry - 1)).articles)).not.toContain(recovery._id);
    expect(edited.rows.get(recovery._id)).toEqual(kept);
  });
});

describe("a request sent around an expiry", () => {
  const dns = article("support-kb-v1-dns-concept");
  beforeEach(() => { resetSupportTestStore(); vi.useFakeTimers({ toFake: ["Date"] }); });
  afterEach(() => { vi.useRealTimers(); });
  const answerAt = async (now: number) => {
    vi.setSystemTime(now);
    return (await submitSupport(supportInputSchema.parse({
      rawText: "DNS là gì? Hãy giải thích ngắn gọn.", confirmed: true, idempotencyKey: crypto.randomUUID(),
      fields: { department: "engineering", employeeId: "EMP-TEST-001" },
    }))).assistance[0]?.answer;
  };
  it("cites the article before it expires and falls back to an uncited answer from that instant", async () => {
    const expiry = Date.parse(dns.expiresAt);
    expect((await answerAt(expiry - 1))?.knowledgeIds).toEqual([dns._id]);
    for (const now of [expiry, expiry + 1]) {
      const late = await answerAt(now);
      expect(late?.knowledgeIds ?? []).not.toContain(dns._id);
      expect((late?.sources ?? []).map((source) => source.url)).not.toContain(dns.sources[0].url);
      expect(late?.text ?? "").not.toBe(dns.answer);
    }
  });
});

describe("reviewed revisions", () => {
  const digest = (row: KnowledgeArticle) => createHash("sha256").update(JSON.stringify([row._id, row.label, row.title, row.keywords, row.answer,
    row.sources.map((source) => [source.title, source.url, source.scope, source.checkedAt]), row.version, row.reviewedAt, row.expiresAt])).digest("hex");
  it("keep their exact content: any change needs a new ID and a new line in the record", () => {
    expect(Object.fromEntries(knowledgeSeed.map((row) => [row._id, digest(row)]))).toEqual(
      Object.fromEntries(Object.entries(recorded as Record<string, string>).filter(([id]) => !supersededKnowledgeIds.includes(id))));
  });
  it("are either current or superseded, never both", () => {
    expect(new Set(supersededKnowledgeIds).size).toBe(supersededKnowledgeIds.length);
    for (const row of knowledgeSeed) expect(supersededKnowledgeIds).not.toContain(row._id);
  });
});
