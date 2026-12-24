"use client";
import { useT } from "@/lib/i18n";
/** Indeterminate: the API does not expose a percentage or a reliable ETA. */
export function AiPending({ message = "Đang chuẩn bị phản hồi, bạn chờ một chút nhé…" }: { message?: string }) {
  const t = useT();
  return <section className="ai-pending" aria-label={t("VNG Support AI đang xử lý")}>
    <p role="status"><strong>{t(message)}</strong></p>
    <div className="ai-progress" role="progressbar" aria-label={t("Đang chờ phản hồi")} aria-valuetext={t("Đang xử lý, chưa có thời gian hoàn tất dự kiến")}><span /></div>
  </section>;
}

export function ContentSkeleton({ label = "Đang tải nội dung…", compact = false }: { label?: string; compact?: boolean }) {
  const t = useT();
  return <div className={`content-skeleton${compact ? " is-compact" : ""}`} role="status">
    <span className="sr-only">{t(label)}</span>
    <div aria-hidden="true">
      <span className="skeleton-bone skeleton-title" />
      <span className="skeleton-bone skeleton-line" />
      <span className="skeleton-bone skeleton-line skeleton-short" />
      {!compact && <span className="skeleton-bone skeleton-block" />}
    </div>
  </div>;
}
