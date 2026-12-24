import type { ReactNode } from "react";
import { ExchangeBoard } from "./exchange/exchange-board";

/** One column of content beside the docked switchboard. */
export function RailPage({ children, note }: { children: ReactNode; note?: ReactNode }) {
  return <main className="page ask-page">
    <aside className="rail" data-exchange-sticky=""><ExchangeBoard line={null} sticky />{note}</aside>
    <div className="ask-main">{children}</div>
  </main>;
}
