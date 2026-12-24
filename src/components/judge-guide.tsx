"use client";

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { guideStages, type GuideRole } from "@/domain/judge-guide";
import { useT } from "@/lib/i18n";
import { useRouter } from "next/navigation";

type Position = { left: number; top: number; width: number; height: number };
type Guide = { stage: string; index: number };
const waitingStages = ["sender-form", "sender-preview", "reviewer-list"];

/** An optional tour. It never opens by itself: Help starts it with "Show me around". */
export function JudgeGuide({ children }: { children: ReactNode }) {
  const t = useT();
  const router = useRouter();
  const content = useRef<HTMLDivElement>(null);
  const seen = useRef(new Set<string>());
  const activeRole = useRef<GuideRole | null>(null);
  const lastStage = useRef("");
  const lastTarget = useRef("");
  const [touring, setTouring] = useState(false);
  const [guide, setGuide] = useState<Guide | null>(null);
  const [position, setPosition] = useState<Position | null>(null);
  const [viewport, setViewport] = useState({ width: 0, height: 0, headerBottom: 0 });

  const remember = useCallback((key: string) => {
    seen.current.add(key);
  }, []);

  useEffect(() => {
    const open = () => {
      seen.current.clear();
      activeRole.current = null;
      lastStage.current = "";
      setTouring(true);
      router.push("/send-help");
    };
    window.addEventListener("vng-open-guide", open);
    return () => window.removeEventListener("vng-open-guide", open);
  }, [router]);

  // Stages are declared by the rendered page, including asynchronous detail pages.
  // Mark a role on entry: returning from Home never restarts an abandoned tour.
  useEffect(() => {
    if (!touring || !content.current) return;
    const inspect = () => {
      // Suspense temporarily replaces the stage. Keep the active role until the
      // destination arrives, otherwise its already-seen flag ends the tour.
      if (Array.from(content.current?.querySelectorAll<HTMLElement>("[data-guide-loading]") ?? []).some(element => element.getClientRects().length > 0)) return;
      const stage = content.current?.querySelector<HTMLElement>("[data-guide-stage]")?.dataset.guideStage ?? "";
      const definition = guideStages[stage];
      if (!definition) {
        activeRole.current = null;
        lastStage.current = "";
        setGuide(null);
        return;
      }
      if (activeRole.current !== definition.role) {
        if (seen.current.has(definition.role)) { setGuide(null); return; }
        remember(definition.role);
        activeRole.current = definition.role;
        lastStage.current = "";
      }
      if (lastStage.current !== stage) {
        lastStage.current = stage;
        setGuide({ stage, index: 0 });
      }
    };
    inspect();
    const observer = new MutationObserver(inspect);
    observer.observe(content.current, { childList: true, subtree: true, attributes: true, attributeFilter: ["data-guide-stage"] });
    return () => observer.disconnect();
  }, [touring, remember]);

  const finish = useCallback(() => {
    activeRole.current = null;
    setTouring(false);
    setGuide(null);
  }, []);
  const next = useCallback(() => {
    if (!guide) return;
    const steps = guideStages[guide.stage].steps;
    if (guide.index + 1 < steps.length) setGuide({ ...guide, index: guide.index + 1 });
    else if (!waitingStages.includes(guide.stage)) finish();
  }, [guide, finish]);

  useEffect(() => {
    if (!guide || !content.current) { setPosition(null); return; }
    let frame = 0;
    const steps = guideStages[guide.stage].steps;
    const measure = () => {
      const index = steps.findIndex((step, index) => {
        if (index < guide.index) return false;
        const target = content.current?.querySelector<HTMLElement>(`[data-guide="${step.target}"]`);
        return target && target.getClientRects().length > 0;
      });
      if (index < 0) { setPosition(null); return; }
      if (index !== guide.index) { setGuide({ ...guide, index }); return; }
      const target = content.current!.querySelector<HTMLElement>(`[data-guide="${steps[index].target}"]`)!;
      const identity = `${guide.stage}:${index}`;
      if (lastTarget.current !== identity) {
        lastTarget.current = identity;
        target.scrollIntoView({ block: "center", behavior: "auto" });
      }
      const rect = target.getBoundingClientRect();
      const value = { left: rect.left, top: rect.top, width: rect.width, height: rect.height };
      setPosition((previous) => JSON.stringify(previous) === JSON.stringify(value) ? previous : value);
      const headerBottom = Math.max(0, content.current?.querySelector<HTMLElement>(".site-header")?.getBoundingClientRect().bottom ?? 0);
      setViewport((previous) => previous.width === innerWidth && previous.height === innerHeight && previous.headerBottom === headerBottom
        ? previous : { width: innerWidth, height: innerHeight, headerBottom });
    };
    const schedule = () => { cancelAnimationFrame(frame); frame = requestAnimationFrame(measure); };
    const advance = (event: Event) => {
      const step = steps[guide.index];
      if (event.type !== step.advanceOn || !(event.target instanceof Element)) return;
      if (event instanceof MouseEvent && event.button !== 0) return;
      if (!event.target.closest(`[data-guide="${step.target}"]`)) return;
      if (event.type === "click" && !event.target.closest("button, a, summary")) return;
      if (event.target.closest(":disabled")) return;
      if (event.type === "change" && event.target instanceof HTMLSelectElement &&
          event.target.required && !event.target.value) return;
      if (event.type === "input") {
        if (!(event.target instanceof HTMLTextAreaElement || event.target instanceof HTMLInputElement)) return;
        if (event.target.value.trim().length < (step.target === "reviewer-reason" ? 8 : 2)) return;
      }
      next();
    };
    schedule();
    const observer = new MutationObserver(schedule);
    observer.observe(content.current, { subtree: true, childList: true, attributes: true });
    const resize = new ResizeObserver(schedule);
    resize.observe(content.current);
    const header = content.current.querySelector<HTMLElement>(".site-header");
    if (header) resize.observe(header);
    window.addEventListener("resize", schedule);
    window.addEventListener("scroll", schedule, true);
    // Capture before React disables a submitted form for its pending request.
    for (const event of ["click", "input", "change"]) document.addEventListener(event, advance, true);
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      resize.disconnect();
      window.removeEventListener("resize", schedule);
      window.removeEventListener("scroll", schedule, true);
      for (const event of ["click", "input", "change"]) document.removeEventListener(event, advance, true);
    };
  }, [guide, next]);

  const step = guide && guideStages[guide.stage].steps[guide.index];
  // On narrow screens reserve space for the bottom tip so native scrolling can
  // reveal *any* control, including history links outside the current tour step.
  const mobileTipSpace = guide && viewport.width > 0 && viewport.width <= 760 ? viewport.height * 0.4 + 24 : 0;
  useEffect(() => {
    if (!mobileTipSpace) return;
    const root = document.documentElement;
    const previous = root.style.scrollPaddingBottom;
    root.style.scrollPaddingBottom = `${mobileTipSpace}px`;
    return () => { root.style.scrollPaddingBottom = previous; };
  }, [mobileTipSpace]);
  const dockTop = position && viewport.width > 760 ? position.top + Math.min(position.height, 200) / 2 > viewport.height / 2 : false;
  const tipLeft = position ? Math.max(12, Math.min(position.left, viewport.width - 332)) : 12;
  // Keep navigation reachable while the tour is open, including a wrapped mobile header.
  const tipTop = viewport.headerBottom + 12;
  const tipMaxHeight = Math.max(0, Math.min(viewport.height * 0.4, viewport.height - tipTop - 12));
  const last = guide ? guide.index === guideStages[guide.stage].steps.length - 1 : false;

  return (
    <>
      <div ref={content} style={mobileTipSpace ? { paddingBottom: mobileTipSpace } : undefined}>{children}</div>
      {touring && guide && step && position && (
        <div className="guide-overlay">
          <div className="guide-target-ring" style={{ left: position.left - 4, top: position.top - 4, width: position.width + 8, height: position.height + 8 }} />
          <aside className="guide-tip" role="region" aria-label={t("Hướng dẫn thao tác")} style={{ left: tipLeft, maxHeight: tipMaxHeight, ...(dockTop ? { top: tipTop } : { bottom: 12 }) }}>
            <div aria-live="polite"><h3>{t(step.title)}</h3><p>{t(step.text)}</p></div>
            <div className="guide-tip-actions">
              {(!last || !waitingStages.includes(guide.stage)) && <button className="button primary" onClick={next}>{t(last ? "Hoàn tất hướng dẫn" : "Tiếp theo")}</button>}
              <button className="guide-skip" onClick={finish}>{t("Bỏ qua hướng dẫn")}</button>
            </div>
          </aside>
        </div>
      )}
    </>
  );
}
