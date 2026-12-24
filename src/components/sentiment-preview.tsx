"use client";
import { useT } from "@/lib/i18n";
import type { SentimentAssessment } from "@/domain/contracts";
import { sentimentFallbackMessages } from "@/domain/sentiment-diagnostics";
import { Badge, Card } from "@/components/ui";

const sentimentLabels: Record<SentimentAssessment["sentiment"], string> = {
  positive: "Tích cực",
  neutral: "Trung tính",
  negative: "Tiêu cực",
};

export function SentimentPreview({
  assessment,
}: {
  assessment: SentimentAssessment;
}) {
  const t = useT();
  const tone =
    assessment.sentiment === "positive"
      ? "success"
      : assessment.sentiment === "negative"
        ? "danger"
        : "neutral";
  const source =
    assessment.source === "model"
      ? `Model${assessment.model ? `: ${assessment.model}` : ""}`
      : assessment.source === "rule-based"
        ? "Dự phòng theo luật (rule-based)"
        : "Chưa có mô tả để phân tích";

  return (
    <Card
      className="space-y-3"
      role="region"
      aria-label={t("Phân tích cảm xúc nội bộ")}
    >
      <div className="flex flex-wrap items-center gap-3">
        <h3 className="font-semibold">{t("Cảm xúc người gửi")}</h3>
        <Badge tone={tone}>{t(sentimentLabels[assessment.sentiment])}</Badge>
        <span className="text-sm text-muted">{t("Nguồn: ")}{t(source)}</span>
      </div>
      {assessment.evidence && (
        <p className="text-sm">
          <strong>{t("Dấu hiệu trong câu:")}</strong> “{t(assessment.evidence)}”
        </p>
      )}
      <p className="text-sm">
        <strong>{t("Lý do:")}</strong> {t(assessment.explanation)}
      </p>
      {assessment.source === "rule-based" && assessment.fallbackReason && (
        <p className="text-sm">
          <strong>{t("Vì sao dùng dự phòng:")}</strong>{t(" ")}
          {t(sentimentFallbackMessages[assessment.fallbackReason])}
          {assessment.model && <>{t(" Model đã cấu hình: ")}{t(assessment.model)}.</>}
        </p>
      )}
      <p className="text-sm text-muted">{t("Thông tin tham khảo cho nhân viên hỗ trợ; không quyết định quyền, ưu tiên hoặc trạng thái xử lý.")}</p>
    </Card>
  );
}
