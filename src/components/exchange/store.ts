import type { SupportDivision } from "@/domain/support-divisions";

/** A line on the switchboard: a team, or a person who has to decide. */
export type Line = SupportDivision | "PERSON";
export const lines: Line[] = ["IT", "COMMERCIAL", "HR", "PERSON"];

/** `ready`: the 3D board is drawn. `flat`: it never will be, the picture stays. */
type ExchangeState = { line: Line | null; ready: boolean; flat: boolean };
let state: ExchangeState = { line: null, ready: false, flat: false };
const listeners = new Set<() => void>();

export const exchangeStore = {
  get: () => state,
  subscribe(listener: () => void) {
    listeners.add(listener);
    return () => { listeners.delete(listener); };
  },
  set(next: Partial<ExchangeState>) {
    state = { ...state, ...next };
    listeners.forEach((listener) => listener());
  },
};

/** Only the live scene can carry the plug under the pointer. */
export type PlugDrag = { move(x: number, y: number): void; drop(): void };
export const plugDrag: { current: PlugDrag | null } = { current: null };
