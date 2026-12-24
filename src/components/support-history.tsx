"use client";
import { useT } from "@/lib/i18n";
import { displayId, statusLabels } from "@/domain/presentation";
import { labelForField } from "@/domain/catalog";
import type { SupportRequest, AuditEvent } from "@/domain/contracts";
import { AnswerBubble } from "./answer-bubble";

export function AssistanceHistory({
  items,
  audience = "employee",
}: {
  items: SupportRequest["assistance"];
  audience?: "employee" | "reviewer";
}) {
  const t = useT();
  return (
    <div className="space-y-4">
      {items.map((item, index) => (
        <AnswerBubble
          item={item}
          audience={audience}
          key={`${item.timestamp}-${index}`}
        >
          <h2 className="text-lg font-bold">{t(item.summary)}</h2>
          {audience === "reviewer" && (
            <p className="my-2 text-sm text-muted">
              {t(item.source === "cache" || item.answer?.cacheHit
                ? "Câu trả lời từ bộ nhớ đệm, đã kiểm tra lại"
                : item.source === "mock"
                  ? "Hướng dẫn mẫu"
                  : item.source === "openai"
                    ? "Trợ lý giải thích theo tình huống; bước thao tác đã kiểm duyệt"
                    : "Hướng dẫn an toàn")}{t(" ")}
              · {new Date(item.timestamp).toLocaleString(t.locale)}
            </p>
          )}
          {item.diagnosis && (
            <section
              className="support-diagnosis"
              aria-label={t("Chẩn đoán khả dĩ")}
            >
              <h3>{t("Chẩn đoán khả dĩ")}</h3>
              <p>{t(item.diagnosis)}</p>
            </section>
          )}
          <h3 className="mt-4 text-base font-bold">
            {t(item.potentialFixes
              ? "Cách khắc phục có thể thử"
              : "Các bước hỗ trợ")}
          </h3>
          <ol className="ml-5 list-decimal space-y-3">
            {(item.potentialFixes ?? item.stepByStepInstructions).map(
              (step, stepIndex) => (
                <li key={step}>
                  {t(step)}
                  {item.stepExplanations?.[stepIndex] && (
                    <p className="mt-1 text-sm text-muted">
                      {t(item.stepExplanations[stepIndex])}
                    </p>
                  )}
                </li>
              ),
            )}
          </ol>
          {audience === "reviewer" && (
            <p className="mt-4 text-sm">{t(item.warning)}</p>
          )}
          {audience === "reviewer" && (
            <p className="mt-2 text-sm">{t("Kết quả mong đợi: ")}{t(item.expectedResult)}
            </p>
          )}
          <p className="mt-2 font-semibold">{t(item.nextQuestion)}</p>
        </AnswerBubble>
      ))}
    </div>
  );
}
const progressLabels: Record<string, string> = {
  RECEIVED: "Đã tiếp nhận yêu cầu",
  DECISION: "Đã kiểm tra yêu cầu",
  ANSWER: "Đã gửi câu trả lời",
  CLARIFICATION: "Đã cập nhật thông tin bổ sung",
  CONVERSATION: "Đã cập nhật cuộc trò chuyện",
  FEEDBACK: "Đã ghi nhận phản hồi",
  HANDOFF: "Đã chuyển nhân viên hỗ trợ",
  REVIEW: "Nhân viên đã cập nhật yêu cầu",
  STOP: "Đã dừng xử lý",
};

export function RequestProgress({ events }: { events: AuditEvent[] }) {
  const t = useT();
  return (
    <ol className="support-timeline space-y-4" aria-label={t("Tiến trình hỗ trợ")}>
      {events.map((event) => (
        <li key={event.id} className="text-sm">
          <p className="font-semibold">
            {t(progressLabels[event.action] ?? "Đã cập nhật yêu cầu")}
          </p>
          <time dateTime={event.timestamp} className="text-muted">
            {new Date(event.timestamp).toLocaleString(t.locale)}
          </time>
          <p>{t(statusLabels[event.afterStatus])}</p>
        </li>
      ))}
    </ol>
  );
}

const actorLabels: Record<string, string> = {
  "deterministic-policy": "Bộ quy tắc",
  "sample-data": "Dữ liệu mẫu",
  "employee-demo": "Người gửi",
  "support-reviewer": "Người xử lý",
  "public-demo-reviewer": "Người xử lý",
  server: "Hệ thống",
};

// Staff surfaces only. The sender uses RequestProgress above.
export function AuditTimeline({ events }: { events: AuditEvent[] }) {
  const t = useT();
  return (
    <ol className="support-timeline space-y-4">
      {events.map((event) => (
        <li
          key={event.id}
          className="break-words text-sm"
        >
          <p className="font-semibold">
            {t(progressLabels[event.action] ?? event.action)} · {t(actorLabels[event.actor] ?? event.actor)}
          </p>
          <time>{new Date(event.timestamp).toLocaleString(t.locale)}</time>
          <p>
            {t(event.beforeStatus ? statusLabels[event.beforeStatus] : "—")} →{t(" ")}
            {t(statusLabels[event.afterStatus])}
          </p>
          <p>{t(event.explanation)}</p>
          <details className="mt-2">
            <summary className="cursor-pointer">{t("Rule, evidence và thông tin còn thiếu")}</summary>
            <p>{t("Mã yêu cầu: ")}{displayId(event.requestId)} · {event.action} · {event.actor}</p>
            <p>
              {t(event.requestKind)} · {t(event.riskLevel)} · {t(event.bucket)}
            </p>
            <p>Rules: {t(event.ruleIds.join(", ") || "Chờ đánh giá")}</p>
            <p>{t("Thiếu:")}{t(" ")}
              {t(event.missingFields.map(labelForField).join(", ") || "Không")}
            </p>
            <p>Policy: {event.policyVersion}</p>
            <p>
              Approval: {t(event.approvalStatus)}
              {t(event.approvalReference ? ` · ${event.approvalReference}` : "")}
            </p>
            <p>
              Redaction markers:{t(" ")}
              {t((event.redactions ?? []).join(", ") || "Không")}
            </p>
            <p>Next step: {t(event.nextStep)}</p>
            {(event.questions ?? []).map((question) => (
              <p key={question}>{t("Câu hỏi: ")}{t(question)}</p>
            ))}

            {event.safeEvidence.map((evidence, i) => (
              <p key={i} className="whitespace-pre-wrap">
                {t.exact(evidence)}
              </p>
            ))}
          </details>
        </li>
      ))}
    </ol>
  );
}
