import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { randomUUID } from "node:crypto";
import { NextRequest } from "next/server";
import nextConfig from "../next.config";
import { middleware } from "@/middleware";
import { POST as submit, GET as list } from "@/app/api/support/requests/route";
import { GET as detail } from "@/app/api/support/requests/[id]/route";
import { POST as clarify } from "@/app/api/support/requests/[id]/clarification/route";
import { POST as feedback } from "@/app/api/support/requests/[id]/feedback/route";
import { POST as converse } from "@/app/api/support/requests/[id]/conversation/route";
import { POST as review } from "@/app/api/review/[id]/route";
import { POST as summary } from "@/app/api/review/[id]/summary/route";
import { POST as drafts } from "@/app/api/review/[id]/drafts/route";
import { POST as information } from "@/app/api/review/[id]/information/route";
import { GET as group, POST as groupReply } from "@/app/api/review/groups/[id]/route";
import { GET as incidents, POST as publish } from "@/app/api/review/incidents/route";
import { GET as events } from "@/app/api/support/events/route";
import { GET as metrics } from "@/app/api/support/metrics/route";
import { GET as runs, POST as createRun } from "@/app/api/support/verify-runs/route";
import { GET as run } from "@/app/api/support/verify-runs/[id]/route";
import { POST as runCase } from "@/app/api/support/verify-runs/[id]/cases/route";
import { verifyDispatcher } from "@/lib/verify-dispatch";
import { verifyPersistence } from "@/lib/support-verify";
import type { SupportRequest } from "@/domain/contracts";
import { accountHeader } from "@/lib/browser-api";
import { POST as preview } from "@/app/api/support/preview/route";
import { startIdentityLogin, requireIdentitySession, identityCookie } from "@/lib/identity-auth";
import { getSupportRequest, listSupportRequests, resetSupportTestStore, reserveModelAttempt } from "@/lib/support-repository";
import { resetDemoSandboxesForTest } from "@/lib/demo-sandbox";
import { reserveDailyModelCall, resetModelBudgetForTest } from "@/lib/model-budget";
import { demoCookie, demoCookiePattern, newDemoToken } from "@/lib/demo-cookie";

// Unlike the workflow suites, this one keeps the real access layer.
const fake = vi.hoisted(() => ({ rows: {} as Record<string, Record<string, unknown>[]>, down: false, reads: [] as string[] }));
vi.mock("@/lib/identity-store", () => {
  const match = (row: Record<string, unknown>, query: Record<string, unknown>) =>
    Object.entries(query).every(([key, value]) =>
      value && typeof value === "object" && "$gt" in value
        ? (row[key] as number) > ((value as { $gt: number }).$gt)
        : row[key] === value);
  const db = { collection: (name: string) => {
    const rows = fake.rows[name] ??= [];
    return {
      findOne: async (query: Record<string, unknown>) => { fake.reads.push(name); return structuredClone(rows.find((row) => match(row, query)) ?? null); },
      insertOne: async (row: Record<string, unknown>) => { rows.push(structuredClone(row)); return { acknowledged: true }; },
      findOneAndUpdate: async (query: Record<string, unknown>, update: Record<string, Record<string, unknown>>) => {
        let row = rows.find((item) => match(item, query));
        if (!row) { row = { ...query, ...update.$setOnInsert }; rows.push(row); }
        for (const [key, value] of Object.entries(update.$inc ?? {})) row[key] = Number(row[key] ?? 0) + Number(value);
        return structuredClone(row);
      },
    };
  } };
  const store = async () => {
    if (!fake.down) return { db };
    const { SupportError } = await import("@/lib/support-repository");
    throw new SupportError("IDENTITY_STORAGE_UNAVAILABLE", "unavailable", 503);
  };
  return { identityStore: store, identityTransaction: async (work: (db: unknown, session: unknown) => Promise<unknown>) => work(db, {}) };
});

