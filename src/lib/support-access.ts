import type { SupportRequest } from "@/domain/contracts";
import { withDataScope, type DataScope } from "./data-scope";
import { withDemoSandbox } from "./demo-sandbox";
import { requireIdentitySession, sessionToken } from "./identity-auth";
import { intakeSession } from "./intake-session";
import { clientKey } from "./client-key";
import { accountHeader, judgeHeader } from "./browser-api";
import { getSupportRequest, SupportError } from "./support-repository";
import { seedDemoRequests } from "@/services/demo-seed";

/* The single place that decides between stored data and a visitor's sample sandbox.
 * The decision uses only the server-side identity session. */

export type Viewer =
  | { tier: "anonymous" }
  | { tier: "employee" | "reviewer"; employeeId: string };

/** Stored data needs a session; "reviewer" additionally needs the operator-assigned
 * role on a session that was opened with the admin secret (checked in identity-auth). */
async function sessionViewer(request: Request, readSession = requireIdentitySession): Promise<Viewer> {
  if (!sessionToken(request)) return { tier: "anonymous" };
  const { employee } = await readSession(request);
  return { tier: employee.roles.includes("identity-admin") ? "reviewer" : "employee", employeeId: employee.id };
}
/** For pages that also serve visitors: an expired session is simply anonymous. */
async function optionalViewer(request: Request): Promise<Viewer> {
  try {
    return await sessionViewer(request);
  } catch (error) {
    if (error instanceof SupportError && error.status === 401) return { tier: "anonymous" };
    throw error;
  }
}
const liveScope = (request: Request, tier: "employee" | "reviewer"): DataScope =>
  ({ demo: null, caller: { tier, client: clientKey(request) } });

/** Queue, audit, decisions, drafting, incidents and test runs. `requestId` lets a
 * visitor act on a sample ticket whose full id they were given, as `asTicket` does. */
export async function asReviewer<T>(
  request: Request,
  work: (actor: string) => Promise<T>,
  options: { seed?: boolean; requestId?: string } = {},
): Promise<T> {
  const viewer = await optionalViewer(request);
  if (viewer.tier === "reviewer")
    return withDataScope(liveScope(request, "reviewer"), () => work(`reviewer:${viewer.employeeId}`));
  return withDemoSandbox(request, { requestId: options.requestId, seed: options.seed ? seedDemoRequests : undefined },
    () => work("public-demo-reviewer"));
}

/** The browser drops the session cookie after 8 hours, and signing out in another tab removes it too.
 * A page that still shows an ID must hear about it: its request is a real one, not a sample. */
function requireSessionShownOnPage(request: Request) {
  if (request.headers.get(accountHeader) && !sessionToken(request))
    throw new SupportError("AUTHENTICATION_REQUIRED", "Phiên hết hạn hoặc ID không còn hiệu lực. Đăng nhập lại.", 401);
}

/** New previews and submissions. Guest entry and visitors without a session only
 * ever write sample data; so does an ordinary employee replaying a test run. */
export async function asIntake<T>(
  request: Request, body: unknown, work: () => Promise<T>, submissionReceipt?: (winner: SupportRequest) => T,
): Promise<T> {
  const value = (body && typeof body === "object" ? body : {}) as { requesterMode?: unknown; verifyRunId?: unknown };
  const guest = value.requesterMode === "guest";
  if (!guest) requireSessionShownOnPage(request);
  const viewer: Viewer = guest ? { tier: "anonymous" } : await sessionViewer(request, intakeSession);
  // This marker can only narrow an employee's scope. It never grants reviewer access or fixture privileges.
  const verifying = value.verifyRunId || request.headers.get(judgeHeader) === "1";
  if (viewer.tier === "reviewer" || (viewer.tier === "employee" && !verifying))
    return withDataScope(liveScope(request, viewer.tier), work);
  return withDemoSandbox(request, { submissionReceipt }, work);
}

function owns(row: SupportRequest, employeeId: string) {
  return row.input.requesterMode !== "guest" && !row.input.verifyRunId &&
    row.input.fields.employeeId === employeeId;
}
/** One ticket by id. A stored ticket is visible to a reviewer or its own signed-in
 * sender; everyone else gets the same 404 as for an unknown id. */
export async function asTicket<T>(
  request: Request,
  id: string,
  work: (viewer: { reviewer: boolean }) => Promise<T>,
): Promise<T> {
  let viewer: Viewer = { tier: "anonymous" };
  let unverified: SupportError | null = null;
  try {
    viewer = await optionalViewer(request);
  } catch (error) {
    // A leftover cookie must not break sample or guest tracking while sign-in is down.
    if (!(error instanceof SupportError && error.code === "IDENTITY_STORAGE_UNAVAILABLE")) throw error;
    unverified = error;
  }
  if (viewer.tier !== "anonymous") {
    const scope = liveScope(request, viewer.tier);
    const found = await withDataScope(scope, async () => {
      const row = await getSupportRequest(id);
      return Boolean(row && (viewer.tier === "reviewer" || owns(row, viewer.employeeId)));
    });
    if (found) return withDataScope(scope, () => work({ reviewer: viewer.tier === "reviewer" }));
  }
  return withDemoSandbox(request, { requestId: id }, async () => {
    // Not a sample ticket: report the outage, so a signed-in sender is not told it is gone.
    if (unverified && !(await getSupportRequest(id))) throw unverified;
    return work({ reviewer: false });
  });
}

/** Requesters see what was decided, not which staff account decided it. */
export function forViewer<T extends SupportRequest>(row: T, reviewer: boolean): T {
  if (reviewer) return row;
  const mask = <E extends { actor: string }>(event: E): E =>
    event.actor.startsWith("reviewer:") ? { ...event, actor: "support-reviewer" } : event;
  const incident = (row as T & { incident?: { updates: { actor: string }[] } }).incident;
  return {
    ...row,
    events: row.events.map(mask),
    ...(incident ? { incident: { ...incident, updates: incident.updates.map(mask) } } : {}),
  };
}
