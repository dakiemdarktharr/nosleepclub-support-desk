"use client";
import { useT } from "@/lib/i18n";
import type { CanonicalRequest, Decision } from "@/domain/contracts";
import { isUrgentDecision } from "@/domain/company-policy";
import { labelForField } from "@/domain/catalog";
import { intentName } from "@/domain/presentation";
import { Badge, Card } from "./ui";
import { jiraRoleProfile } from "@/domain/access-defaults";
export function SupportResult({
  decision,
  canonical,
  audience = "employee",
  compact = false,
}: {
  decision: Decision;
  canonical: CanonicalRequest;
  audience?: "employee" | "reviewer";
  compact?: boolean;
}) {
  const t = useT();
  const title =
    decision.action === "AUTO_APPROVE"
      ? "Có thể hỗ trợ an toàn"
      : decision.action === "NEEDS_INFORMATION"
        ? "Cần làm rõ thêm"
        : "Cần người phụ trách xem xét";
  const questions =
    audience === "reviewer"
      ? [...decision.questions, ...(decision.reviewerQuestions ?? [])]
      : decision.questions;
  return (
    <Card className="answer-bubble" aria-label={t("Kết quả quyết định")}>
      <div className="flex flex-wrap items-center gap-3">
        <h2>{t(title)}</h2>
        {audience === "reviewer" && !compact && (
          <Badge
            tone={decision.action === "AUTO_APPROVE" ? "success" : "warning"}
          >
            {t(decision.action)}
          </Badge>
        )}
      </div>
      <p>
        {t(audience === "reviewer" ? decision.adminReason : decision.userReason)}
      </p>
      {jiraRoleProfile(canonical.entities.accessType) && (
        <p>{t("Vai trò Jira trong demo:")}{t(" ")}
          {t(jiraRoleProfile(canonical.entities.accessType)?.description)}{t(" Không gồm quản trị, xóa ticket, xuất dữ liệu hoặc phê duyệt đặc quyền; vẫn cần entitlement đúng phạm vi.")}</p>
      )}
      {canonical.workEvidence && (
        <section aria-label={t("Yêu cầu bổ sung dữ liệu")} className="space-y-3">
          {audience === "reviewer" && (
            <>
              <h3 className="font-semibold">{t("Nguồn đã kiểm tra")}</h3>
              <ul className="list-disc pl-5">
                {canonical.workEvidence.sourceChecks.map((check) => (
                  <li key={check.source}>
                    <strong>{t(check.source)}:</strong> {t(check.result)}
                  </li>
                ))}
              </ul>
            </>
          )}
          {audience === "employee" && <p>{t("Ứng dụng chưa tự mở tài liệu riêng từ liên kết. Hãy cung cấp nội dung liên quan đã ẩn thông tin nhạy cảm để tiếp tục.")}</p>}
          <h3 className="font-semibold">{t("Dữ liệu hoặc quyền cần bổ sung")}</h3>
          {canonical.workEvidence.requirements.map((item) => (
            <dl key={item.artifact} className="requirement">
              <dt className="font-semibold">{t("Tài liệu")}</dt>
              <dd>{t(item.artifact)}</dd>
              <dt className="font-semibold">{t("Range / phiên bản")}</dt>
              <dd>{t(item.range)}</dd>
              <dt className="font-semibold">{t("Quyền đọc")}</dt>
              <dd>{t(item.access)}</dd>
              <dt className="font-semibold">{t("Mục đích")}</dt>
              <dd>{t(item.reason)}</dd>
            </dl>
          ))}
          <p>{t(canonical.workEvidence.confidence)}</p>
          <p>{t("Chưa chuyển review. Sau khi có nguồn và công cụ phù hợp:")}{t(" ")}
            {t(canonical.workEvidence.nextAction)}
          </p>
        </section>
      )}
      {questions.length > 0 && (
        <ul className="list-disc space-y-2 pl-5">
          {questions.map((question) => (
            <li key={question}>{t(question)}</li>
          ))}
        </ul>
      )}
      <p>
        {t(decision.action === "ESCALATE" && audience === "employee" && !isUrgentDecision(decision)
          ? "Nhân viên hỗ trợ sẽ xem xét yêu cầu và lịch sử của bạn. Bạn có thể theo dõi tại liên kết yêu cầu."
          : decision.nextStep)}
      </p>
      {audience === "reviewer" && !compact && (
        <details className="text-sm">
          <summary>{t("Quy tắc và thông tin đã hiểu")}</summary>
          <dl className="mt-3 space-y-2">
            <div>
              <dt>{t("Nhu cầu")}</dt>
              <dd>
                {t(intentName(canonical.intentLabel))} · {t(canonical.intentLabel)}
              </dd>
            </div>
            <div>
              <dt>Rule IDs</dt>
              <dd>{t(decision.ruleIds.join(", "))}</dd>
            </div>
            <div>
              <dt>{t("Mức rủi ro / nhóm")}</dt>
              <dd>
                {t(decision.riskLevel)} / {t(decision.bucket)}
              </dd>
            </div>
            <div>
              <dt>{t("Dấu hiệu rủi ro")}</dt>
              <dd>{t(canonical.riskSignals.join(", ") || "Không phát hiện")}</dd>
            </div>
            <div>
              <dt>{t("Thông tin còn thiếu")}</dt>
              <dd>
                {t(decision.missingFields.map(labelForField).join(", ") ||
                  "Không")}
              </dd>
            </div>
          </dl>
          <ul>
            {canonical.evidence.map((item, index) => (
              <li key={index} className="break-words whitespace-pre-wrap">
                <strong>{t(labelForField(item.field))}: </strong>
                {t.exact(item.quote)}
              </li>
            ))}
          </ul>
        </details>
      )}
      {canonical.model.failure && (
        <p className="text-sm">{t("Trợ lý hiện chưa thể đưa ra hướng dẫn đáng tin cậy. Yêu cầu được chuyển cho nhân viên hỗ trợ.")}{t(audience === "reviewer" && ` (${canonical.model.failure})`)}
        </p>
      )}
    </Card>
  );
}
