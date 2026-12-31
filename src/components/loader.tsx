"use client";
import { useEffect, useState, useSyncExternalStore } from "react";
import { usePick } from "@/lib/i18n";
import { exchangeStore } from "./exchange/store";

export const visitedKey = "vng-visited";
/** First visit only: covers the home page while the 3D board is prepared, for 1.8 to 4 seconds. */
export function Loader() {
  const pick = usePick();
  const ready = useSyncExternalStore(exchangeStore.subscribe, () => exchangeStore.get().ready || exchangeStore.get().flat, () => false);
  const [state, setState] = useState<"wait" | "leave" | "gone">("wait"), [elapsed, setElapsed] = useState(false);
  useEffect(() => {
    if ("visited" in document.documentElement.dataset) { setState("gone"); return; }
    const page = document.getElementById("site");
    page?.setAttribute("inert", "");
    const soon = window.setTimeout(() => setElapsed(true), 1800);
    const late = window.setTimeout(() => setState("leave"), 4000);
    return () => { window.clearTimeout(soon); window.clearTimeout(late); page?.removeAttribute("inert"); };
  }, []);
  useEffect(() => { if (ready && elapsed) setState((now) => (now === "wait" ? "leave" : now)); }, [ready, elapsed]);
  useEffect(() => {
    if (state !== "leave") return;
    document.getElementById("site")?.removeAttribute("inert");
    try { window.sessionStorage.setItem(visitedKey, "1"); } catch { /* It may show again on reload. */ }
    const done = window.setTimeout(() => setState("gone"), 620);
    return () => window.clearTimeout(done);
  }, [state]);
  useEffect(() => {
    // Coming back to the home page from another page is not a first visit.
    if (state === "gone") document.documentElement.dataset.visited = "";
  }, [state]);
  if (state === "gone") return null;
  return <div className="loader" data-state={state} role="status">
    <span className="sr-only">{pick("Connecting", "Đang kết nối")}</span>
    <div className="loader-line" aria-hidden="true"><i className="loader-socket" /><span className="loader-plug"><i className="loader-cord" /><i className="loader-sleeve" /><i className="loader-pin" /><i className="loader-grip" /><i className="loader-collar" /></span></div>
  </div>;
}
