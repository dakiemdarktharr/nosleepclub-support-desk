"use client";
import { useT } from "@/lib/i18n";
import Link from "next/link";
import { GuestEntryLink } from "./guest-entry-link";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { applicationInputSchema, environments, operations, resources, scopeKey, scopeRisk, scopeSchema, type JobProfile, type Scope } from "@/domain/identity";
import { Alert, Button } from "./ui";
import { RailPage } from "./rail-page";
import { browserApi, BrowserApiError } from "@/lib/browser-api";

export function identityApi<T>(path: string, body?: unknown, headers?: Record<string, string>): Promise<T> {
  return browserApi<T>(`/api/identity/${path}`, body, headers);
}
export const identityStatus = { PENDING: "Chờ quản trị viên duyệt", ID_CONFLICT: "Quản trị viên đang xử lý trùng ID", APPROVED: "Đã cấp ID", REJECTED: "Quản trị viên đã từ chối" };
export function ScopeList({ scopes }: { scopes: Scope[] }) {
  const t = useT();
  return <ul className="scope-list">{scopes.map((scope) => <li key={scopeKey(scope)}><strong>{t(operations[scope.operation])} · {t(resources[scope.resource])}</strong><span>{t(environments[scope.environment])} · <code>{t(scope.target)}</code></span>{scopeRisk(scope) && <small className="risk-label">{t("Cần thẩm quyền riêng — duyệt job chưa cho phép thực thi")}</small>}</li>)}</ul>;
}
export function LoginPanel() {
  const t = useT();
  const router = useRouter();
  const [id, setId] = useState("");
  const [secret, setSecret] = useState("");
  const [needsSecret, setNeedsSecret] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  return <RailPage>
    <h1 id="login-title">{t("Đăng nhập")}</h1>
    <div className="login-choices">
    <section className="panel guest-way">
      <h2>{t("Không cần tài khoản")}</h2>
      <GuestEntryLink className="button primary large">{t("Đăng nhập không cần tài khoản")}</GuestEntryLink>
    </section>
    <section className="panel" aria-labelledby="login-title">
    <form className="identity-form" onSubmit={async (event) => {
      event.preventDefault(); setError(""); setBusy(true);
      try {
        const result = await identityApi<{ canReviewIds: boolean }>("login", { employeeId: id, ...(needsSecret && secret ? { secret } : {}) });
        router.push(result.canReviewIds ? "/identity/review" : "/send-help"); router.refresh();
      } catch (cause) {
        const code = cause instanceof BrowserApiError ? cause.code : undefined;
        if (code === "ADMIN_SECRET_REQUIRED" || code === "ADMIN_SECRET_INVALID") setNeedsSecret(true);
        setError(cause instanceof Error ? cause.message : "Chưa đăng nhập được. Thử lại.");
      }
      finally { setBusy(false); }
    }}>
      <label htmlFor="login-id">{t("ID nhân viên")}</label><input id="login-id" name="username" autoComplete="username" autoCapitalize="none" spellCheck={false} required maxLength={32} value={id} disabled={busy} onChange={(event) => { setId(event.target.value); setNeedsSecret(false); setSecret(""); }} />
      {needsSecret && <><label htmlFor="login-secret">{t("Mã bí mật quản trị")}</label><input id="login-secret" type="password" autoComplete="current-password" required maxLength={200} value={secret} disabled={busy} autoFocus onChange={(event) => setSecret(event.target.value)} /></>}
      {error && <Alert tone="error">{t(error)}</Alert>}
      <Button variant="secondary" disabled={busy}>{t(busy ? "Đang xử lý…" : "Đăng nhập")}</Button>
    </form>
    <div className="login-links">
      <Link className="text-link" href="/identity/new">{t("Nhân viên mới?")}</Link>
      <Link className="text-link" href="/identity/track">{t("Theo dõi đơn cấp ID")}</Link>
    </div>
    </section>
    </div>
  </RailPage>;
}
export function ScopeEditor({ value, onChange }: { value: Scope[]; onChange: (value: Scope[]) => void }) {
  const t = useT();
  const [draft, setDraft] = useState<Scope>({ environment: "sandbox", resource: "project", operation: "read", target: "" });
  const [error, setError] = useState("");
  return <fieldset className="scope-editor"><legend>{t("Phạm vi cần yêu cầu")}</legend><p>{t("Chọn từng quyền và đích cụ thể. Không nhập wildcard (*), mật khẩu hoặc giá trị secrets.")}</p><div className="identity-grid">
    <label>{t("Môi trường")}<select aria-label={t("Môi trường")} value={draft.environment} onChange={(e) => setDraft({ ...draft, environment: e.target.value as Scope["environment"] })}>{Object.entries(environments).map(([key, name]) => <option key={key} value={key}>{t(name)}</option>)}</select></label>
    <label>{t("Tài nguyên")}<select aria-label={t("Tài nguyên")} value={draft.resource} onChange={(e) => setDraft({ ...draft, resource: e.target.value as Scope["resource"] })}>{Object.entries(resources).map(([key, name]) => <option key={key} value={key}>{t(name)}</option>)}</select></label>
    <label>{t("Thao tác")}<select aria-label={t("Thao tác")} value={draft.operation} onChange={(e) => setDraft({ ...draft, operation: e.target.value as Scope["operation"] })}>{Object.entries(operations).map(([key, name]) => <option key={key} value={key}>{t(name)}</option>)}</select></label>
    <label>{t("Phạm vi đích")}<input value={draft.target} maxLength={120} onChange={(e) => setDraft({ ...draft, target: e.target.value })} placeholder={t("Ví dụ: project-demo/task-01")} /></label>
  </div>{scopeRisk(draft) && <p className="risk-label">{t("Quyền nhạy cảm: cần thẩm quyền riêng, không tự động thực thi sau khi cấp job.")}</p>}{error && <Alert tone="error">{t(error)}</Alert>}
    <Button variant="secondary" type="button" onClick={() => { const parsed = scopeSchema.safeParse(draft); if (!parsed.success) { setError("Nhập đích cụ thể, 2–120 ký tự: chữ không dấu, số, dấu / . : _ hoặc -. Không dùng wildcard hay ‘all’."); return; } if (value.length >= 30 || value.some((s) => scopeKey(s) === scopeKey(parsed.data))) { setError("Phạm vi đã có hoặc đã đủ 30 quyền."); return; } onChange([...value, parsed.data]); setError(""); }}>{t("Thêm phạm vi")}</Button>
    <ol className="scope-list">{value.map((scope, i) => <li key={scopeKey(scope)}><span>{t(operations[scope.operation])} · {t(resources[scope.resource])} · {t(environments[scope.environment])} · <code>{t(scope.target)}</code></span><Button type="button" variant="quiet" aria-label={t(`Bỏ phạm vi ${i + 1}`)} onClick={() => onChange(value.filter((_, index) => index !== i))}>{t("Bỏ")}</Button></li>)}</ol>
  </fieldset>;
}
export function NewIdentityApplication() {
  const t = useT();
  const [profiles, setProfiles] = useState<JobProfile[]>([]);
  const [loadError, setLoadError] = useState("");
  const [name, setName] = useState("");
  const [job, setJob] = useState("");
  const [jobName, setJobName] = useState("");
  const [search, setSearch] = useState("");
  const [scopes, setScopes] = useState<Scope[]>([]);
  const [step, setStep] = useState(1);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [receipt, setReceipt] = useState("");
  const submitted = useRef<{ id: string; token: string; payload: string } | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  async function load() { setLoadError(""); try { setProfiles(await identityApi<JobProfile[]>("profiles")); } catch (cause) { setLoadError((cause as Error).message); } }
  useEffect(() => { void load(); }, []);
  useEffect(() => { heading.current?.focus(); }, [step, receipt]);
  const profile = profiles.find((p) => `${p.id}:${p.version}` === job);
  if (receipt) return <main className="identity-page"><section className="identity-card"><h1 ref={heading} tabIndex={-1}>{t("Đơn đang chờ quản trị viên duyệt")}</h1><p>{t("Chưa có ID chính thức. Lưu liên kết riêng bên dưới để xem kết quả và lý do xử lý.")}</p><label>{t("Liên kết theo dõi riêng")}<input readOnly value={receipt} onFocus={(e) => e.target.select()} /></label><p className="identity-note">{t("Ai có liên kết này có thể đọc đơn. Chỉ chia sẻ cho người liên quan. Liên kết không được lưu trong trình duyệt.")}</p><a className="button primary" href={receipt}>{t("Theo dõi đơn")}</a><Link className="identity-text-link" href="/login">{t("Về đăng nhập")}</Link></section></main>;
  return <main className="identity-page"><section className="identity-card"><Link href="/login" className="identity-text-link">{t("← Đăng nhập")}</Link><h1 ref={heading} tabIndex={-1}>{t("Yêu cầu cấp ID")}</h1><p>{t("Quản trị viên sẽ xác minh nhân sự và phạm vi trước khi cấp ID. Không nhập thông tin liên hệ hoặc dữ liệu mật.")}</p><ol className="identity-steps" aria-label={t("Các bước cấp ID")}>{["Thông tin", "Phạm vi", "Xác nhận"].map((title, index) => <li key={title} aria-current={step === index + 1 ? "step" : undefined}>{index + 1}. {t(title)}</li>)}</ol>
    {loadError && <Alert tone="error">{t(loadError)} <button type="button" className="identity-text-link" onClick={() => void load()}>{t("Thử tải lại")}</button></Alert>}
    <form className="identity-form" onSubmit={async (event) => {
      event.preventDefault(); setError("");
      if (step === 1) { if (!name.trim() || !job) { setError("Nhập họ tên và chọn job."); return; } setStep(2); return; }
      const selection = job === "new" ? { kind: "new" as const, name: jobName, scopes } : { kind: "existing" as const, profileId: profile?.id, version: profile?.version };
      const payload = JSON.stringify({ fullName: name, job: selection });
      if (!submitted.current || submitted.current.payload !== payload) submitted.current = { id: crypto.randomUUID(), token: Array.from(crypto.getRandomValues(new Uint8Array(32)), (b) => b.toString(16).padStart(2, "0")).join(""), payload };
      const input = { id: submitted.current.id, trackingToken: submitted.current.token, fullName: name, job: selection };
      if (!applicationInputSchema.safeParse(input).success) { setError("Kiểm tra họ tên chỉ gồm chữ, tên job tối thiểu 2 ký tự và ít nhất một phạm vi hợp lệ. Job có sẵn cần được tải thành công."); return; }
      if (step === 2) { setStep(3); return; }
      setBusy(true);
      try { await identityApi("applications", input); setReceipt(`${window.location.origin}/identity/track#id=${input.id}&token=${input.trackingToken}`); }
      catch (cause) { setError((cause as Error).message); }
      finally { setBusy(false); }
    }}>
      {step === 1 && <><label>{t("Họ và tên người cần cấp ID")}<input required maxLength={120} autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} /></label><label>{t("Tìm job có sẵn")}<input type="search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder={t("Tìm theo tên job")} /></label><label>{t("Tên job")}<select aria-label={t("Tên job")} required value={job} onChange={(e) => setJob(e.target.value)}><option value="">{t("Chọn job")}</option>{profiles.filter((p) => p.name.toLocaleLowerCase("vi").includes(search.toLocaleLowerCase("vi")) || `${p.id}:${p.version}` === job).map((p) => <option key={`${p.id}:${p.version}`} value={`${p.id}:${p.version}`}>{t(p.name)}{t(" · phiên bản ")}{p.version}</option>)}<option value="new">{t("Tạo job mới — quản trị viên duyệt phạm vi")}</option></select></label>{job === "new" && <label>{t("Tên job mới")}<input required minLength={2} maxLength={100} value={jobName} onChange={(e) => setJobName(e.target.value)} /></label>}</>}
      {step === 2 && (job === "new" ? <ScopeEditor value={scopes} onChange={setScopes} /> : <><h2>{t(profile?.name)}{t(" · phiên bản ")}{profile?.version}</h2><p>{t("Có thể yêu cầu các quyền dưới đây. Không được làm ngoài phạm vi hoặc đích này; quyền nhạy cảm vẫn cần thẩm quyền riêng. Quản trị viên duyệt việc gắn nguyên profile cho bạn.")}</p><ScopeList scopes={profile?.scopes ?? []} /></>)}
      {step === 3 && <><h2>{t("Kiểm tra trước khi gửi")}</h2><dl className="identity-summary"><dt>{t("Họ tên")}</dt><dd>{t(name)}</dd><dt>{t("Tên job")}</dt><dd>{t(job === "new" ? `${jobName} — job mới` : `${profile?.name} — phiên bản ${profile?.version}`)}</dd></dl><ScopeList scopes={job === "new" ? scopes : profile?.scopes ?? []} /><p>{t("Gửi đơn chưa cấp tài khoản. Chỉ sau khi quản trị viên duyệt, ID chính thức mới xuất hiện trong trang theo dõi.")}</p></>}
      {error && <Alert tone="error">{t(error)}</Alert>}<div className="identity-actions">{step > 1 && <Button type="button" variant="secondary" disabled={busy} onClick={() => { setStep(step - 1); setError(""); }}>{t("Quay lại")}</Button>}<Button disabled={busy}>{t(busy ? "Đang lưu đơn…" : step === 3 ? "Gửi đơn cho quản trị viên" : "Tiếp tục")}</Button></div>
    </form></section></main>;
}
type Tracking = { fullName: string; status: keyof typeof identityStatus; jobName: string; scopes: Scope[]; grantedScopes?: Scope[]; reason?: string; employeeId?: string };
export function IdentityTracking() {
  const t = useT();
  const [id, setId] = useState(""); const [token, setToken] = useState("");
  const [data, setData] = useState<Tracking | null>(null); const [error, setError] = useState(""); const [busy, setBusy] = useState(false);
  const sequence = useRef(0);
  function invalidate() {
    sequence.current++;
    setBusy(false);
    setData(null);
    setError("");
  }
  async function load(key: string, secret: string) {
    const current = ++sequence.current;
    setBusy(true);
    setData(null);
    setError("");
    try {
      const result = await identityApi<Tracking>(`applications/${encodeURIComponent(key)}`, undefined, { "x-tracking-token": secret });
      if (current === sequence.current) setData(result);
    } catch (cause) {
      if (current === sequence.current) setError((cause as Error).message);
    } finally {
      if (current === sequence.current) setBusy(false);
    }
  }
  useEffect(() => {
    const attempts = sequence;
    function readReceipt() {
      invalidate();
      const hash = new URLSearchParams(window.location.hash.slice(1));
      const key = hash.get("id") ?? "", secret = hash.get("token") ?? "";
      setId(key);
      setToken(secret);
      if (key && secret) void load(key, secret);
    }
    readReceipt();
    window.addEventListener("hashchange", readReceipt);
    return () => {
      attempts.current++;
      window.removeEventListener("hashchange", readReceipt);
    };
  }, []);
  return <main className="identity-page"><section className="identity-card"><Link href="/login">{t("← Đăng nhập")}</Link><h1>{t("Theo dõi đơn cấp ID")}</h1><p>{t("Mở liên kết riêng trong biên nhận hoặc nhập mã và khóa theo dõi.")}</p><form className="identity-form" onSubmit={(e) => { e.preventDefault(); void load(id, token); }}><label>{t("Mã đơn")}<input required value={id} onChange={(e) => { setId(e.target.value); invalidate(); }} /></label><label>{t("Khóa theo dõi")}<input required autoComplete="off" value={token} onChange={(e) => { setToken(e.target.value); invalidate(); }} /></label><Button disabled={busy}>{t(busy ? "Đang tải…" : "Xem trạng thái")}</Button></form>{error && <Alert tone="error">{t(error)}</Alert>}{data && <section className="identity-result" aria-live="polite"><p className="lead">{t(identityStatus[data.status])}</p><h2>{data.fullName}</h2><p>{t(data.jobName)}</p>{data.reason && <Alert>{t(data.reason)}</Alert>}{data.employeeId ? <><h3>{t("ID chính thức của bạn")}</h3><p className="issued-id">{data.employeeId}</p><p>{t("Về Đăng nhập, nhập đúng ID này để gửi yêu cầu. Truy cập bằng ID hiện là demo; quyền quản trị danh tính chỉ có ở tài khoản được operator cấp vai trò riêng.")}</p><Link className="button primary" href="/login">{t("Đăng nhập bằng ID")}</Link></> : <p>{t("Chưa cấp ID. ")}{t(data.status === "REJECTED" ? "Xem lý do và gửi đơn mới với thông tin phù hợp." : "Quản trị viên sẽ xem xét đơn; dùng nút Xem trạng thái để cập nhật.")}</p>}<h3>{t("Phạm vi đã yêu cầu")}</h3><ScopeList scopes={data.scopes} />{data.grantedScopes && <><h3>{t("Phạm vi quản trị viên đã duyệt")}</h3><ScopeList scopes={data.grantedScopes} /></>}{data.status === "REJECTED" && <Link href="/identity/new">{t("Gửi đơn mới")}</Link>}</section>}</section></main>;
}