const secret = "test-only-admin-secret-0123456789";
const account = (id: string, roles: string[] = []) =>
  ({ id, fullName: "Nhân Viên Giả Lập", department: "engineering", status: "ACTIVE", roles });

beforeEach(() => {
  vi.stubEnv("MONGODB_URI", "");
  vi.stubEnv("AI_PROVIDER", "mock");
  vi.stubEnv("OPENAI_API_KEY", "");
  vi.stubEnv("ADMIN_LOGIN_SECRET", secret);
  fake.rows = { identity_employees: [account("itadmin", ["identity-admin"]), account("alphanv"), account("betanv")] };
  resetSupportTestStore();
  resetDemoSandboxesForTest();
  resetModelBudgetForTest();
  fake.down = false;
});
afterEach(() => vi.unstubAllEnvs());

type Jar = { demo: string; identity?: string; ip: string };
let visitors = 0;
const visitor = (): Jar => ({ demo: newDemoToken(), ip: `198.51.100.${++visitors % 250}` });
async function signedIn(employeeId: string) {
  const jar = visitor();
  const login = await startIdentityLogin({ employeeId, ...(employeeId === "itadmin" ? { secret } : {}) }, jar.ip);
  return { ...jar, identity: login.token };
}
function http(jar: Jar, path: string, body?: unknown, headers: Record<string, string> = {}) {
  const cookie = [`${demoCookie}=${jar.demo}`, jar.identity && `${identityCookie}=${jar.identity}`].filter(Boolean).join("; ");
  return new Request(`http://localhost${path}`, {
    method: body === undefined ? "GET" : "POST",
    headers: { cookie, "x-forwarded-for": jar.ip, "content-type": "application/json", ...headers },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
}
const at = (id: string) => ({ params: Promise.resolve({ id }) });
async function data<T = never>(response: Response) {
  const body = await response.json();
  expect(body.success, JSON.stringify(body.error)).toBe(true);
  return body.data as T;
}
type Row = { id: string; version: number; status: string; groupId?: string; input: { fields: Record<string, string> }; events: { actor: string }[] };
const ticket = (employeeId: string, rawText = "Cho mình quyền admin database production trong 2 ngày") => ({
  rawText, confirmed: true, idempotencyKey: randomUUID(), fields: { employeeId, department: "engineering" },
});
/** A stored ticket, submitted by its signed-in owner. */
async function liveTicket(rawText?: string) {
  const owner = await signedIn("alphanv");
  const row = await data<Row>(await submit(http(owner, "/api/support/requests", ticket("alphanv", rawText))));
  const stored = await getSupportRequest(row.id);
  expect(stored).not.toBeNull();
  return { owner, id: row.id, stored: stored! };
}
const listed = async (jar: Jar) => data<Row[]>(await list(http(jar, "/api/support/requests")));

describe("visitors without a reviewer sign-in cannot reach stored data", () => {
  it("answers 404 on every per-ticket route and leaves the ticket unchanged", async () => {
    const { id, stored } = await liveTicket();
    const strangers: Jar[] = [
      visitor(),
      // A forged session cookie is anonymous, not an error that reveals anything.
      { ...visitor(), identity: "f".repeat(64) },
      // Another signed-in employee is not the sender.
      await signedIn("betanv"),
    ];
    for (const jar of strangers) {
      const calls = [
        detail(http(jar, `/api/support/requests/${id}`), at(id)),
        review(http(jar, `/api/review/${id}`, { action: "APPROVE", version: stored.version }), at(id)),
        summary(http(jar, `/api/review/${id}/summary`, { version: stored.version }), at(id)),
        drafts(http(jar, `/api/review/${id}/drafts`, { version: stored.version }), at(id)),
        information(http(jar, `/api/review/${id}/information`, { version: stored.version }), at(id)),
        feedback(http(jar, `/api/support/requests/${id}/feedback`, { version: stored.version, choice: "CONFUSED" }), at(id)),
        clarify(http(jar, `/api/support/requests/${id}/clarification`, { version: stored.version, fields: { employeeId: "betanv" } }), at(id)),
        converse(http(jar, `/api/support/requests/${id}/conversation`, { version: stored.version, message: "Còn lỗi", turnId: randomUUID() }), at(id)),
        events(http(jar, `/api/support/events?requestId=${id}`)),
      ];
      for (const response of await Promise.all(calls)) {
        const text = await response.text();
        expect(response.status, text).toBeGreaterThanOrEqual(400);
        expect(text).not.toContain("alphanv");
      }
      expect((await detail(http(jar, `/api/support/requests/${id}`), at(id))).status).toBe(404);
    }
    expect(await getSupportRequest(id)).toEqual(stored);
  });

  it("keeps stored tickets out of lists, audit log, metrics, groups and incidents", async () => {
    const { id, stored } = await liveTicket("VPN không kết nối được");
    const jar = visitor();
    const rows = await listed(jar);
    expect(rows).toHaveLength(6);
    expect(rows.map((row) => row.id)).not.toContain(id);
    for (const view of ["?view=summary", "?view=page", "?view=grouped", "?view=employee-suggestions&q=al"]) {
      expect(await (await list(http(jar, `/api/support/requests${view}`))).text()).not.toMatch(new RegExp(`${id}|alphanv`));
    }
    for (const view of ["", "?view=page"]) {
      expect(await (await events(http(jar, `/api/support/events${view}`))).text()).not.toMatch(new RegExp(`${id}|alphanv`));
    }
    const sample = await data<{ total: number }>(await metrics(http(jar, "/api/support/metrics")));
    expect(sample.total).toBe(6);
    expect(await (await incidents(http(jar, "/api/review/incidents"))).text()).not.toContain(id);
    // Two stored tickets form a real group; its id is useless to a visitor.
    const second = await liveTicket("Mình không kết nối được VPN");
    const reviewer = await signedIn("itadmin");
    const queue = await data<{ items: { group?: { id: string; count: number } }[] }>(
      await list(http(reviewer, "/api/support/requests?view=grouped")));
    const real = queue.items.find((item) => item.group?.count === 2)!.group!;
    expect((await group(http(jar, `/api/review/groups/${real.id}`), at(real.id))).status).toBe(404);
    expect((await groupReply(http(jar, `/api/review/groups/${real.id}`, {
      sendId: randomUUID(), message: "Nội dung thử", members: [{ id, version: stored.version }, { id: second.id, version: second.stored.version }],
    }), at(real.id))).status).toBeGreaterThanOrEqual(400);
    await publish(http(jar, "/api/review/incidents", { id: randomUUID(), version: 1, state: "RESOLVED", updateId: randomUUID() }));
    expect(await getSupportRequest(id)).toEqual(stored);
    expect(await listSupportRequests()).toHaveLength(2);
    expect(await getSupportRequest(second.id)).toEqual(second.stored);
  });

  it("never writes stored data, whatever the client claims", async () => {
    const reviewer = await signedIn("itadmin");
    const claims: [Jar, Record<string, unknown>, Record<string, string>][] = [
      [visitor(), {}, {}],
      [visitor(), {}, { "x-employee-id": "itadmin", "x-reviewer": "true", authorization: "Bearer demo" }],
      [visitor(), { requesterMode: "guest", fields: {} }, {}],
      // Guest entry stays sample data even for a signed-in reviewer.
      [reviewer, { requesterMode: "guest", fields: {} }, {}],
    ];
    for (const [jar, extra, headers] of claims) {
      const response = await submit(http(jar, "/api/support/requests", { ...ticket("alphanv"), ...extra }, headers));
      expect(response.status, await response.clone().text()).toBe(201);
    }
    for (const extra of [{ demo: false }, { scope: "live" }]) {
      expect((await submit(http(visitor(), "/api/support/requests", { ...ticket("alphanv"), ...extra }))).status).toBeGreaterThanOrEqual(400);
    }
    expect(await listSupportRequests()).toHaveLength(0);
  });

  it("keeps test runs inside the visitor's sandbox", async () => {
    await liveTicket();
    const jar = visitor();
    const created = await data<{ id: string; cases: { caseId: string }[] }>(
      await createRun(http(jar, "/api/support/verify-runs", { pack: "de-a-v3" })));
    await data(await runCase(http(jar, `/api/support/verify-runs/${created.id}/cases`, { caseId: created.cases[0].caseId }), at(created.id)));
    expect((await run(http(visitor(), `/api/support/verify-runs/${created.id}`), at(created.id))).status).toBe(404);
    const reviewer = await signedIn("itadmin");
    expect(await data<unknown[]>(await runs(http(reviewer, "/api/support/verify-runs")))).toHaveLength(0);
    expect(await listSupportRequests()).toHaveLength(1);
  });
});

describe("sample sandboxes", () => {
  it.each(["alphanv", "itadmin"])("uses the reviewer's data scope for ad hoc Verify input by %s", async (employee) => {
    const jar = await signedIn(employee);
    const request = http(jar, "/api/support/requests", ticket(employee, "VPN không kết nối"), { "x-support-judge": "1" });
    const row = await data<SupportRequest>(await submit(request));
    expect.soft(Boolean(await getSupportRequest(row.id))).toBe(employee === "itadmin");
    expect((await verifyPersistence(row, verifyDispatcher(request))).pass).toBe(true);
  });

  it("joins parallel guest tickets for the same outage to one incident", async () => {
    const jar = visitor(), path = "/api/support/requests";
    const send = async () => data<Row & { incidentId: string }>(await submit(http(jar, path, {
      ...ticket("x", "Sự cố sập mạng"), requesterMode: "guest", fields: { incidentSite: "DEMO-HQ" },
    })));
    const rows = await Promise.all([send(), send()]);
    expect(rows[0].incidentId).toBeTruthy();
    expect(rows[1].incidentId).toBe(rows[0].incidentId);
    for (const row of rows) {
      const saved = await data<Row & { incidentId: string }>(await detail(http(jar, path), at(row.id)));
      expect(saved.incidentId).toBe(row.incidentId);
      expect(saved.events).toEqual(expect.arrayContaining([
        expect.objectContaining({ action: "INCIDENT_LINKED", explanation: expect.stringContaining(row.incidentId) }),
      ]));
    }
    expect(await data(await incidents(http(jar, "/api/review/incidents"))))
      .toEqual([expect.objectContaining({ id: rows[0].incidentId, count: 2 })]);
  });

  it("rejects parallel guest group replies reusing a send ID for different messages", async () => {
    const jar = visitor(), sendId = randomUUID();
    const queue = await data<{ items: { group?: { id: string } }[] }>(
      await list(http(jar, "/api/support/requests?view=grouped")));
    const { id } = queue.items.find((item) => item.group)!.group!;
    const path = `/api/review/groups/${id}`;
    const { membership } = await data<{ membership: string }>(await group(http(jar, path), at(id)));
    const send = (text: string) => groupReply(http(jar, path, { sendId, membership, text }), at(id));
    const replies = await Promise.all([send("Message A"), send("Message B")]);
    expect(replies.map((reply) => reply.status).sort()).toEqual([200, 409]);
  });

  it("returns the stored receipt for both parallel guest submissions", async () => {
    const jar = visitor(), path = "/api/support/requests";
    const body = { ...ticket("x"), requesterMode: "guest", fields: {} };
    const send = async () => data<Row>(await submit(http(jar, path, body)));
    const replies = await Promise.all([send(), send()]);
    const stored = await data<Row>(await detail(http(jar, path), at(body.idempotencyKey)));
    expect(replies).toEqual([stored, stored]);
  });

  it("rejects parallel guest submissions with different content under one key", async () => {
    const jar = visitor(), path = "/api/support/requests";
    const body = { ...ticket("x"), requesterMode: "guest", fields: {} };
    const replies = await Promise.all([submit(http(jar, path, body)),
      submit(http(jar, path, { ...body, rawText: "Laptop chạy chậm" }))]);
    expect(replies.map((reply) => reply.status).sort()).toEqual([201, 409]);
    const stored = await data<Row>(await detail(http(jar, path), at(body.idempotencyKey)));
    expect(await data<Row>(replies.find((reply) => reply.status === 201)!)).toEqual(stored);
  });

  it("are private per visitor, and a full ticket id works as a link", async () => {
    const first = visitor(), second = visitor();
    const mine = await data<Row>(await submit(http(first, "/api/support/requests",
      { ...ticket("x"), requesterMode: "guest", fields: {} })));
    const firstIds = (await listed(first)).map((row) => row.id);
    const secondIds = (await listed(second)).map((row) => row.id);
    expect(firstIds).toContain(mine.id);
    expect(secondIds).toHaveLength(6);
    expect(secondIds.filter((id) => firstIds.includes(id))).toEqual([]);
    expect((await detail(http(second, `/api/support/requests/${mine.id}`), at(mine.id))).status).toBe(200);
  });

  it("let a visitor try the reviewer actions", async () => {
    const jar = visitor();
    const waiting = (await listed(jar)).find((row) => row.status === "ESCALATED")!;
    const approved = await data<Row>(await review(http(jar, `/api/review/${waiting.id}`,
      { action: "APPROVE", version: waiting.version }), at(waiting.id)));
    expect(approved.status).toBe("APPROVED_BY_HUMAN");
    expect((await listed(jar)).find((row) => row.id === waiting.id)!.status).toBe("APPROVED_BY_HUMAN");
  });

  it("apply a linked action to the sandbox that holds the ticket", async () => {
    const first = visitor(), second = visitor();
    const waiting = (await listed(first)).find((row) => row.status === "ESCALATED")!;
    await data(await review(http(second, `/api/review/${waiting.id}`,
      { action: "APPROVE", version: waiting.version }), at(waiting.id)));
    expect((await listed(first)).find((row) => row.id === waiting.id)!.status).toBe("APPROVED_BY_HUMAN");
  });
});

describe("signed-in access to stored tickets", () => {
  it("gives the reviewer the queue and the sender only their own ticket", async () => {
    const { owner, id } = await liveTicket();
    const reviewer = await signedIn("itadmin");
    expect((await listed(reviewer)).map((row) => row.id)).toEqual([id]);
    expect((await detail(http(owner, `/api/support/requests/${id}`), at(id))).status).toBe(200);
    const approved = await data<Row>(await review(http(reviewer, `/api/review/${id}`,
      { action: "APPROVE", version: 1 }), at(id)));
    expect(approved.events.at(-1)!.actor).toBe("reviewer:itadmin");
    const asSender = await data<Row>(await detail(http(owner, `/api/support/requests/${id}`), at(id)));
    expect(asSender.events.at(-1)!.actor).toBe("support-reviewer");
  });

  it("serves only sample tickets when a session cannot be checked", async () => {
    const { owner, id } = await liveTicket();
    const jar = { ...visitor(), identity: "a".repeat(64) };
    const sample = (await listed({ ...jar, identity: undefined }))[0];
    fake.down = true;
    expect((await detail(http(jar, `/api/support/requests/${sample.id}`), at(sample.id))).status).toBe(200);
    for (const who of [jar, owner]) {
      expect((await detail(http(who, `/api/support/requests/${id}`), at(id))).status).toBe(503);
    }
  });

  it("reads the session of one request once, and of the next request again", async () => {
    const owner = await signedIn("alphanv");
    fake.reads = [];
    await data(await submit(http(owner, "/api/support/requests", ticket("alphanv"))));
    expect(fake.reads).toEqual(["identity_sessions", "identity_employees"]);
    fake.rows.identity_sessions = [];
    expect((await submit(http(owner, "/api/support/requests", ticket("alphanv")))).status).toBe(401);
  });

  it("refuses, instead of filing as a sample, a request from a page whose session has ended", async () => {
    const jar = visitor(); // The browser already dropped the expired cookie.
    const shown = { [accountHeader]: "alphanv" };
    for (const [send, path] of [[preview, "/api/support/preview"], [submit, "/api/support/requests"]] as const) {
      const response = await send(http(jar, path, ticket("alphanv"), shown));
      expect(response.status).toBe(401);
      expect((await response.json()).error.code).toBe("AUTHENTICATION_REQUIRED");
    }
    expect(await listSupportRequests()).toEqual([]);
    const samples = (await listed(jar)).filter((row) => row.input.fields.employeeId === "alphanv");
    expect(samples).toEqual([]);

    const again = await signedIn("alphanv");
    const row = await data<Row>(await submit(http(again, "/api/support/requests", ticket("alphanv"), shown)));
    expect(await getSupportRequest(row.id)).not.toBeNull();
  });

  it("does not let an employee queue reviewer actions or see the queue", async () => {
    const { owner, id, stored } = await liveTicket();
    expect((await listed(owner)).map((row) => row.id)).not.toContain(id);
    expect((await review(http(owner, `/api/review/${id}`, { action: "APPROVE", version: 1 }), at(id))).status).toBe(404);
    expect(await getSupportRequest(id)).toEqual(stored);
  });

  it("does not let a clarification move a ticket to another employee", async () => {
    const { owner, id, stored } = await liveTicket("Mình cần quyền truy cập repository");
    await clarify(http(owner, `/api/support/requests/${id}/clarification`,
      { version: stored.version, fields: { employeeId: "betanv", department: "finance", system: "github" } }), at(id));
    const after = (await getSupportRequest(id))!;
    expect(after.input.fields).toMatchObject({ employeeId: "alphanv", department: "engineering" });
  });
});

describe("admin sign-in secret", () => {
  it.each([["unset", ""], ["too short", "short-secret"]])("is refused for admins when the secret is %s", async (_, value) => {
    vi.stubEnv("ADMIN_LOGIN_SECRET", value);
    for (const given of [undefined, value || "anything"]) {
      await expect(startIdentityLogin({ employeeId: "itadmin", ...(given ? { secret: given } : {}) }, randomUUID()))
        .rejects.toMatchObject({ status: 403, code: "ADMIN_LOGIN_DISABLED" });
    }
    expect(fake.rows.identity_sessions ?? []).toHaveLength(0);
  });

  it("rejects a missing or wrong secret and leaves ordinary sign-in alone", async () => {
    await expect(startIdentityLogin({ employeeId: "itadmin" }, "a")).rejects.toMatchObject({ code: "ADMIN_SECRET_REQUIRED" });
    await expect(startIdentityLogin({ employeeId: "itadmin", secret: `${secret}x` }, "a")).rejects.toMatchObject({ code: "ADMIN_SECRET_INVALID" });
    expect(fake.rows.identity_sessions ?? []).toHaveLength(0);
    await expect(startIdentityLogin({ employeeId: "alphanv" }, "a")).resolves.toMatchObject({ canReviewIds: false });
  });

  it("ends older and rotated admin sessions", async () => {
    const reviewer = await signedIn("itadmin");
    await expect(requireIdentitySession(http(reviewer, "/"), true)).resolves.toBeTruthy();
    vi.stubEnv("ADMIN_LOGIN_SECRET", `${secret}-rotated`);
    await expect(requireIdentitySession(http(reviewer, "/"), true)).rejects.toMatchObject({ status: 401 });
    vi.stubEnv("ADMIN_LOGIN_SECRET", secret);
    delete fake.rows.identity_sessions[0].adminProof;
    await expect(requireIdentitySession(http(reviewer, "/"), true)).rejects.toMatchObject({ status: 401 });
    const { id } = await liveTicket();
    expect((await listed(reviewer)).map((row) => row.id)).not.toContain(id);
  });

  it("limits guesses per caller without locking others out", async () => {
    const guess = (client: string) => startIdentityLogin({ employeeId: "itadmin", secret: "wrong-secret-value-000" }, client);
    for (let i = 0; i < 5; i++) await expect(guess("attacker")).rejects.toMatchObject({ code: "ADMIN_SECRET_INVALID" });
    await expect(guess("attacker")).rejects.toMatchObject({ status: 429 });
    await expect(startIdentityLogin({ employeeId: "itadmin", secret }, "owner")).resolves.toMatchObject({ canReviewIds: true });
  });
});

describe("daily model budget", () => {
  const none = () => null;
  const call = (tier: "demo" | "employee" | "reviewer", client: string) => reserveDailyModelCall(none, { tier, client });

  it("caps one visitor and all visitors together", async () => {
    vi.stubEnv("AI_CLIENT_DAILY_LIMIT", "2");
    vi.stubEnv("AI_DEMO_DAILY_LIMIT", "3");
    expect([await call("demo", "a"), await call("demo", "a"), await call("demo", "a")]).toEqual([true, true, false]);
    expect([await call("demo", "b"), await call("demo", "c")]).toEqual([true, false]);
    // Signed-in work has its own allowance.
    expect(await call("reviewer", "a")).toBe(true);
  });

  it.each(["0", "-1", "abc", "1.5"])("spends nothing when the cap is %s", async (value) => {
    vi.stubEnv("AI_DEMO_DAILY_LIMIT", value);
    expect(await call("demo", "a")).toBe(false);
  });

  it("spends nothing when the counter cannot be stored", async () => {
    expect(await reserveDailyModelCall(() => { throw new Error("DB_UNAVAILABLE"); }, { tier: "demo", client: "a" })).toBe(false);
  });

  it("applies to the provider reservation used by the app", async () => {
    vi.stubEnv("AI_BUDGET_TEST", "true");
    vi.stubEnv("AI_REVIEWER_DAILY_LIMIT", "1");
    expect(await reserveModelAttempt()).toBe(true);
    expect(await reserveModelAttempt()).toBe(false);
  });
});

describe("browser protections", () => {
  it("gives each visitor an HTTP-only sample id", () => {
    const response = middleware(new NextRequest("https://example.test/"));
    const cookie = response.cookies.get(demoCookie)!;
    expect(cookie.value).toMatch(demoCookiePattern);
    expect(cookie).toMatchObject({ httpOnly: true, sameSite: "lax", secure: true });
    // The 24 hours count from the last visit, so a known visitor gets the same id with a full lifetime.
    expect(middleware(new NextRequest("https://example.test/", { headers: { cookie: `${demoCookie}=${cookie.value}` } }))
      .cookies.get(demoCookie)).toMatchObject({ value: cookie.value, maxAge: 86400, httpOnly: true });
  });

  it("sends a content security policy and standard headers on every path", async () => {
    const rules = await nextConfig.headers!();
    const headers = Object.fromEntries(rules.find((rule) => rule.source === "/(.*)" || rule.source === "/:path*")!
      .headers.map((header) => [header.key.toLowerCase(), header.value]));
    expect(headers["content-security-policy"]).toContain("default-src 'self'");
    expect(headers["content-security-policy"]).toContain("frame-ancestors 'none'");
    expect(headers["content-security-policy"]).toContain("object-src 'none'");
    expect(headers["strict-transport-security"]).toContain("max-age=");
    expect(headers["x-content-type-options"]).toBe("nosniff");
    expect(headers["x-frame-options"]).toBe("DENY");
  });
});
