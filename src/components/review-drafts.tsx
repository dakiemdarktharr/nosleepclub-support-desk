"use client";
import { useT } from "@/lib/i18n";
import { useEffect, useState } from "react";
import { browserApi } from "@/lib/browser-api";
import type { ReviewDrafts as Drafts } from "@/services/review-drafts";
import { Button } from "./ui";
export function ReviewDrafts({ id, version, onChoose, disabled = false }: { id: string; version: number; onChoose: (text: string) => void; disabled?: boolean }) {
  const t = useT();
  const [drafts, setDrafts] = useState<Drafts | null>(null);
  const [busy, setBusy] = useState(true), [error, setError] = useState("");
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    let active = true;
    setBusy(true); setError(""); setDrafts(null);
    void browserApi<Drafts>(`/api/review/${id}/drafts`, { version })
      .then(result => { if (active) setDrafts(result); })
      .catch(cause => { if (active) setError((cause as Error).message); })
      .finally(() => { if (active) setBusy(false); });
    return () => { active = false; };
  }, [id, version, retry]);
  return <section className="review-drafts it-surface it-intake" aria-label={t("Gợi ý cách xử lý")} aria-busy={busy}>
    <h2>{t("Gợi ý cách xử lý")}</h2>
    {busy && <p role="status">{t("Đang soạn 2 gợi ý xử lý…")}</p>}
    {error && <div><p role="alert">{t(error)}</p><Button variant="quiet" onClick={() => setRetry(value => value + 1)}>{t("Thử tải gợi ý lại")}</Button></div>}
    {drafts && <div aria-live="polite">
      <p className="it-field-hint">{t(drafts.source === "openai" ? "Gợi ý từ AI" : drafts.source === "mock" ? "Gợi ý mô phỏng" : "Mẫu hướng dẫn dự phòng")}</p>
      {drafts.options.map((text, i) => <button type="button" disabled={disabled} className="review-draft-option" key={i} onClick={() => onChoose(t(text))}><strong>{t("Gợi ý xử lý ")}{i + 1}</strong><span className="line-clamp-3">{t(text)}</span></button>)}
    </div>}
  </section>;
}
