"use client";
import Image from "next/image";
import { useEffect, useRef, type KeyboardEvent, type PointerEvent, type ReactNode } from "react";
import { usePick } from "@/lib/i18n";
import { cx } from "@/components/ui";
import { exchangeStore, lines, plugDrag, type Line } from "./store";

export function useLineLabels(): Record<Line, string> {
  const pick = usePick();
  return {
    IT: "IT",
    COMMERCIAL: pick("Commercial", "Thương mại"),
    HR: pick("HR", "Nhân sự"),
    PERSON: pick("A person", "Người duyệt"),
  };
}

/** The switchboard's text and controls. The 3D board is drawn underneath from the same box. */
export function ExchangeBoard({ line, onPick, tabsFor, count = 4, sticky, children }: {
  line: Line | null;
  onPick?: (line: Line) => void;
  /** Turns the sockets into tabs for the panel with this id. */
  tabsFor?: string;
  count?: 3 | 4;
  sticky?: boolean;
  children?: ReactNode;
}) {
  const labels = useLineLabels(), pick = usePick();
  const board = useRef<HTMLDivElement>(null), dragged = useRef(false);
  const shown = lines.slice(0, count);
  useEffect(() => { exchangeStore.set({ line }); }, [line]);
  useEffect(() => () => exchangeStore.set({ line: null }), []);

  function grab(event: PointerEvent<HTMLSpanElement>) {
    if (!onPick || !plugDrag.current || event.button !== 0) return;
    event.preventDefault();
    const handle = event.currentTarget;
    handle.setPointerCapture(event.pointerId);
    dragged.current = false;
    const move = (next: globalThis.PointerEvent) => {
      dragged.current = true;
      plugDrag.current?.move(next.pageX, next.pageY);
    };
    const drop = (next: globalThis.PointerEvent) => {
      handle.removeEventListener("pointermove", move);
      handle.removeEventListener("pointerup", drop);
      handle.removeEventListener("pointercancel", drop);
      const strip = board.current?.querySelector(".board-strip")?.getBoundingClientRect();
      plugDrag.current?.drop();
      if (!dragged.current || !strip) return;
      const share = (next.clientX - strip.left) / strip.width;
      if (share >= 0 && share < 1 && next.clientY > strip.top - 40 && next.clientY < strip.bottom + 40)
        onPick(shown[Math.floor(share * count)]);
    };
    handle.addEventListener("pointermove", move);
    handle.addEventListener("pointerup", drop);
    handle.addEventListener("pointercancel", drop);
  }
  function step(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    const next = event.key === "ArrowRight" ? (index + 1) % count : event.key === "ArrowLeft" ? (index + count - 1) % count
      : event.key === "Home" ? 0 : event.key === "End" ? count - 1 : -1;
    if (!tabsFor || next < 0) return;
    event.preventDefault();
    onPick?.(shown[next]);
    document.getElementById(`division-tab-${shown[next]}`)?.focus();
  }
  return (
    <div ref={board} className={cx("board", !!children && "board-with-card")} data-exchange="board" data-jacks={count} data-exchange-sticky={sticky ? "" : undefined}>
      <Image className="board-navi" src="/illustrations/vng-support-mascot-navi-wave.png" width={400} height={400} priority alt="" />
      <div className="board-strip" role={tabsFor ? "tablist" : "group"} aria-label={tabsFor ? pick("Teams", "Ban tiếp nhận") : pick("Lines", "Đường dây")}>
        {shown.map((value, index) => {
          const on = line === value;
          const body = <><span className="jack-label">{labels[value]}</span><span className="jack-socket" aria-hidden="true" /></>;
          if (!onPick) return <span key={value} className="jack" data-on={on}>{body}</span>;
          return tabsFor
            ? <button key={value} type="button" className="jack" data-on={on} role="tab" id={`division-tab-${value}`} aria-selected={on}
                aria-controls={tabsFor} tabIndex={on ? 0 : -1} onClick={() => onPick(value)} onKeyDown={(event) => step(event, index)}>{body}</button>
            : <button key={value} type="button" className="jack" data-on={on} aria-pressed={on} onClick={() => onPick(value)}>{body}</button>;
        })}
      </div>
      {children && <div className="board-card">{children}</div>}
      {onPick && <span className="plug-grab" data-exchange-plug="" onPointerDown={grab} aria-hidden="true" />}
    </div>
  );
}
