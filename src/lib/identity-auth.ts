import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { type EmployeeAccount, loginSchema } from "@/domain/identity";
import { identityStore, identityTransaction } from "./identity-store";
import { identityAudit, identityHash } from "@/services/identity";
import { SupportError } from "./support-repository";

export const identityCookie = "vng_identity";
type IdentitySession = { hash: string; employeeId: string; assurance: "demo" | "verified"; expiresAt: Date; adminProof?: string };
// Legacy OTP documents are left untouched; no challenge is read or issued.

export async function identityRateLimit(key: string, limit: number) {
  const { db } = await identityStore();
  const minute = Math.floor(Date.now() / 60_000);
  const result = await db.collection<{ key: string; count: number; expiresAt: Date }>("identity_limits").findOneAndUpdate(
    { key: `${key}:${minute}` }, { $inc: { count: 1 }, $setOnInsert: { expiresAt: new Date((minute + 2) * 60_000) } }, { upsert: true, returnDocument: "after" },
  );
  if (!result || result.count > limit) throw new SupportError("RATE_LIMITED", "Quá nhiều lần thử. Chờ một phút rồi thử lại.", 429);
}
/** Admin accounts need a secret kept only in the deployment environment. Unset or
 * short means nobody can act as admin. Rotating it ends existing admin sessions. */
export const adminSecretMinLength = 16;
function adminSecret() {
  const secret = process.env.ADMIN_LOGIN_SECRET?.trim() ?? "";
  return secret.length >= adminSecretMinLength ? secret : null;
}
const adminProof = (secret: string) => createHmac("sha256", secret).update("vng-admin-session-v1").digest("hex");
const sha = (value: string) => createHash("sha256").update(value).digest();
function requireAdminSecret(given: string | undefined) {
  const secret = adminSecret();
  if (!secret) throw new SupportError("ADMIN_LOGIN_DISABLED", "Đăng nhập quản trị chưa được cấu hình trên máy chủ.", 403);
  if (!given) throw new SupportError("ADMIN_SECRET_REQUIRED", "Tài khoản quản trị cần thêm mã bí mật.", 401);
  if (!timingSafeEqual(sha(given.trim()), sha(secret)))
    throw new SupportError("ADMIN_SECRET_INVALID", "Mã bí mật quản trị không đúng.", 401);
  return adminProof(secret);
}
async function issueSession(employee: EmployeeAccount, proof?: string) {
  const token = randomBytes(32).toString("hex");
  await identityTransaction(async (db, session) => {
    const current = await db.collection<EmployeeAccount>("identity_employees").findOne({ id: employee.id, status: "ACTIVE" }, { session });
    if (!current) throw new SupportError("INVALID_EMPLOYEE_ID", "ID không còn hiệu lực.", 401);
    await db.collection<IdentitySession>("identity_sessions").insertOne({ hash: identityHash(token), employeeId: employee.id, assurance: "demo", expiresAt: new Date(Date.now() + 8 * 60 * 60_000), ...(proof ? { adminProof: proof } : {}) }, { session });
    await identityAudit(db, session, employee.id, "SESSION_CREATED", employee.id, "Truy cập demo chỉ bằng ID; chưa xác minh danh tính. Quyền IT phụ thuộc role được operator cấp.");
  });
  return token;
}
export async function startIdentityLogin(value: unknown, client = "anonymous") {
  const input = loginSchema.parse(value);
  // Limits are per caller, so one visitor cannot lock anyone else out of an ID.
  await identityRateLimit(`login-client:${identityHash(client)}`, 30);
  await identityRateLimit(`login:${identityHash(input.employeeId)}:${identityHash(client)}`, 5);
  const { db } = await identityStore();
  const employee = await db.collection<EmployeeAccount>("identity_employees").findOne({ id: input.employeeId, status: "ACTIVE" });
  if (!employee) throw new SupportError("INVALID_EMPLOYEE_ID", "ID không hợp lệ, chưa được cấp hoặc đã bị IT vô hiệu hóa. Kiểm tra trạng thái đơn.", 401);
  const proof = employee.roles.includes("identity-admin") ? requireAdminSecret(input.secret) : undefined;
  return {
    token: await issueSession(employee, proof),
    assurance: "demo" as const,
    canReviewIds: employee.roles.includes("identity-admin"),
  };
}
export function sessionToken(request: Request) {
  const token = request.headers.get("cookie")?.split(";").map((item) => item.trim()).find((item) => item.startsWith(`${identityCookie}=`))?.slice(identityCookie.length + 1);
  return token && /^[a-f0-9]{64}$/.test(token) ? token : null;
}
type SignedIn = Awaited<ReturnType<typeof readIdentitySession>>;
/** One request is decided on one reading of its session, however many layers ask for it. */
const checkedSessions = new WeakMap<Request, Promise<SignedIn>>();
export async function requireIdentitySession(request: Request, admin = false): Promise<SignedIn> {
  let checked = checkedSessions.get(request);
  if (!checked) checkedSessions.set(request, checked = readIdentitySession(request));
  const signedIn = await checked;
  if (admin && !signedIn.employee.roles.includes("identity-admin"))
    throw new SupportError("IT_AUTHORITY_REQUIRED", "Cần đăng nhập bằng ID có vai trò xử lý ID do operator cấp; tên job hoặc header không cấp quyền IT.", 403);
  return signedIn;
}
async function readIdentitySession(request: Request) {
  const token = sessionToken(request);
  if (!token) throw new SupportError("AUTHENTICATION_REQUIRED", "Đăng nhập để tiếp tục.", 401);
  const { db } = await identityStore();
  const session = await db.collection<IdentitySession>("identity_sessions").findOne({ hash: identityHash(token), expiresAt: { $gt: new Date() } });
  const employee = session && await db.collection<EmployeeAccount>("identity_employees").findOne({ id: session.employeeId, status: "ACTIVE" }, { projection: { _id: 0 } });
  if (!session || !employee) throw new SupportError("AUTHENTICATION_REQUIRED", "Phiên hết hạn hoặc ID không còn hiệu lực. Đăng nhập lại.", 401);
  // Sessions opened without the current secret (including older ID-only ones) are not admin sessions.
  const secret = adminSecret();
  if (employee.roles.includes("identity-admin") && (!secret || session.adminProof !== adminProof(secret)))
    throw new SupportError("AUTHENTICATION_REQUIRED", "Tài khoản quản trị cần đăng nhập lại bằng mã bí mật.", 401);
  // No session is advertised as verified in the ID-only demo, including legacy sessions.
  return { employee, assurance: "demo" as const };
}
export async function logoutIdentity(request: Request) {
  const token = sessionToken(request);
  if (token) {
    const { db } = await identityStore();
    await db.collection<IdentitySession>("identity_sessions").deleteOne({ hash: identityHash(token) });
  }
}
export function identitySessionCookie(token: string, clear = false) {
  return `${identityCookie}=${token}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${clear ? 0 : 28800}${process.env.NODE_ENV === "production" ? "; Secure" : ""}`;
}
