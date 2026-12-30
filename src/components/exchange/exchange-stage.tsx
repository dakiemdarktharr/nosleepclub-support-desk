"use client";
import { useEffect, useRef, useSyncExternalStore } from "react";
import { usePathname } from "next/navigation";
import { canDrawStage } from "./gpu";
import { exchangeStore } from "./store";
import type { ExchangeScene } from "./scene";

/** Mounted once in the layout, so the same switchboard travels from page to page. */
export function ExchangeStage() {
  const canvas = useRef<HTMLCanvasElement>(null), scene = useRef<ExchangeScene | null>(null);
  const pathname = usePathname();
  const ready = useSyncExternalStore(exchangeStore.subscribe, () => exchangeStore.get().ready, () => false);
  useEffect(() => {
    let active = true;
    const still = window.matchMedia("(prefers-reduced-motion: reduce)");
    async function start() {
      if (!canDrawStage()) return exchangeStore.set({ flat: true });
      const { ExchangeScene } = await import("./scene");
      if (!active || !canvas.current) return;
      try {
        scene.current = new ExchangeScene(canvas.current, still.matches);
      } catch (cause) {
        // Without WebGL the flat board and Navi's picture stay in place.
        console.info("3D switchboard unavailable, using the picture instead.", cause);
        exchangeStore.set({ flat: true });
      }
    }
    void start();
    return () => {
      active = false;
      scene.current?.dispose();
      scene.current = null;
      exchangeStore.set({ ready: false, flat: false });
    };
  }, []);
  useEffect(() => { scene.current?.refresh(); }, [pathname]);
  useEffect(() => { document.documentElement.toggleAttribute("data-exchange-ready", ready); }, [ready]);
  return <canvas ref={canvas} className="exchange-canvas" aria-hidden="true" />;
}
