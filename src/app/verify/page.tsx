"use client";
import { useReviewFilterKey, withStaffScope } from "@/components/data-scope-note";
import { useT } from "@/lib/i18n";
import type { VerifyRun } from "@/domain/verification";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { supportVerifyCases, verifyPersistence, judgePackIds } from "@/lib/support-verify";
import { Alert, Button, Card, Textarea } from "@/components/ui";
import { browserApi, judgeHeader } from "@/lib/browser-api";
import type { SupportRequest } from "@/domain/contracts";
import { SupportResult } from "@/components/support-result";
import { EmployeeIdentityFields } from "@/components/employee-identity-fields";
import { employeeIdentityError } from "@/domain/employee-identity";
import { StaffWorkspace } from "@/components/staff-workspace";
import { VerifyProgress } from "@/components/verify-progress";
import { AiPending } from "@/components/loading-feedback";
import { cachePackId, cachePackName, cacheVerificationCases } from "@/domain/cache-verification";
import { CacheGroupResults } from "@/components/cache-group-results";
import { divisionLabels } from "@/domain/support-divisions";

function VerifyPage() {
  const t = useT();
  const filterKey = useReviewFilterKey();
  const router = useRouter();
  const [pack, setPack] = useState("de-a-v3"),
    [running, setRunning] = useState(false);
  const [readback, setReadback] = useState("");
  const [judging, setJudging] = useState(false);
  const [identity, setIdentity] = useState<Record<string, string>>({});
  const [judge, setJudge] = useState(""),
    [judged, setJudged] = useState<SupportRequest | null>(null),
    [error, setError] = useState("");
  const cases = supportVerifyCases.filter((item) => item.pack === pack);
  const [currentRun, setCurrentRun] = useState<VerifyRun | null>(null);
  const [history, setHistory] = useState<
    Array<{
      id: string;
      pack: string;
      status: string;
      completed: number;
      total: number;
    }>
  >([]);
  const stop = useRef(false);
  // A run started here must not go on, or change the address, after the page was left.
  const onPage = useRef(true);
  const judgeAttempt = useRef({ content: "", key: "" });
  useEffect(() => {
    onPage.current = true;
    return () => { onPage.current = false; stop.current = true; };
  }, []);
  const activeOperation = useRef(false);
  const loadingRun = useRef(false);
  const loadSequence = useRef(0);
  const [loading, setLoading] = useState(false);
  const busy = running || loading;
  const results = currentRun?.results ?? [];
  const cacheRun = currentRun?.pack === cachePackId ? currentRun : null;
  function exposeQueue() {
    try {
      sessionStorage.setItem(filterKey, JSON.stringify({ filter: "all", origin: "all", queue: "all", search: "", employeeId: "" }));
    } catch { /* The queue link also sets its own filters when storage is unavailable. */ }
  }
  async function openCacheRequests() {
    if (!cacheRun || activeOperation.current || loadingRun.current) return;
    activeOperation.current = true;
    setLoading(true);
    setError("");
    let row = cacheRun;
    try {
      for (const result of cacheRun.results.filter(item => !item.requestId)) {
        row = await browserApi<VerifyRun>(`/api/support/verify-runs/${row.id}/cases`, { caseId: result.caseId });
        if (!onPage.current) return;
        setCurrentRun(row);
      }
      exposeQueue();
      router.push(`/review?verifyRunId=${row.id}`);
    } catch (error) {
      setError(error instanceof Error ? error.message : "Không mở được yêu cầu. Vui lòng thử lại.");
    } finally {
      activeOperation.current = false;
      setLoading(false);
    }
  }
  async function loadRun(id: string) {
    const sequence = ++loadSequence.current;
    loadingRun.current = true;
    setLoading(true);
    try {
      const row = await browserApi<VerifyRun>(`/api/support/verify-runs/${id}`);
      if (sequence !== loadSequence.current || !onPage.current) return;
      setCurrentRun(row);
      setPack(judgePackIds.includes(row.pack) ? row.pack : "de-a-v3");
      window.history.replaceState(null, "", `/verify?run=${id}`);
    } catch {
      if (sequence === loadSequence.current) setError("Không tải được lần kiểm thử.");
    } finally {
      if (sequence === loadSequence.current) {
        loadingRun.current = false;
        setLoading(false);
      }
    }
  }
  useEffect(() => {
    void browserApi<typeof history>("/api/support/verify-runs")
      .then(setHistory)
      .catch(() => setError("Không tải được lịch sử Verify."));
    const id = new URLSearchParams(window.location.search).get("run");
    if (id) void loadRun(id);
  }, []);
  async function run(resume = false) {
    if (activeOperation.current || loadingRun.current) return;
    activeOperation.current = true;
    setRunning(true);
    setError("");
    stop.current = false;
    if (!resume) setCurrentRun(null);
    let row: VerifyRun | null = null;
    try {
      row =
        resume && currentRun
          ? await browserApi<VerifyRun>(
              `/api/support/verify-runs/${currentRun.id}`,
              { action: "resume" },
            )
          : await browserApi<VerifyRun>("/api/support/verify-runs", { pack });
      if (!onPage.current) return;
      setCurrentRun(row);
      window.history.replaceState(null, "", `/verify?run=${row.id}`);
      for (const entry of row.cases) {
        if (stop.current) break;
        if (row.results.some((result) => result.caseId === entry.caseId))
          continue;
        row = await browserApi<VerifyRun>(
          `/api/support/verify-runs/${row.id}/cases`,
          { caseId: entry.caseId },
        );
        if (!onPage.current) return;
        setCurrentRun(row);
        if (row.pack === cachePackId) exposeQueue();
      }
    } catch (error) {
      setError(
        error instanceof Error
          ? error.message
          : "Không thể tiếp tục Verify. Kết quả đã chạy vẫn được lưu; dùng Tiếp tục.",
      );
    } finally {
      // Keep pack selection locked until the final persisted readback completes.
      if (row && onPage.current) await loadRun(row.id);
      activeOperation.current = false;
      setRunning(false);
      if (onPage.current) void browserApi<typeof history>("/api/support/verify-runs")
        .then(setHistory)
        .catch(() => setError("Không tải được lịch sử Verify."));
    }
  }
  async function stopRun() {
    stop.current = true;
    try {
      if (currentRun)
        setCurrentRun(
          await browserApi<VerifyRun>(
            `/api/support/verify-runs/${currentRun.id}`,
            { action: "stop" },
          ),
        );
    } catch {
      setError(
        "Không lưu được trạng thái dừng. Lần chạy trên trang đã dừng; tải lại để kiểm tra.",
      );
    }
  }
  async function runJudge() {
    if (activeOperation.current || loadingRun.current) return;
    const identityError = employeeIdentityError(identity);
    if (identityError) {
      setError(identityError);
      return;
    }
    // The same text sent again after a lost reply is the same request, not a second ticket.
    const content = JSON.stringify([judge, identity]);
    if (judgeAttempt.current.content !== content) judgeAttempt.current = { content, key: crypto.randomUUID() };
    activeOperation.current = true;
    setJudging(true);
    setRunning(true);
    setError("");
    setJudged(null);
    setReadback("");
    try {
      const row = await browserApi<SupportRequest>("/api/support/requests", {
        rawText: judge,
        fields: identity,
        confirmed: true,
        idempotencyKey: judgeAttempt.current.key,
      }, { [judgeHeader]: "1" });
      setJudged(row);
      setReadback("Đang kiểm tra…");
      try {
        const persistence = await verifyPersistence(row);
        setReadback(
          `${persistence.pass ? "PASS" : "FAIL"}: ${persistence.checks.join(" · ")}`,
        );
      } catch (error) {
        setReadback("Chưa xác minh: không đọc lại được hồ sơ qua API.");
        throw error;
      }
      judgeAttempt.current = { content: "", key: "" };
      setJudge(current => current === judge ? "" : current);
    } catch (error) {
      setError(error instanceof Error ? error.message : "API error");
    } finally {
      activeOperation.current = false;
      setJudging(false);
      setRunning(false);
    }
  }
  return (
    <StaffWorkspace active="verify">
      <main className="it-content space-y-6">
        <header className="it-page-heading">
          <div>
            <h1>{t("Kiểm thử")}</h1>
          </div>
        </header>
        <fieldset disabled={busy} className="flex flex-wrap items-end gap-3">
          <label>{t("Bộ kiểm thử")}<select
              className="mt-1 block max-w-full rounded border p-3"
              value={pack}
              onChange={(event) => {
                setPack(event.target.value);
                setCurrentRun(null);
              }}
            >
              <option value="de-a-v3">{t("Đề A — 5 trường hợp (3 tự động / 2 chuyển tiếp)")}</option>
              <option value="submission-4">{t("Bộ kiểm thử chung — 4 trường hợp")}</option>
              <option value="judge-15">{t("Bộ dữ liệu kiểm thử — 15 tình huống")}</option>
              <option value={cachePackId}>{t(cachePackName)}</option>
              <option value="support-desk-expansion">Support Desk expansion — IT / Commercial / HR</option>
            </select>
          </label>
          <Button onClick={() => void run(false)}>{t("Chạy toàn bộ test (")}{cases.length})
          </Button>
        </fieldset>
        {pack === cachePackId && <Card>
          <h2 className="text-xl font-bold">{t(cachePackName)}</h2>
          <details className="mt-3">
            <summary>{t("Xem 42 câu và kỳ vọng")}</summary>
            <ul className="space-y-2 mt-2">
              {cacheVerificationCases.map(item => <li key={item.id}>
                <strong>{t(item.group)} · {t(item.expected)}</strong>: {item.rawText}
                <p className="text-sm text-muted">{t(item.reason)}</p>
              </li>)}
            </ul>
          </details>
        </Card>}
        {!judging && (busy || currentRun) && <VerifyProgress
          completed={results.length} total={currentRun?.cases.length ?? cases.length}
          pending={running} loading={loading} starting={running && !currentRun} />}
        {currentRun && (
          <Card>
            <h2>{t("Lần kiểm thử ")}{currentRun.id.slice(0, 8)}</h2>
            <p>{t("Bắt đầu: ")}{new Date(currentRun.createdAt).toLocaleString(t.locale)} ·{t(" ")}
              {t(currentRun.status)}
            </p>
            <div className="flex flex-wrap items-center gap-3 my-3">
            <Link
              className="text-accent underline"
              href={`/verify?run=${currentRun.id}`}
            >{t("Liên kết kết quả đã lưu")}</Link>
            {cacheRun && cacheRun.results.length > 0 && <Button disabled={busy} onClick={() => void openCacheRequests()}>{t("Xem yêu cầu cần xử lý")}</Button>}
            {running && !judging ? (
              <Button variant="danger" onClick={() => void stopRun()}>{t("Dừng sau case hiện tại")}</Button>
            ) : (
              currentRun.status !== "COMPLETE" && judgePackIds.includes(currentRun.pack) && (
                <Button disabled={busy} onClick={() => void run(true)}>{t("Tiếp tục lần kiểm thử")}</Button>
              )
            )}
            </div>
            <p className="text-sm">{t("Có thể rời trang rồi mở lại liên kết này. Khi bị giới hạn tốc độ, chờ một phút và bấm Tiếp tục.")}</p>
          </Card>
        )}
        {!!history.length && (
          <details>
            <summary>{t("Lịch sử kiểm thử gần đây")}</summary>
            <ul>
              {history.filter((row) => judgePackIds.includes(row.pack)).map((row) => (
                <li key={row.id}>
                  <button
                    className="text-accent underline"
                    disabled={busy}
                    onClick={() => void loadRun(row.id)}
                  >
                    {t(row.pack === cachePackId ? cachePackName : row.pack)} · {row.completed}/{row.total} ·{t(" ")}
                    {row.id.slice(0, 8)}
                  </button>
                </li>
              ))}
            </ul>
          </details>
        )}
        <p role="status">
          {t(loading ? "Đang tải kết quả đã lưu… " : "")}
          {t(running ? "Đang chạy… " : "")}
          {results.length}/{currentRun?.cases.length ?? cases.length} · Pass:{t(" ")}
          {results.filter((result) => result.pass).length} · Fail:{t(" ")}
          {results.filter((result) => !result.pass).length}
        </p>
        {error && <Alert tone="error">{t(error)}</Alert>}
        {cacheRun && <CacheGroupResults run={cacheRun} />}
        {!cacheRun && !!results.length && (
          <div
            className="overflow-x-auto"
            tabIndex={0}
            aria-label={t("Bảng kết quả Verify")}
          >
            <table className="w-full text-left text-sm">
              <caption>{t("Kết quả của lần kiểm thử đã lưu")}</caption>
              <thead>
                <tr>
                  {[
                    "Case",
                    "Kỳ vọng",
                    "Thực tế",
                    "Kết quả",
                    "Thời điểm",
                    "Quy tắc",
                  ].map((text) => (
                    <th className="p-2 border-b" key={text}>
                      {t(text)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {results.map((result) => (
                  <tr key={result.caseId}>
                    <td className="p-2">{result.caseId}</td>
                    <td className="p-2">{t(result.expected.action)}</td>
                    <td className="p-2">{t(result.cache?.actual ?? result.actual?.action ?? "ERROR")}</td>
                    <td className="p-2">{t(result.pass ? "PASS" : "FAIL")}</td>
                    <td className="p-2 whitespace-nowrap">
                      {new Date(result.timestamp).toLocaleTimeString(t.locale)}
                    </td>
                    <td className="p-2">
                      {t(result.actual?.ruleIds.join(", ") ?? "—")}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <div className="space-y-3">
          {!cacheRun && results.map((result) => (
            <Card key={result.caseId}>
              <div className="flex flex-wrap justify-between gap-2">
                <h2 className="font-bold">{result.caseId}</h2>
                <strong
                  className={result.pass ? "text-good" : "text-bad"}
                >
                  {t(result.pass ? "PASS" : "FAIL")}
                </strong>
              </div>
              <p>{t("Tình huống: ")}{t(supportVerifyCases.find((item) => item.id === result.caseId)?.rawText ?? "Xem input trong hồ sơ đã lưu.")}
              </p>
              <p className="text-sm text-muted">{t(result.timestamp)}</p>
              {result.cache && <div className="rounded border p-3 space-y-1">
                <p>{t("Nhóm: ")}{t(result.cache.group)}</p>
                <p>{t("Cache kỳ vọng: ")}{t(result.cache.expected)}{t(" · thực tế: ")}{t(result.cache.actual)}</p>
                <p>{t("Chủ đề nhận diện: ")}{t(result.cache.topic ?? "Không thuộc FAQ dùng chung")}{t(" · câu mồi: ")}{result.cache.seeds}</p>
                {result.cache.lexicalSimilarity !== undefined && <p>{t("Trùng từ: ")}{Math.round(result.cache.lexicalSimilarity * 100)}{t("%. Ghép cache theo cùng đối tượng và triệu chứng; số này không phải độ tin cậy AI.")}</p>}
                <p>{t(result.cache.checks.join(" · "))}</p>
              </div>}
              <p>
                Expected: {t(result.expected.action)} · {t(result.expected.bucket)}{t(" ")}
                {t(result.expected.rule && `· ${result.expected.rule}`)}
              </p>
              <p>
                Actual: {t(result.actual?.action ?? "ERROR")} ·{t(" ")}
                {t(result.actual?.bucket)}
              </p>
              <p>Rule IDs: {t(result.actual?.ruleIds.join(", ") ?? "—")}</p>
              {result.response && <p>{t("Kiểm tra phản hồi: ")}{t(result.response.checks.join(" · "))}</p>}
              {result.actual && <>
                <p>{t("Ban tiếp nhận: ")}{t(result.actual.division ? divisionLabels[result.actual.division] : "Chưa xác định")}{t(result.expected.division && ` · kỳ vọng: ${divisionLabels[result.expected.division]}`)}</p>
                <p>Policy: {result.actual.policyVersion}</p>
                <details>
                  <summary>{t("Bằng chứng quyết định")}</summary>
                  <ul className="list-disc pl-5">{result.actual.safeEvidence.map((quote, index) => <li className="break-words" key={index}>{t(quote)}</li>)}</ul>
                </details>
              </>}
              <p>{t(result.actual?.adminReason ?? result.error)}</p>
              {!result.cache && <p>{t("Kiểm tra lưu trữ:")}{t(" ")}
                {t(result.persistence?.checks.join(" · ") ?? result.error)}
              </p>}
              <ul>
                {[
                  ...(result.actual?.questions ?? []),
                  ...(result.actual?.reviewerQuestions ?? []),
                ].map((question) => (
                  <li key={question}>{t(question)}</li>
                ))}
              </ul>
              {supportVerifyCases.find((item) => item.id === result.caseId)
                ?.fault && (
                <p className="text-sm">{t("Fault injection của adapter model (mô phỏng lỗi, không phải mất kết nối thật).")}</p>
              )}
              {result.requestId && (
                <Link
                  className="text-accent underline"
                  href={`/requests/${result.requestId}`}
                >{t("Mở request / audit")}</Link>
              )}
            </Card>
          ))}
        </div>
        <Card>
          <h2 className="mb-3 text-xl font-bold">{t("Judge input mới")}</h2>
          <p className="mb-3 text-sm">{t("Nhập một yêu cầu chưa có trong fixture. Kết quả lưu thành hồ sơ demo để kiểm tra reviewer và audit.")}</p>
          <form
            noValidate
            onSubmit={(event) => {
              event.preventDefault();
              void runJudge();
            }}
            className="space-y-3"
          >
            <fieldset disabled={busy}>
              <EmployeeIdentityFields fields={identity} onChange={setIdentity} />
            </fieldset>
            <label className="block">{t("Yêu cầu tự do")}<Textarea
                value={judge}
                onChange={(event) => setJudge(event.target.value)}
                maxLength={6000}
                required
              />
            </label>
            <Button disabled={busy || !judge.trim()}>{t("Đánh giá input mới")}</Button>
          </form>
          {judging && <AiPending message={t("Đang kiểm tra tình huống mới và đọc lại hồ sơ…")} />}
          {judged?.decision && judged.canonical && (
            <div className="mt-4 space-y-3">
              <p>{t("Kiểm tra lưu trữ: ")}{t(readback)}</p>
              <SupportResult
                decision={judged.decision}
                canonical={judged.canonical}
                audience="reviewer"
              />
              <Link
                className="text-accent underline"
                href={`/requests/${judged.id}`}
              >{t("Xem hướng dẫn / chuyển admin")}</Link>
            </div>
          )}
        </Card>
      </main>
    </StaffWorkspace>
  );
}

export default withStaffScope(VerifyPage);
