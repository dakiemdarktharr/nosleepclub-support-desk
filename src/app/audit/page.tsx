"use client";
import { withStaffScope } from "@/components/data-scope-note";
import { useT } from "@/lib/i18n";
import { ContentSkeleton } from "@/components/loading-feedback";
import { useCallback, useEffect, useRef, useState } from "react";
import type { AuditEvent, ResultPage } from "@/domain/contracts";
import { browserApi } from "@/lib/browser-api";
import { Alert, Button, Card, Input } from "@/components/ui";
import { AuditTimeline } from "@/components/support-history";
import { StaffWorkspace } from "@/components/staff-workspace";
function AuditPage() {
  const t = useT();
  const sequence = useRef(0),
    [events, setEvents] = useState<AuditEvent[]>([]),
    [query, setQuery] = useState(""),
    [employeeId, setEmployeeId] = useState(""),
    [origin, setOrigin] = useState("support"),
    [error, setError] = useState(""),
    [metricsError, setMetricsError] = useState(""),
    [pending, setPending] = useState(true),
    [cursor, setCursor] = useState<string | null>(null),
    [total, setTotal] = useState(0);
  const [metrics, setMetrics] = useState<{
    total: number;
    resolvedFeedback: number;
    handoffs: number;
    modelFailures: number;
    pendingReview: number;
  } | null>(null);
  const load = useCallback(
    async (next: string | null = null) => {
      const current = ++sequence.current;
      setPending(true);
      setError("");
      if (!next) {
        setEvents([]);
        setCursor(null);
        setTotal(0);
      }
      try {
        const params = new URLSearchParams({
          view: "page",
          q: query,
          origin,
          limit: "30",
          ...(employeeId.trim() ? { employeeId: employeeId.trim() } : {}),
          ...(next ? { cursor: next } : {}),
        });
        const page = await browserApi<ResultPage<AuditEvent>>(
          `/api/support/events?${params}`,
        );
        if (current === sequence.current) {
          setEvents((previous) =>
            next ? [...previous, ...page.items] : page.items,
          );
          setCursor(page.nextCursor);
          setTotal(page.total);
          setError("");
        }
      } catch (e) {
        if (current === sequence.current)
          setError(e instanceof Error ? e.message : "Không tải được lịch sử.");
      } finally {
        if (current === sequence.current) setPending(false);
      }
    },
    [query, employeeId, origin],
  );
  useEffect(() => {
    const tracker = sequence;
    // A cursor belongs to its original filter. Clear it before the debounce so
    // a new filter cannot append a later page onto results from the old one.
    setPending(true);
    setEvents([]);
    setCursor(null);
    setTotal(0);
    setError("");
    const timer = setTimeout(() => void load(), 250);
    return () => {
      clearTimeout(timer);
      tracker.current++;
    };
  }, [load]);
  useEffect(() => {
    void browserApi<typeof metrics>("/api/support/metrics")
      .then(setMetrics)
      .catch(() => setMetricsError("Không tải được số liệu."));
  }, []);
  return (
    <StaffWorkspace active="audit">
      <main className="it-content space-y-6">
        <header className="it-page-heading">
          <div>
            <h1>{t("Lịch sử xử lý")}</h1>
          </div>
        </header>
        {metrics && (
          <Card>
            <dl className="audit-metrics" aria-label={t("Tổng quan hồ sơ demo")}>
              {[
                ["Tổng hồ sơ", metrics.total], ["Đã tự giải quyết", metrics.resolvedFeedback],
                ["Chuyển người", metrics.handoffs], ["Lỗi trợ lý", metrics.modelFailures],
                ["Chờ xử lý", metrics.pendingReview],
              ].map(([label, count]) => <div key={label}><dt>{t(String(label))}</dt><dd>{count}</dd></div>)}
            </dl>
          </Card>
        )}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void load();
          }}
          className="audit-filters"
        >
          <label>{t("Nội dung hoặc mã yêu cầu")}<Input
              maxLength={200}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t("Ví dụ: VPN hoặc HT-AB12CD34")}
            />
          </label>
          <label>{t("Mã nhân viên")}<Input
              maxLength={32}
              value={employeeId}
              onChange={(e) => setEmployeeId(e.target.value)}
              placeholder={t("Nhập mã nhân viên")}
            />
          </label>
          <label>{t("Nguồn dữ liệu")}<select value={origin} onChange={(e) => setOrigin(e.target.value)}>
              <option value="support">{t("Người dùng gửi")}</option>
              <option value="verify">{t("Case Verify")}</option>
              <option value="all">{t("Tất cả")}</option>
            </select>
          </label>
          <Button disabled={pending}>{t("Lọc / tải lại")}</Button>
        </form>
        {metricsError && <Alert tone="error">{t(metricsError)}</Alert>}
        {error && <Alert tone="error">{t(error)}</Alert>}
        <Card aria-busy={pending}>
          <p role="status">
            {t(pending ? "Đang tải lịch sử…" : `${events.length}/${total} sự kiện`)}
          </p>
          {pending && !events.length && <div aria-hidden="true"><ContentSkeleton compact /></div>}
          {events.length ? (
            <div
              className="it-contained-scroll"
              role="region"
              aria-label={t("Danh sách sự kiện xử lý")}
              tabIndex={0}
            >
              <AuditTimeline events={events} />
            </div>
          ) : (
            !pending && !error && <p>{t("Chưa có sự kiện phù hợp.")}</p>
          )}
          {cursor && (
            <Button
              disabled={pending}
              variant="secondary"
              onClick={() => void load(cursor)}
            >{t("Tải thêm lịch sử")}</Button>
          )}
        </Card>
      </main>
    </StaffWorkspace>
  );
}

export default withStaffScope(AuditPage);
