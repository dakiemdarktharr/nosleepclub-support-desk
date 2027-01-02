"use client";
import { usePick, useT } from "@/lib/i18n";
import { incidentTopic } from "@/domain/shared-support";
import { companyServiceGroups, isCompanyService } from "@/domain/company-support";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { GuestRequestHistory } from "./guest-request-history";
import { rememberGuestRequest } from "@/lib/guest-request-history";
import { identityApi } from "@/components/identity-ui";
import { useRouter } from "next/navigation";
import {
  catalog,
  allFields,
  commonFields,
  labelForField,
} from "@/domain/catalog";
import {
  employeeIdentityOnly,
  employeeIdentityError,
  isEmployeeIdentityField,
  isSupportFact,
} from "@/domain/employee-identity";
import { EmployeeIdentityFields } from "@/components/employee-identity-fields";
import { displayFieldValue, intentName } from "@/domain/presentation";
import { extractIntake } from "@/domain/text";
import { missingFacts } from "@/domain/policy";
import type { DurationProposal } from "@/domain/access-defaults";
import {
  requestKinds,
  serviceGroups,
  type CanonicalRequest,
  type Decision,
  type SupportInput,
  type SupportRequest,
  type ServiceGroup,
  type RequestKind,
  type Assistance,
} from "@/domain/contracts";
import { accountHeader, browserApi, BrowserApiError } from "@/lib/browser-api";
import { Alert, Button, Spinner, Textarea } from "@/components/ui";
import { ExchangeBoard } from "@/components/exchange/exchange-board";
import { lineForDecision, lineForText } from "@/components/exchange/route-line";
import { saveAskDraft, takeAskDraft } from "@/lib/ask-draft";
import { SupportResult } from "@/components/support-result";
import { SupportField } from "@/components/support-field";
import { AssistanceHistory } from "@/components/support-history";
import { AiPending } from "@/components/loading-feedback";
import { ensureGuestSession, startGuestSession } from "@/lib/guest-demo-session";
type Preview = {
  durationProposal?: DurationProposal | null;
  input: SupportInput;
  canonical: CanonicalRequest;
  decision: Decision;
  assistance: Assistance | null;
};
const kinds: Record<RequestKind, string> = {
  GUIDANCE: "Hỏi cách thực hiện",
  SAFE_DIAGNOSTIC: "Tìm nguyên nhân lỗi",
  ROUTINE_WORKFLOW: "Yêu cầu thông thường",
  ACCESS_REQUEST: "Xin quyền truy cập",
  CONFIGURATION_CHANGE: "Thay đổi cấu hình",
  INCIDENT: "Báo sự cố",
  OTHER: "Tôi chưa rõ",
};
const familiar: ServiceGroup[] = [
  "DEVICE_BOOT",
  "NETWORK_VPN",
  "ACCOUNT_ACCESS",
  "SOFTWARE_LICENSE",
];
/** Another topic needs other facts, but who is asking and where the incident is stay the same. */
function factsForAnyTopic(fields: Record<string, string>) {
  return { ...employeeIdentityOnly(fields), ...(fields.incidentSite ? { incidentSite: fields.incidentSite } : {}) };
}
export function SupportWorkspace({ guest = false }: { guest?: boolean }) {
  const t = useT(), pick = usePick();
  const router = useRouter();
  const [account, setAccount] = useState<{ id: string; assurance: string } | null>(null);
  const [sessionChecked, setSessionChecked] = useState(guest);
  const [sessionEnded, setSessionEnded] = useState(false);
  const signedIn = account !== null;
  // Until the page's scripts run, the form could only reload the page and lose the text.
  const [ready, setReady] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null), description = useRef<HTMLTextAreaElement>(null);
  useEffect(() => setReady(true), []);
  useEffect(() => {
    if (guest || signedIn) return;
    let active = true;
    const check = () => void identityApi<{ id: string; assurance: string; department?: string }>("session").then((session) => {
      if (active) { setAccount(session); setPreview(null); setInput((current) => ({ ...current, fields: { ...current.fields, employeeId: session.id, ...(session.department ? { department: session.department } : {}) } })); }
    }).catch(() => { /* Public judge demo remains available without an account. */ })
      .finally(() => { if (active) setSessionChecked(true); });
    check();
    // Signing in on another tab turns this page's next request into a real one; the note must say so.
    window.addEventListener("focus", check);
    return () => { active = false; window.removeEventListener("focus", check); };
  }, [guest, signedIn]);
  const [input, setInput] = useState<SupportInput>({
    ...(guest ? { requesterMode: "guest" as const } : {}),
    mode: "freeform",
    serviceGroup: "OTHER",
    rawText: "",
    fields: {},
    confirmed: false,
    idempotencyKey: "",
  });
  const [preview, setPreview] = useState<Preview | null>(null),
    [busy, setBusy] = useState(false),
    [autoCheck, setAutoCheck] = useState(false),
    [error, setError] = useState("");
  useEffect(() => {
    if (guest) {
      const url = new URL(window.location.href);
      const newSession = url.searchParams.get("newSession") === "1";
      if (newSession) {
        url.searchParams.delete("newSession");
        window.history.replaceState(window.history.state, "", url.pathname + url.search + url.hash);
      }
      const guestDepartment = newSession ? startGuestSession() : ensureGuestSession();
      const draft = newSession ? takeAskDraft() : "";
      setInput(current => ({ ...current, guestDepartment, ...(draft ? { rawText: draft } : {}) }));
      if (draft) setAutoCheck(true);
    } else {
      const draft = takeAskDraft();
      if (draft) setInput(current => ({ ...current, rawText: draft }));
    }
  }, [guest]);
  // A question typed on the home page goes straight to its answer.
  useEffect(() => {
    if (!autoCheck || !input.rawText || !input.guestDepartment) return;
    setAutoCheck(false);
    void analyze();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- runs once per carried question
  }, [autoCheck, input.rawText, input.guestDepartment]);
  // The form and its answer replace each other, so keyboard focus moves along with them.
  const shown = useRef(false);
  useEffect(() => {
    if (preview) heading.current?.focus();
    else if (shown.current) description.current?.focus();
    shown.current = preview !== null;
  }, [preview]);
  const proposedDuration = useRef(false);
  function edit(next: Partial<SupportInput>, applyingProposal = false) {
    // Only the suggested duration belongs to this particular description.
    // Keep a duration the sender entered directly in the structured form.
    const discard = proposedDuration.current && next.rawText !== undefined && next.rawText !== input.rawText;
    if (discard || (next.fields && next.fields.duration !== input.fields.duration))
      proposedDuration.current = applyingProposal;
    setInput((current) => {
      const updated = { ...current, ...next, previewId: undefined };
      if (discard) {
        updated.fields = { ...updated.fields };
        delete updated.fields.duration;
      }
      return updated;
    });
    setPreview(null);
    setError("");
  }
  const accountHeaders = account ? { [accountHeader]: account.id } : undefined;
  function showError(cause: unknown, fallback: string) {
    const ended = cause instanceof BrowserApiError && cause.code === "AUTHENTICATION_REQUIRED";
    setSessionEnded(ended);
    setError(ended ? "Phiên đăng nhập đã hết nên chưa có gì được gửi. Nội dung vẫn còn trên trang này."
      : cause instanceof Error ? cause.message : fallback);
  }
  async function analyze() {
    if (busy) return;
    setSessionEnded(false);
    const identityError = guest ? "" : employeeIdentityError(input.fields);
    if (identityError) {
      setError(identityError);
      return;
    }
    if (
      !input.rawText.trim() &&
      !Object.entries(input.fields).some(isSupportFact)
    ) {
      setError("Nhập mô tả yêu cầu hoặc chọn một nhu cầu cụ thể trong danh mục.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      const value = await browserApi<Preview>("/api/support/preview", {
        ...input,
        previewId: undefined,
        idempotencyKey: crypto.randomUUID(),
      }, accountHeaders);
      setInput(value.input);
      setPreview(value);
    } catch (error) {
      showError(error, "Chưa thể kiểm tra thông tin. Thử lại.");
    } finally {
      setBusy(false);
    }
  }
  async function submit() {
    if (!preview || busy) return;
    setSessionEnded(false);
    setBusy(true);
    setError("");
    try {
      const row = await browserApi<SupportRequest>("/api/support/requests", {
        ...preview.input,
        confirmed: true,
      }, accountHeaders);
      if (guest) rememberGuestRequest(row.id);
      router.push(`/requests/${row.id}`);
    } catch (error) {
      showError(error, "Chưa gửi được. Nội dung của bạn vẫn được giữ lại.");
      setBusy(false);
    }
  }
  const isConversation = !!preview?.assistance?.answer;
  const required = missingFacts(
    extractIntake({
      ...input,
      rawText: "",
      fields: { intentLabel: input.fields.intentLabel ?? "" },
    }),
  ).filter(
    (field) => allFields.has(field) && field !== "resetType" && !isEmployeeIdentityField(field),
  );
  const initialFields = required.slice(0, 3);
  const extraFields = [
    ...new Set([
      ...required,
      ...commonFields,
      ...catalog[input.serviceGroup].fields,
    ]),
  ].filter(
    (field) => !initialFields.includes(field) && !isEmployeeIdentityField(field),
  );
  function fieldControl(field: string) {
    return (
      <SupportField
        key={field}
        field={field}
        value={input.fields[field] ?? ""}
        onChange={(value) =>
          edit({ fields: { ...input.fields, [field]: value } })
        }
      />
    );
  }
  const line = preview ? lineForDecision(preview.canonical, preview.decision) : lineForText(input.rawText);
  return (
    <main className="page ask-page" data-guide-stage={guest ? undefined : preview ? "sender-preview" : "sender-form"}>
      <aside className="rail" data-exchange-sticky="">
        <ExchangeBoard line={line} sticky />
        {sessionChecked && !account && <p className="rail-note">
          <strong>{t("Dữ liệu mẫu:")}</strong>{t(" yêu cầu gửi ở đây chỉ để dùng thử, nhân viên hỗ trợ thật không nhận được. Đừng nhập thông tin thật. ")}<Link href="/login" onClick={() => { if (!guest && input.rawText.trim()) saveAskDraft(input.rawText); }}>{t("Đăng nhập")}</Link>{t(" để gửi yêu cầu thật.")}</p>}
        {account && <p className="rail-note">ID {account.id}{t(" · Truy cập demo, chưa xác minh danh tính. ")}<button type="button" className="text-link" onClick={async () => { try { await identityApi("logout", {}); setAccount(null); edit({ fields: { ...input.fields, employeeId: "" } }); } catch (cause) { setError((cause as Error).message); } }}>{t("Đăng xuất")}</button></p>}
        {guest && !preview && <GuestRequestHistory />}
      </aside>
      <div className="ask-main">
      <h1 ref={heading} tabIndex={-1}>{preview ? pick("Navi found this", "Navi tìm thấy") : t("Tôi cần hỗ trợ")}</h1>
        <form
          noValidate
          onSubmit={(event) => {
            event.preventDefault();
            void (preview ? submit() : analyze());
          }}
        >
          <fieldset
            disabled={!ready || busy || !!preview}
            className="intake-fields"
            hidden={!!preview}
          >
            <label>{t("Mô tả yêu cầu")} {input.mode === "structured" && t("(không bắt buộc)")}
              <Textarea
                ref={description}
                aria-label={t("Mô tả yêu cầu")}
                data-guide="sender-description"
                rows={4}
                required={input.mode === "freeform"}
                maxLength={6000}
                value={input.rawText}
                onChange={(event) => edit({ rawText: event.target.value })}
                placeholder={t("Ví dụ: VPN không kết nối, tôi nên kiểm tra gì?")}
              />
              <span className="field-hint">{t("Nêu điều bạn muốn làm và lỗi đang gặp. Không gửi mật khẩu hoặc mã xác minh.")}</span>
            </label>
            {incidentTopic(input.rawText) && <label>{t("Khu vực sự cố (để nhận cập nhật chung)")}<input aria-label={t("Khu vực sự cố")} value={input.fields.incidentSite || ""} maxLength={40} pattern="[A-Za-z0-9][A-Za-z0-9_-]+" placeholder={t("Mã khu vực, ví dụ DEMO-HQ")} onChange={event => edit({ fields: { ...input.fields, incidentSite: event.target.value } })} />
              <span className="field-hint">{t("Dùng cùng mã khu vực với đồng nghiệp. Bỏ trống nếu chưa biết; yêu cầu vẫn được tiếp nhận riêng. Không nhập tên người hoặc địa chỉ.")}</span>
            </label>}
            <div className="segmented" role="group" aria-label={t("Kiểu yêu cầu")} data-guide="sender-mode">
              {(["freeform", "structured"] as const).map((mode) => (
                <button
                  key={mode}
                  type="button"
                  aria-pressed={input.mode === mode}
                  onClick={() => {
                    if (mode !== input.mode)
                      edit({
                        mode,
                        fields: factsForAnyTopic(input.fields),
                        requestKind: undefined,
                      });
                  }}
                >
                  {t(mode === "freeform" ? "Mô tả vấn đề" : "Chọn theo danh mục")}
                </button>
              ))}
            </div>
            <label>{t("Nhóm hỗ trợ")}<select
                aria-label={t("Nhóm hỗ trợ")}
                data-guide="sender-group"
                value={input.serviceGroup}
                onChange={(event) =>
                  edit({
                    serviceGroup: event.target.value as ServiceGroup,
                    fields: factsForAnyTopic(input.fields),
                    requestKind: undefined,
                  })
                }
              >
                <option value="OTHER">{t("Tôi chưa biết nhóm nào")}</option>
                <optgroup label={t("Công việc & dịch vụ nhân viên")}>
                  {companyServiceGroups.map(group => <option key={group} value={group}>{t(catalog[group].label)}</option>)}
                </optgroup>
                <optgroup label={t("Vấn đề thường gặp")}>
                  {familiar.map((group) => (
                    <option key={group} value={group}>
                      {t(catalog[group].label)}
                    </option>
                  ))}
                </optgroup>
                <optgroup label={t("Công nghệ chuyên sâu")}>
                  {serviceGroups
                    .filter(
                      (group) => group !== "OTHER" && !familiar.includes(group) && !isCompanyService(group),
                    )
                    .map((group) => (
                      <option key={group} value={group}>
                        {t(catalog[group].label)}
                      </option>
                    ))}
                </optgroup>
              </select>
            </label>
            {input.mode === "structured" && (
              <>
                <label>{t("Nhu cầu cụ thể")}<select
                    aria-label={t("Nhu cầu cụ thể")}
                    data-guide="sender-intent"
                    value={input.fields.intentLabel ?? ""}
                    onChange={(event) =>
                      edit({
                        fields: {
                          ...factsForAnyTopic(input.fields),
                          intentLabel: event.target.value,
                        },
                      })
                    }
                  >
                    <option value="">{t("Chọn nhu cầu")}</option>
                    {catalog[input.serviceGroup].labels.map((label) => (
                      <option key={label} value={label}>
                        {t(intentName(label))}
                      </option>
                    ))}
                  </select>
                </label>
                {input.fields.intentLabel && (
                  <div className="grid gap-4 sm:grid-cols-2" data-guide="sender-fields">
                    {initialFields.map(fieldControl)}
                  </div>
                )}
                <details>
                  <summary>{t("Thông tin khác bạn đã biết (không bắt buộc)")}</summary>
                  <label>{t("Loại yêu cầu")}<select
                      aria-label={t("Loại yêu cầu")}
                      value={input.requestKind ?? ""}
                      onChange={(event) =>
                        edit({
                          requestKind:
                            (event.target.value as RequestKind) || undefined,
                        })
                      }
                    >
                      <option value="">{t("Để hệ thống nhận diện")}</option>
                      {requestKinds.map((kind) => (
                        <option key={kind} value={kind}>
                          {t(kinds[kind])}
                        </option>
                      ))}
                    </select>
                  </label>
                  <div className="grid gap-4 sm:grid-cols-2">
                    {extraFields.map(fieldControl)}
                  </div>
                </details>
              </>
            )}
            {!guest && <EmployeeIdentityFields
              lockedId={account?.id}
              fields={input.fields}
              onChange={(fields) => edit({ fields })}
            />}
          </fieldset>
          {error && <Alert tone="error">{t(error)}{sessionEnded && <>{" "}<Link href="/login" target="_blank">{t("Đăng nhập lại ở tab mới")}</Link>{t(", rồi quay lại đây và gửi.")}</>}</Alert>}
          {busy && !preview && <AiPending />}
          {preview && (
            <section className="thread" aria-label={t("Kiểm tra dữ kiện")}>
              <h2 className="sr-only" data-guide="sender-preview">
                {t(isConversation ? "Câu hỏi của bạn" : "Mình đã hiểu như sau")}
              </h2>
              <blockquote className="asked">
                {t.exact(preview.input.rawText || "Yêu cầu theo danh mục")}
              </blockquote>
              {!isConversation && !(preview.assistance && preview.decision.action === "AUTO_APPROVE") && <SupportResult {...preview} />}
              {preview.assistance && (
                <AssistanceHistory items={[preview.assistance]} />
              )}
              {!isConversation && <details className="understood">
                <summary>{t("Mình đã hiểu như sau")}</summary>
                <dl className="fact-list">
                  <div>
                    <dt>{t("Nhu cầu")}</dt>
                    <dd>{t(catalog[preview.canonical.serviceGroup].label)}, {t(intentName(preview.canonical.intentLabel))}</dd>
                  </div>
                  {Object.entries(preview.canonical.entities)
                    .filter(([key]) => key !== "intentLabel")
                    .map(([key, value]) => (
                      <div key={key}>
                        <dt>{t(labelForField(key))}</dt>
                        <dd>{displayFieldValue(key, value, t)}</dd>
                      </div>
                    ))}
                </dl>
              </details>}
              {preview.durationProposal && <div className="proposal" role="group" aria-label={t("Thời hạn đề xuất")}>
                <p>{t(preview.durationProposal.label)}</p>
                <p>{t("Chỉ áp dụng cho quyền thông thường. Đây chưa phải quyết định cấp quyền và không tự gia hạn.")}</p>
                <Button type="button" variant="secondary" disabled={busy} onClick={() => edit({
                  fields: { ...input.fields, duration: preview.durationProposal!.value }, confirmed: false,
                }, true)}>{t("Dùng ")}{preview.durationProposal.hours}{t(" giờ và kiểm tra lại")}</Button>
              </div>}
            </section>
          )}
          <div className="actions">
            {preview && <p className="not-sent">{pick("Not saved yet.", "Chưa lưu yêu cầu.")}</p>}
            {preview && <Button type="button" variant="secondary" disabled={busy} onClick={() => edit({ confirmed: false })}>
              {t(isConversation ? "Hỏi câu khác" : "Quay lại sửa")}
            </Button>}
            <Button type="submit" className="large" disabled={!ready || busy} data-guide={preview ? "sender-confirm" : "sender-send"}>
              {busy ? <><Spinner />{t("Đang xử lý…")}</> : t(preview
                ? isConversation ? "Lưu và tiếp tục trò chuyện" : "Xác nhận và gửi yêu cầu"
                : "Gửi")}
            </Button>
          </div>
        </form>
      </div>
    </main>
  );
}
