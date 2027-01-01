"use client";
import { currentAssistance } from "@/domain/current-assistance";
import { useT } from "@/lib/i18n";
import Link from "next/link";
import { IncidentUpdates } from "./incident-panel";
import { useEffect, useRef, useState } from "react";
import type { SupportRequest } from "@/domain/contracts";
import { isUrgentDecision } from "@/domain/company-policy";
import { allFields } from "@/domain/catalog";
import { displayId, statusLabels } from "@/domain/presentation";
import { browserApi, BrowserApiError } from "@/lib/browser-api";
import { Alert, Button, Card, Textarea } from "./ui";
import { ExchangeBoard } from "./exchange/exchange-board";
import { lineForDecision } from "./exchange/route-line";
import { SupportResult } from "./support-result";
import { SupportField } from "./support-field";
import { AssistanceHistory, RequestProgress } from "./support-history";
import { AiPending, ContentSkeleton } from "./loading-feedback";
import { reviewerMessages } from "@/domain/reviewer-messages";
import { mergeTrackedRequest } from "@/domain/tracking-state";
export function RequestDetail({ id }: { id: string }) {
  const t = useT();
  const [request, setRequest] = useState<SupportRequest | null>(null),
    [error, setError] = useState("");
  const [pending, setPending] = useState(false),
    [clarification, setClarification] = useState(""),
    [followup, setFollowup] = useState(""),
    [fields, setFields] = useState<Record<string, string>>({}),
    [step, setStep] = useState(0),
    [copied, setCopied] = useState(false);
  // Controls are disabled while a reply is sent, which drops keyboard focus; it returns afterwards.
  const heading = useRef<HTMLHeadingElement>(null), focused = useRef<Element | null>(null);
  useEffect(() => {
    const control = focused.current;
    if (pending || !control) return;
    focused.current = null;
    if (document.activeElement !== document.body) return;
    (control instanceof HTMLElement && control.isConnected && !control.matches(":disabled") ? control : heading.current)
      ?.focus({ preventScroll: true });
  }, [pending]);
  async function refresh() {
    try {
      const latest = await browserApi<SupportRequest>(`/api/support/requests/${id}`);
      setRequest(previous => previous ? mergeTrackedRequest(previous, latest) : latest);
      setError("");
    } catch {
      setError("Không thể tải yêu cầu. Thử tải lại.");
    }
  }
  useEffect(() => {
    let current = true;
    setRequest(null);
    setError("");
    void browserApi<SupportRequest>(`/api/support/requests/${id}`)
      .then((result) => {
        if (current) setRequest(result);
      })
      .catch((cause: unknown) => {
        if (current) setError(cause instanceof BrowserApiError && cause.code === "NOT_FOUND"
          ? "Không thể tải yêu cầu. Nếu đã gửi bằng ID nhân viên, hãy đăng nhập đúng ID rồi thử lại."
          : "Không thể tải yêu cầu. Thử tải lại.");
      });
    return () => {
      current = false;
    };
  }, [id]);
  const canSync =
    request !== null && !pending &&
    !["COMPLETED", "STOPPED"].includes(request.status);
  useEffect(() => {
    if (!canSync) return;
    let current = true;
    let inFlight = false;
    async function sync() {
      if (
        !current || inFlight ||
        document.visibilityState === "hidden" || !navigator.onLine
      ) return;
      inFlight = true;
      try {
        const latest = await browserApi<SupportRequest>(
          `/api/support/requests/${id}`,
        );
        if (current) {
          setRequest(previous => mergeTrackedRequest(previous, latest));
        }
      } catch {
        // Retry on the next tick without clearing drafts or an action error.
      } finally {
        inFlight = false;
      }
    }
    const timer = window.setInterval(() => void sync(), 3000);
    const resume = () => void sync();
    document.addEventListener("visibilitychange", resume);
    window.addEventListener("focus", resume);
    window.addEventListener("online", resume);
    return () => {
      current = false;
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", resume);
      window.removeEventListener("focus", resume);
      window.removeEventListener("online", resume);
    };
  }, [id, canSync]);
  async function update(path: string, body: object) {
    if (!request || pending) return;
    focused.current = document.activeElement === document.body ? null : document.activeElement;
    setPending(true);
    setError("");
    try {
      const updated = await browserApi<SupportRequest>(
        `/api/support/requests/${id}/${path}`, { ...body, version: request.version },
      );
      setRequest(previous => mergeTrackedRequest(previous, updated));
      // Only what was sent is cleared; a half-written answer stays.
      if (path === "conversation") setFollowup("");
      if (path === "clarification") { setClarification(""); setFields({}); }
    } catch (error) {
      setError(
        error instanceof Error
          ? error.message
          : "Không thể cập nhật. Thông tin bạn vừa nhập vẫn được giữ lại.",
      );
    } finally {
      setPending(false);
    }
  }
  const active =
    request &&
    !["RECEIVED", "PROCESSING", "COMPLETED", "STOPPED", "REJECTED"].includes(
      request.status,
    );
  // A handoff keeps the current guide visible. A new conversation decision
  // without assistance leaves the previous answer in history instead.
  const transition = request?.events.findLast(event => event.beforeStatus !== event.afterStatus);
  const handedOff = request?.status === "ESCALATED" && transition?.action === "HANDOFF" &&
    transition.beforeStatus === "AUTO_APPROVED" && transition.assistanceSource;
  const latest = request?.status === "AUTO_APPROVED" ? currentAssistance(request)
    : handedOff ? request.assistance.at(-1) : undefined;
  // A newer guide may have fewer steps than the one the choice was made on.
  const chosenStep = latest && step < latest.stepByStepInstructions.length ? step : 0;
  const canGuide = request?.status === "AUTO_APPROVED" && !!latest;
  const explanations = (historical: boolean) => request?.stepExplanations?.map((item, index) => {
    // Legacy entries without a round are unambiguous only for a single guide.
    const current = !!latest && (item.assistanceRound ?? 1) === request.assistance.length;
    if (current === historical) return null;
    return <div className="answer-bubble" key={index}>
      <h2>{t("Giải thích bước ")}{item.step + 1}</h2>
      <p>{t(item.text)}</p>
    </div>;
  });
  const currentNote =
    request?.status === "REJECTED"
      ? "Yêu cầu đã bị từ chối. Xem lý do bên dưới hoặc tạo yêu cầu mới nếu tình huống thay đổi."
      : request?.status === "STOPPED"
        ? "Yêu cầu đã dừng. Các hướng dẫn trước đây chỉ còn trong lịch sử."
        : request?.status === "COMPLETED"
          ? "Yêu cầu đã hoàn tất. Cảm ơn bạn đã cập nhật kết quả."
          : request?.status === "APPROVED_BY_HUMAN"
            ? "Nhân viên đã duyệt; đang chờ hoàn tất xử lý mô phỏng."
            : "";
  const messages = request ? reviewerMessages(request.events, request.sharedReplies) : [];
  const line = request?.status === "ESCALATED" ? "PERSON"
    : request?.canonical && request.decision ? lineForDecision(request.canonical, request.decision) : null;
  return (
    <main
      className="page ask-page"
      data-guide-stage={
        request?.input.requesterMode === "guest" ? undefined : "sender-result"
      }
    >
      <aside className="rail" data-exchange-sticky="">
        <ExchangeBoard line={line} sticky />
        {request && <div className="request-status" data-guide="sender-result">
          <p role="status">{t("Trạng thái: ")}<strong>{t(statusLabels[request.status])}</strong></p>
          <p>{t("Cập nhật lúc ")}{new Date(request.updatedAt).toLocaleString(t.locale)}</p>
          <Button
            variant="secondary"
            onClick={() => {
              void navigator.clipboard
                .writeText(window.location.href)
                .then(() => setCopied(true))
                .catch(() =>
                  setError(
                    "Không thể sao chép. Bạn có thể sao chép địa chỉ trang trên trình duyệt.",
                  ),
                );
            }}
          >
            {t(copied ? "Đã sao chép liên kết" : "Sao chép liên kết theo dõi")}
          </Button>
        </div>}
      </aside>
      <div className="ask-main">
      <h1 ref={heading} tabIndex={-1}>{t("Yêu cầu ")}{displayId(id)}</h1>
      {error && <Alert tone="error">{t(error)}</Alert>}
      {!request && !error && <ContentSkeleton label={t("Đang tải yêu cầu…")} />}
      {request && (
        <>
          {!(active && request.decision && isUrgentDecision(request.decision)) && <p className="lead">
            {t(currentNote ||
              (request.status === "ESCALATED"
                ? "Nhân viên hỗ trợ sẽ xem xét yêu cầu. Dùng liên kết này để theo dõi cập nhật."
                : request.status === "NEEDS_INFORMATION"
                  ? "Điền các thông tin bạn biết bên dưới để chúng tôi hỗ trợ đúng hơn."
                  : "Làm theo hướng dẫn rồi cho chúng tôi biết kết quả."))}
          </p>}
          <IncidentUpdates incident={request.incident} />
          <div className="thread">
            <h2 className="sr-only">{t("Vấn đề bạn đã gửi")}</h2>
            <blockquote className="asked">
              {t.exact(request.originalQuestion ||
                request.input.rawText ||
                "Yêu cầu theo danh mục")}
            </blockquote>
            {active &&
              request.decision &&
              request.canonical &&
              !(latest && request.status === "AUTO_APPROVED") && (
                <SupportResult
                  decision={request.decision}
                  canonical={request.canonical}
                />
              )}
            {active && latest && <AssistanceHistory items={[latest]} />}
            {explanations(false)}
            {/* Always on the page: a screen reader announces only what is added to a region it already knows. */}
              <section aria-label={messages.length ? t("Tin nhắn từ nhân viên") : undefined} aria-live="polite" aria-relevant="additions">
                {messages.length > 0 && <ol className="reviewer-messages">
                  {messages.map(message => <li key={message.id}>
                    <div><strong>{t("Nhân viên hỗ trợ")}</strong><time dateTime={message.timestamp}>{new Date(message.timestamp).toLocaleString(t.locale)}</time></div>
                    <p>{t.exact(message.text)}</p>
                  </li>)}
                </ol>}
              </section>
            {pending && <AiPending message={t("Đang xử lý phản hồi và cập nhật yêu cầu…")} />}
          </div>
          {request.knowledgeCandidate && <p className="aside-note"><strong>{t("Gợi ý tri thức đã gửi rà soát")}.</strong> {t("Người phụ trách sẽ kiểm tra và biên tập trước khi hướng dẫn có thể được đưa vào kho tri thức.")}</p>}
          {active && (
            <fieldset
              disabled={pending}
              className="feedback"
              data-guide={
                canGuide && !latest?.answer ? "sender-feedback" : undefined
              }
            >
              {canGuide && !latest?.answer && (
                <>
                  <div className="support-actions">
                    <Button
                      onClick={() =>
                        void update("feedback", { choice: "RESOLVED" })
                      }
                    >{t("A. Tôi đã làm được")}</Button>
                    <Button
                      variant="secondary"
                      onClick={() =>
                        void update("feedback", { choice: "STILL_BROKEN" })
                      }
                    >{t("B. Vẫn còn lỗi")}</Button>
                  </div>
                  <div className="explain-controls">
                    <label>{t("Bước cần giải thích")}<select
                        value={chosenStep}
                        onChange={(event) =>
                          setStep(Number(event.target.value))
                        }
                      >
                        {latest!.stepByStepInstructions.map((_, index) => (
                          <option key={index} value={index}>{t("Bước ")}{index + 1}
                          </option>
                        ))}
                      </select>
                    </label>
                    <Button
                      variant="secondary"
                      onClick={() =>
                        void update("feedback", { choice: "EXPLAIN", step: chosenStep })
                      }
                    >{t("C. Giải thích bước này")}</Button>
                  </div>
                </>
              )}
              {request.status !== "ESCALATED" &&
                !request.canonical?.workEvidence &&
                request.status !== "APPROVED_BY_HUMAN" && (
                  <Button
                    variant="secondary"
                    onClick={() => void update("feedback", { choice: "ADMIN" })}
                  >
                    {t(canGuide
                      ? "D. Chuyển cho nhân viên hỗ trợ"
                      : "Tôi vẫn cần hỗ trợ — Chuyển cho nhân viên")}
                  </Button>
                )}
            </fieldset>
          )}
          {canGuide && (
            <Card className="followup-card">
              {request.feedback.at(-1)?.choice === "COMMENT" && (
                <p role="status">{t("Đã ghi nhận phản hồi. Yêu cầu vẫn mở; hãy xác nhận kết quả hoặc chọn chuyển cho nhân viên nếu cần.")}</p>
              )}
              <form
                onSubmit={(event) => {
                  event.preventDefault();
                  void update("conversation", { question: followup });
                }}
              >
                <fieldset disabled={pending} className="space-y-4">
                  <h2>{t("Hỏi tiếp về phản hồi này")}</h2>
                  <label className="sr-label"><span className="sr-only">{t("Phản hồi về hướng dẫn")}</span><Textarea
                      aria-label={t("Hỏi tiếp")}
                      data-guide="sender-followup"
                      placeholder={t("Ví dụ: Tôi đã vào được rồi; hoặc bước tiếp theo là gì?")}
                      value={followup}
                      onChange={(event) => setFollowup(event.target.value)}
                      required
                      minLength={2}
                      maxLength={2000}
                    />
                  </label>
                  <Button type="submit" data-guide="sender-followup-send">{t("Gửi câu hỏi")}</Button>
                  {latest?.answer && (
                    <Button
                      type="button"
                      variant="secondary"
                      onClick={() =>
                        void update("feedback", { choice: "RESOLVED" })
                      }
                    >{t("Tôi đã hiểu")}</Button>
                  )}
                </fieldset>
              </form>
            </Card>
          )}
          {request.status === "NEEDS_INFORMATION" && (
            <Card>
              <h2>{t("Bổ sung thông tin")}</h2>
              <form
                onSubmit={(event) => {
                  event.preventDefault();
                  void update("clarification", {
                    rawText: clarification,
                    fields,
                  });
                }}
              >
                <fieldset disabled={pending} className="space-y-4">
                  {(
                    request.decision?.clarificationFields ??
                    request.decision?.missingFields?.slice(0, 3) ??
                    []
                  )
                    .slice(0, 3)
                    .map((field) =>
                      field === "verifiedApproval"
                        ? "approvalReference"
                        : field,
                    )
                    .filter((field) => allFields.has(field))
                    .map((field) => (
                      <SupportField
                        key={field}
                        field={field}
                        value={fields[field] ?? ""}
                        onChange={(value) =>
                          setFields((current) => ({
                            ...current,
                            [field]: value,
                          }))
                        }
                      />
                    ))}
                  <label>{t("Thông tin làm rõ (không bắt buộc)")}<Textarea
                      aria-label={t("Thông tin làm rõ")}
                      data-guide="sender-followup"
                      value={clarification}
                      onChange={(event) => setClarification(event.target.value)}
                      maxLength={4000}
                    />
                  </label>
                  <Button type="submit" data-guide="sender-followup-send">{t("Gửi bổ sung")}</Button>
                </fieldset>
              </form>
            </Card>
          )}
          <details className="history">
            <summary data-guide="sender-history">{t("Lịch sử yêu cầu và hướng dẫn")}</summary>
            {request.decision && request.canonical && currentNote && (
              <SupportResult
                decision={request.decision}
                canonical={request.canonical}
              />
            )}
            <AssistanceHistory
              items={
                latest ? request.assistance.slice(0, -1) : request.assistance
              }
            />
            {explanations(true)}
            <RequestProgress events={request.events} />
          </details>
          <div className="actions">
            <Button
              variant="secondary"
              disabled={pending}
              onClick={() => void refresh()}
            >{t("Tải lại yêu cầu")}</Button>
            {!active && (
              <Link
                className="button primary"
                href={
                  request.input.requesterMode === "guest"
                    ? "/guest"
                    : "/send-help"
                }
              >{t("Gửi yêu cầu mới")}</Link>
            )}
          </div>
        </>
      )}
      {!request && error && <Button variant="secondary" onClick={() => void refresh()}>{t("Tải lại yêu cầu")}</Button>}
      </div>
    </main>
  );
}
