"use client";
import { useT } from "@/lib/i18n";
import type { VerifyRun } from "@/domain/verification";
import { groupCacheResults } from "@/domain/cache-result-groups";
import { Card } from "./ui";

export function CacheGroupResults({ run }: { run: VerifyRun }) {
  const t = useT();
  const groups = groupCacheResults(run);
  const similar = groups.filter(group => group.kind === "similar");
  return (
    <section aria-label={t("Thống kê kết quả cache")} className="space-y-4">
      <header>
        <h2 className="text-xl font-bold">{t("Thống kê theo nhóm yêu cầu")}</h2>
        <p>{similar.length}{t(" nhóm cùng nội dung · ")}{similar.reduce((sum, group) => sum + group.items.length, 0)}{t(" yêu cầu trong các nhóm.")}</p>
        <p className="text-sm text-muted">{t("Số yêu cầu lấy từ bộ kiểm thử của lần chạy này; số nhận diện đúng và HIT/MISS lấy từ kết quả đã lưu.")}</p>
      </header>
      {groups.map(group => (
        <Card key={group.key} role="region" aria-label={t(`Nhóm: ${group.label}`)} className="space-y-3 min-w-0">
          <h3 className="text-lg font-bold">{t(group.label)}</h3>
          <p className="text-lg font-semibold">
            {group.items.length} {t(group.kind === "similar" ? "yêu cầu cùng nội dung" : group.kind === "controls" ? "yêu cầu đối chứng" : "yêu cầu chưa phân nhóm")}
          </p>
          {group.kind === "similar" ? <p className="text-sm">{t("Gồm câu gốc và các cách diễn đạt tương tự trong bộ kiểm thử.")}</p>
            : <p className="text-sm">{t(group.kind === "controls" ? "Các câu khác nội dung hoặc cần xử lý riêng, không tính là một nhóm yêu cầu giống nhau."
              : "Giữ lại kết quả cũ để đối chiếu; chưa xác định được nhóm từ bộ kiểm thử hiện tại.")}</p>}
          <dl className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-sm">
            <div><dt>{t("Đã kiểm tra")}</dt><dd className="text-lg font-semibold">{group.completed}/{group.items.length}</dd></div>
            <div><dt>{t("Chưa chạy")}</dt><dd className="text-lg font-semibold">{group.items.length - group.completed}</dd></div>
            <div><dt>PASS</dt><dd className="text-lg font-semibold text-good">{group.passed}</dd></div>
            <div><dt>FAIL</dt><dd className="text-lg font-semibold text-bad">{group.failed}</dd></div>
          </dl>
          {group.kind === "similar" && <p>{t(group.completed
            ? `Nhận diện đúng nhóm: ${group.recognized}/${group.completed} yêu cầu đã chạy.`
            : "Chưa có kết quả nhận diện nhóm.")}</p>}
          <p>HIT: {group.hits} · MISS: {group.misses} · BYPASS: {group.bypasses}</p>
          {group.unavailable > 0 && <p>{t("Chưa có kết quả cache: ")}{group.unavailable}{t(" yêu cầu đã chạy.")}</p>}
          <details>
            <summary>{t(`Xem ${group.items.length} yêu cầu và kết quả`)}</summary>
            <ol className="mt-3 space-y-3">
              {group.items.map(item => (
                <li key={item.caseId} className="rounded border border-line p-3 space-y-2 break-words">
                  <p>{t(item.text)}</p>
                  <p className="text-sm">
                    {item.result ? <strong className={item.result.pass ? "text-good" : "text-bad"}>{t(item.result.pass ? "PASS" : "FAIL")}</strong> : <strong>{t("Chưa chạy")}</strong>}
                    {t(" · ")}{t("Kỳ vọng: ")}{t(item.expected ?? "Chưa xác định")}{t(" · Thực tế: ")}{t(item.result ? item.result.cache?.actual ?? "Chưa có kết quả cache" : "Chưa chạy")}
                  </p>
                  {item.result?.error && <p className="text-bad">{t(item.result.error)}</p>}
                  {item.result && <details className="text-sm">
                    <summary>{t("Chi tiết kiểm tra")}</summary>
                    <p>{t("Mã ca: ")}{item.caseId} · {new Date(item.result.timestamp).toLocaleString(t.locale)}</p>
                    {item.result.cache && <>
                      <p>{t("Chủ đề nhận diện: ")}{t(item.result.cache.topic ?? "Không thuộc FAQ dùng chung")}</p>
                      {item.result.cache.lexicalSimilarity !== undefined && <p>{t("Trùng từ: ")}{Math.round(item.result.cache.lexicalSimilarity * 100)}{t("% · không phải độ tin cậy AI.")}</p>}
                      <ul>{item.result.cache.checks.map(check => <li key={check}>{t(check)}</li>)}</ul>
                    </>}
                    {item.result.actual && <>
                      <p>Policy: {t(item.result.actual.action)} · {t(item.result.actual.bucket)} · {t(item.result.actual.ruleIds.join(", "))}</p>
                      <p>{t(item.result.actual.adminReason)}</p>
                    </>}
                  </details>}
                </li>
              ))}
            </ol>
          </details>
        </Card>
      ))}
    </section>
  );
}
