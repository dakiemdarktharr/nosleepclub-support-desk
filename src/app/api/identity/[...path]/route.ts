import { z } from "zod";
import { applicationInputSchema, evaluateScope, profileSchema, scopeSchema, type IdentityApplication, type JobProfile } from "@/domain/identity";
import { successResponse } from "@/lib/api-response";
import { identityRateLimit, identitySessionCookie, logoutIdentity, requireIdentitySession, startIdentityLogin } from "@/lib/identity-auth";
import { identityStore, identityTransaction } from "@/lib/identity-store";
import { requirePublicDemoMode, supportApi, supportBody } from "@/lib/support-http";
import { clientKey } from "@/lib/client-key";
import { SupportError } from "@/lib/support-repository";
import { decideIdentityApplication, identityAudit, identityHash, listIdentityProfiles, submitIdentityApplication, trackIdentityApplication } from "@/services/identity";
import { mongoDemoAuthority, requestDemoGrant, decideDemoGrant, updateDemoUsage, checkDemoAuthority } from "@/services/demo-authority";

export const dynamic = "force-dynamic";
type Context = { params: Promise<{ path: string[] }> };
export async function GET(request: Request, context: Context) {
  return supportApi(async () => {
    const { path } = await context.params;
    if (path.join("/") === "authority") {
      const { employee } = await requireIdentitySession(request);
      return mongoDemoAuthority.read(employee);
    }
    // Public for the new-employee form; who created a profile is not part of it.
    if (path.join("/") === "profiles") return (await listIdentityProfiles()).map((profile) => ({ ...profile, createdBy: "" }));
    if (path.join("/") === "session") {
      const { employee, assurance } = await requireIdentitySession(request);
      return { id: employee.id, name: employee.fullName, department: employee.department, assurance, canReviewIds: employee.roles.includes("identity-admin") };
    }
    if (path.length === 2 && path[0] === "applications") return trackIdentityApplication(z.string().uuid().parse(path[1]), z.string().regex(/^[a-f0-9]{64}$/).parse(request.headers.get("x-tracking-token")));
    await requireIdentitySession(request, true);
    const { db } = await identityStore();
    if (path.join("/") === "review" || path.join("/") === "audit") {
      const params = new URL(request.url).searchParams;
      const page = z.coerce.number().int().min(1).max(10000).parse(params.get("page") ?? 1);
      const pending = z.enum(["pending", "all"]).parse(params.get("status") ?? "all");
      const isReview = path[0] === "review";
      const query = isReview && pending === "pending" ? { status: { $in: ["PENDING", "ID_CONFLICT"] as const } } : {};
      const rows = await db.collection<IdentityApplication>(isReview ? "identity_applications" : "identity_audit").find(query, { projection: isReview ? { _id: 0, trackingHash: 0, fingerprint: 0 } : { _id: 0 } }).sort(isReview ? { createdAt: -1, id: 1 } : { at: -1, id: 1 }).skip((page - 1) * 50).limit(51).toArray();
      return { items: rows.slice(0, 50), hasMore: rows.length > 50 };
    }
    throw new SupportError("NOT_FOUND", "Không tìm thấy chức năng.", 404);
  });
}
export async function POST(request: Request, context: Context) {
  try {
    requirePublicDemoMode();
    const { path } = await context.params;
    const route = path.join("/");
    const body = await supportBody(request);
    if (["authority/request", "authority/decision", "authority/usage", "authority/check"].includes(route)) {
      const { employee } = await requireIdentitySession(request);
      await identityRateLimit(`authority:${employee.id}`, 20);
      if (route === "authority/request") return successResponse(await requestDemoGrant(body, employee.id));
      if (route === "authority/decision") return successResponse(await decideDemoGrant(body, employee.id));
      if (route === "authority/usage") return successResponse(await updateDemoUsage(body, employee.id));
      return successResponse(await checkDemoAuthority(body, employee));
    }
    if (route === "verify") throw new SupportError("OTP_REMOVED", "OTP đã được bỏ khỏi bản demo. Đăng nhập lại bằng ID.", 410);
    if (route === "login") {
      const result = await startIdentityLogin(body, clientKey(request));
      if ("token" in result && result.token) {
        const response = successResponse({ assurance: result.assurance, canReviewIds: result.canReviewIds });
        response.headers.set("set-cookie", identitySessionCookie(result.token));
        return response;
      }
      return successResponse(result);
    }
    if (route === "logout") {
      await logoutIdentity(request);
      const response = successResponse({ signedOut: true });
      response.headers.set("set-cookie", identitySessionCookie("", true));
      return response;
    }
    if (route === "applications") {
      const input = applicationInputSchema.parse(body);
      // Per caller first, so one visitor cannot use up the shared allowance.
      await identityRateLimit(`applications-client:${identityHash(clientKey(request))}`, 5);
      await identityRateLimit("applications", 30);
      return successResponse(await submitIdentityApplication(input), { status: 201 });
    }
    if (route === "access") {
      const { employee, assurance } = await requireIdentitySession(request);
      const scope = scopeSchema.parse(body);
      const result = await identityTransaction(async (db, session) => {
        const row = await db.collection<JobProfile>("identity_profiles").findOne({ id: employee.profileId, version: employee.profileVersion, active: true }, { session });
        const decision = evaluateScope(row ? profileSchema.parse(row).scopes : [], scope);
        await identityAudit(db, session, employee.id, "SCOPE_CHECK", employee.id, JSON.stringify({ scope, ...decision }));
        return decision;
      });
      return successResponse({ ...result, assurance, executed: false });
    }
    if (path.length === 2 && path[0] === "review") {
      const { employee } = await requireIdentitySession(request, true);
      return successResponse(await decideIdentityApplication(z.string().uuid().parse(path[1]), body, employee.id));
    }
    throw new SupportError("NOT_FOUND", "Không tìm thấy chức năng.", 404);
  } catch (error) { return supportApi(async () => { throw error; }); }
}
