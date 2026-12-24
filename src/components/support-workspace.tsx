"use client";
import { incidentTopic } from "@/domain/shared-support";
import { companyServiceGroups, isCompanyService } from "@/domain/company-support";
import { useEffect, useState } from "react";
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
} from "@/domain/employee-identity";
import { EmployeeIdentityFields } from "@/components/employee-identity-fields";
import { intentName, optionName } from "@/domain/presentation";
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
import { browserApi } from "@/lib/browser-api";
import { Alert, Button, Card, Spinner, Textarea } from "@/components/ui";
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
export function SupportWorkspace({ guest = false }: { guest?: boolean }) {
  const router = useRouter();
  const [account, setAccount] = useState<{ id: string; assurance: string } | null>(null);
  const [sessionChecked, setSessionChecked] = useState(guest);
  useEffect(() => {
    if (guest) return;
    let active = true;
    void identityApi<{ id: string; assurance: string; department?: string }>("session").then((session) => {
      if (active) { setAccount(session); setInput((current) => ({ ...current, fields: { ...current.fields, employeeId: session.id, ...(session.department ? { department: session.department } : {}) } })); }
    }).catch(() => { /* Public judge demo remains available without an account. */ })
      .finally(() => { if (active) setSessionChecked(true); });
    return () => { active = false; };
  }, [guest]);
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
      setInput(current => ({ ...current, guestDepartment }));
    }
  }, [guest]);
  function edit(next: Partial<SupportInput>) {
    setInput((current) => ({ ...current, ...next, previewId: undefined }));
    setPreview(null);
    setError("");
  }
  async function analyze() {
    if (busy) return;
    const identityError = guest ? "" : employeeIdentityError(input.fields);
    if (identityError) {
      setError(identityError);
      return;
    }
    if (
      !input.rawText.trim() &&
      !Object.entries(input.fields).some(
        ([field, value]) => !isEmployeeIdentityField(field) && value.trim(),
      )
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
      });
      setInput(value.input);
      setPreview(value);
    } catch (error) {
      setError(
        error instanceof Error
          ? error.message
          : "Chưa thể kiểm tra thông tin. Thử lại.",
      );
    } finally {
      setBusy(false);
    }
  }
  async function submit() {
    if (!preview || busy) return;
    setBusy(true);
    setError("");
    try {
      const row = await browserApi<SupportRequest>("/api/support/requests", {
        ...preview.input,
        confirmed: true,
      });
      if (guest) rememberGuestRequest(row.id);
      router.push(`/requests/${row.id}`);
    } catch (error) {
      setError(
        error instanceof Error
          ? error.message
          : "Chưa gửi được. Nội dung của bạn vẫn được giữ lại.",
      );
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
  return (
    <main className="page page-narrow page-enter" data-guide-stage={guest ? undefined : preview ? "sender-preview" : "sender-form"}>
      <h1>Tôi cần hỗ trợ</h1>
      {account && <Alert>ID {account.id} · Truy cập demo, chưa xác minh danh tính. <button type="button" className="identity-text-link" onClick={async () => { try { await identityApi("logout", {}); setAccount(null); edit({ fields: { ...input.fields, employeeId: "" } }); } catch (cause) { setError((cause as Error).message); } }}>Đăng xuất</button></Alert>}
      <p className="page-description">
        Bạn cứ mô tả vấn đề bằng lời của mình. Chúng tôi sẽ giúp bạn tìm hướng
        xử lý phù hợp.
      </p>
      {sessionChecked && !account && <p className="identity-note">
        <strong>Dữ liệu mẫu:</strong> yêu cầu gửi ở đây chỉ để dùng thử, nhân viên hỗ trợ thật không nhận được. Đừng nhập thông tin thật. <Link className="identity-text-link" href="/login">Đăng nhập bằng ID</Link> để gửi yêu cầu thật.
      </p>}
      <ol className="flow-steps" aria-label="Các bước gửi yêu cầu">
        <li aria-current={!preview ? "step" : undefined}>1. Mô tả</li>
        <li aria-current={preview ? "step" : undefined}>
          2. Kiểm tra thông tin
        </li>
        <li>3. Nhận hỗ trợ</li>
      </ol>
      {guest && !preview && <GuestRequestHistory />}
      <Card>
        <div className="support-actions" role="group" aria-label="Kiểu yêu cầu" data-guide="sender-mode">
          {(["freeform", "structured"] as const).map((mode) => (
            <Button
              key={mode}
              type="button"
              variant={input.mode === mode ? "primary" : "secondary"}
              aria-pressed={input.mode === mode}
              disabled={busy || !!preview}
              onClick={() => {
                if (mode !== input.mode)
                  edit({
                    mode,
                    fields: employeeIdentityOnly(input.fields),
                    requestKind: undefined,
                  });
              }}
            >
              {mode === "freeform" ? "Mô tả vấn đề" : "Chọn theo danh mục"}
            </Button>
          ))}
        </div>
        <form
          noValidate
          className="space-y-5"
          onSubmit={(event) => {
            event.preventDefault();
            void (preview ? submit() : analyze());
          }}
        >
          <fieldset
            disabled={busy || !!preview}
            className="intake-fields space-y-5"
            hidden={!!preview}
          >
            {!guest && <EmployeeIdentityFields
              lockedId={account?.id}
              fields={input.fields}
              onChange={(fields) => edit({ fields })}
            />}
            <label>
              Nhóm hỗ trợ
              <select
                aria-label="Nhóm hỗ trợ"
                data-guide="sender-group"
                value={input.serviceGroup}
                onChange={(event) =>
                  edit({
                    serviceGroup: event.target.value as ServiceGroup,
                    fields: employeeIdentityOnly(input.fields),
                    requestKind: undefined,
                  })
                }
              >
                <option value="OTHER">Tôi chưa biết nhóm nào</option>
                <optgroup label="Công việc & dịch vụ nhân viên">
                  {companyServiceGroups.map(group => <option key={group} value={group}>{catalog[group].label}</option>)}
                </optgroup>
                <optgroup label="Vấn đề thường gặp">
                  {familiar.map((group) => (
                    <option key={group} value={group}>
                      {catalog[group].label}
                    </option>
                  ))}
                </optgroup>
                <optgroup label="Công nghệ chuyên sâu">
                  {serviceGroups
                    .filter(
                      (group) => group !== "OTHER" && !familiar.includes(group) && !isCompanyService(group),
                    )
                    .map((group) => (
                      <option key={group} value={group}>
                        {catalog[group].label}
                      </option>
                    ))}
                </optgroup>
              </select>
              <span className="field-hint">
                Không bắt buộc. Hệ thống sẽ giúp bạn xác định nhóm phù hợp.
              </span>
            </label>
            {input.mode === "structured" && (
              <>
                <label>
                  Nhu cầu cụ thể
                  <select
                    aria-label="Nhu cầu cụ thể"
                    data-guide="sender-intent"
                    value={input.fields.intentLabel ?? ""}
                    onChange={(event) =>
                      edit({
                        fields: {
                          ...employeeIdentityOnly(input.fields),
                          intentLabel: event.target.value,
                        },
                      })
                    }
                  >
                    <option value="">Chọn nhu cầu</option>
                    {catalog[input.serviceGroup].labels.map((label) => (
                      <option key={label} value={label}>
                        {intentName(label)}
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
                  <summary>Thông tin khác bạn đã biết (không bắt buộc)</summary>
                  <label>
                    Loại yêu cầu
                    <select
                      aria-label="Loại yêu cầu"
                      value={input.requestKind ?? ""}
                      onChange={(event) =>
                        edit({
                          requestKind:
                            (event.target.value as RequestKind) || undefined,
                        })
                      }
                    >
                      <option value="">Để hệ thống nhận diện</option>
                      {requestKinds.map((kind) => (
                        <option key={kind} value={kind}>
                          {kinds[kind]}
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
            <label>
              Mô tả yêu cầu{" "}
              {input.mode === "structured" ? "(không bắt buộc)" : ""}
              <Textarea
                aria-label="Mô tả yêu cầu"
                data-guide="sender-description"
                rows={5}
                required={input.mode === "freeform"}
                maxLength={6000}
                value={input.rawText}
                onChange={(event) => edit({ rawText: event.target.value })}
                placeholder="Ví dụ: VPN không kết nối, tôi nên kiểm tra gì?"
              />
              <span className="field-hint">
                Nêu điều bạn muốn làm và lỗi đang gặp. Không gửi mật khẩu hoặc
                mã xác minh.
              </span>
            </label>
            {incidentTopic(input.rawText) && <label>Khu vực sự cố (để nhận cập nhật chung)
              <input aria-label="Khu vực sự cố" value={input.fields.incidentSite || ""} maxLength={40} pattern="[A-Za-z0-9][A-Za-z0-9_-]+" placeholder="Mã khu vực, ví dụ DEMO-HQ" onChange={event => edit({ fields: { ...input.fields, incidentSite: event.target.value } })} />
              <span className="field-hint">Dùng cùng mã khu vực với đồng nghiệp. Bỏ trống nếu chưa biết; yêu cầu vẫn được tiếp nhận riêng. Không nhập tên người hoặc địa chỉ.</span>
            </label>}
          </fieldset>
          {error && <Alert tone="error">{error}</Alert>}
          {busy && !preview && <AiPending />}
          {preview && (
            <section className="support-preview" aria-label="Kiểm tra dữ kiện">
              <p className="eyebrow">
                {isConversation
                  ? "TRỢ LÝ TRẢ LỜI TRỰC TIẾP"
                  : "CHƯA GỬI YÊU CẦU"}
              </p>
              <h2 data-guide="sender-preview">
                {isConversation ? "Câu hỏi của bạn" : "Mình đã hiểu như sau"}
              </h2>
              <p>
                {!isConversation && (
                  <>
                    {catalog[preview.canonical.serviceGroup].label} ·{" "}
                    {intentName(preview.canonical.intentLabel)}
                  </>
                )}
              </p>
              <blockquote className="original-question">
                {preview.input.rawText || "Yêu cầu theo danh mục"}
              </blockquote>
              <dl className="fact-list">
                {Object.entries(preview.canonical.entities)
                  .filter(([key]) => key !== "intentLabel")
                  .map(([key, value]) => (
                    <div key={key}>
                      <dt>{labelForField(key)}</dt>
                      <dd>{optionName(value)}</dd>
                    </div>
                  ))}
              </dl>
              <p>
                {isConversation
                  ? "Bạn đã nhận câu trả lời. Lưu cuộc trò chuyện để mở khung Hỏi tiếp ngay bên dưới phản hồi và tiếp tục theo ngữ cảnh."
                  : "Bản xem trước chưa tạo hồ sơ. Kiểm tra thông tin rồi xác nhận gửi bên dưới."}
              </p>
              {!isConversation && <SupportResult {...preview} />}
              {preview.durationProposal && <div className="identity-card" role="group" aria-label="Thời hạn đề xuất">
                <p>{preview.durationProposal.label}</p>
                <p>Chỉ áp dụng cho quyền thông thường. Đây chưa phải quyết định cấp quyền và không tự gia hạn.</p>
                <Button type="button" variant="secondary" disabled={busy} onClick={() => edit({
                  fields: { ...input.fields, duration: preview.durationProposal!.value }, confirmed: false,
                })}>Dùng {preview.durationProposal.hours} giờ và kiểm tra lại</Button>
              </div>}
              {preview.assistance && (
                <AssistanceHistory items={[preview.assistance]} />
              )}
              <Button
                type="button"
                variant="secondary"
                disabled={busy}
                onClick={() => edit({ confirmed: false })}
              >
                {isConversation ? "Hỏi câu khác" : "Quay lại sửa"}
              </Button>
            </section>
          )}
          <Button type="submit" disabled={busy} data-guide={preview ? "sender-confirm" : "sender-send"}>
            {busy ? (
              <>
                <Spinner />
                Đang xử lý…
              </>
            ) : preview ? (
              isConversation ? (
                "Lưu và tiếp tục trò chuyện"
              ) : (
                "Xác nhận và gửi yêu cầu"
              )
            ) : (
              "Gửi"
            )}
          </Button>
        </form>
      </Card>
    </main>
  );
}
