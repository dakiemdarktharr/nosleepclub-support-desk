"use client";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { usePick } from "@/lib/i18n";
import { saveAskDraft } from "@/lib/ask-draft";
import { ExchangeBoard } from "./exchange/exchange-board";
import { lineForText } from "./exchange/route-line";
import type { Line } from "./exchange/store";
import { GuestEntryLink } from "./guest-entry-link";
import { Loader } from "./loader";
import { TransitionLink } from "./route-transition";

const samples: Record<Line, [string, string]> = {
  IT: ["My VPN won't connect", "VPN không kết nối được"],
  COMMERCIAL: ["Our customer wants a refund on an invoice", "Khách hàng muốn hoàn tiền hóa đơn"],
  HR: ["How many days of annual leave do I get?", "Tôi có bao nhiêu ngày phép năm?"],
  PERSON: ["I need admin access to the production database for 2 days", "Cho mình quyền admin database production trong 2 ngày"],
};

export function HomePage() {
  const pick = usePick(), router = useRouter();
  const [text, setText] = useState(""), [picked, setPicked] = useState<Line | null>(null);
  const [verdict, setVerdict] = useState<boolean | null>(null);
  const [ready, setReady] = useState(false);
  const box = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    // Keep what was typed before the page's scripts ran.
    const early = box.current?.value;
    if (early) setText(early);
    setReady(true);
  }, []);
  const line = useMemo(() => picked ?? lineForText(text), [picked, text]);

  function choose(next: Line) {
    const written = text.trim() && !Object.values(samples).flat().includes(text);
    if (!written) setText(pick(...samples[next]));
    setPicked(next);
  }
  return (
    <main className="home">
      <Loader />
      <section className="hero">
        <h1>{pick("Navi puts you through to the right help", "Navi nối bạn tới đúng người hỗ trợ")}</h1>
        <ExchangeBoard line={line} onPick={choose}>
          <form className="ask-form" onSubmit={(event) => {
            event.preventDefault();
            saveAskDraft(text);
            router.push("/guest?newSession=1");
          }}>
            <label htmlFor="ask" className="sr-only">{pick("What's the problem?", "Bạn đang gặp vấn đề gì?")}</label>
            <textarea id="ask" ref={box} rows={2} maxLength={6000} value={text}
              placeholder={pick("What's the problem?", "Bạn đang gặp vấn đề gì?")}
              onChange={(event) => { setText(event.target.value); setPicked(null); }}
              onKeyDown={(event) => {
                if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
                  event.preventDefault();
                  event.currentTarget.form?.requestSubmit();
                }
              }} />
            <button type="submit" className="button dark large" disabled={!ready}>{pick("Ask Navi", "Hỏi Navi")}</button>
          </form>
        </ExchangeBoard>
      </section>

      <section className="story" aria-label={pick("How it works", "Cách hoạt động")}>
        <i data-cable="" className="cable-start" />
        <article className="story-row">
          <h2>{pick("It works out who should answer", "Tự tìm đúng nơi trả lời")}</h2>
          <div className="story-card sorted">
            <i data-cable="" className="cable-a" />
            <ul>
              {(["IT", "COMMERCIAL", "HR"] as const).map((team) => <li key={team}>
                <span>{pick(...samples[team])}</span>
                <b>{{ IT: "IT", COMMERCIAL: pick("Commercial", "Thương mại"), HR: pick("HR", "Nhân sự") }[team]}</b>
              </li>)}
            </ul>
          </div>
        </article>
        <article className="story-row flip">
          <i data-cable="" className="cable-between" />
          <h2>{pick("Answers show where they come from", "Câu trả lời luôn có nguồn")}</h2>
          <div className="story-card answer">
            <i data-cable="" className="cable-b" />
            <p className="asked">{pick("I never got my Google code", "Tôi không nhận được mã Google")}</p>
            <p>{pick("Check the spam folder of your recovery email, or choose another way to verify. Enter the code only on Google's own page.",
              "Kiểm tra thư rác của email khôi phục, hoặc chọn cách xác minh khác. Chỉ nhập mã trên trang của Google.")}</p>
            <a href="https://support.google.com/accounts/answer/7682439" target="_blank" rel="noopener noreferrer">{pick("Google: Recover your account", "Google: Khôi phục tài khoản")}</a>
          </div>
        </article>
        <article className="story-row">
          <i data-cable="" className="cable-between left" />
          <h2>{pick("Risky requests wait for a person", "Việc rủi ro chờ người duyệt")}</h2>
          <div className="story-card decision">
            <i data-cable="" className="cable-c" />
            <p className="asked">{pick(...samples.PERSON)}</p>
            <div className="decision-row" aria-live="polite">
              {verdict === null ? <>
                <button type="button" className="button dark" onClick={() => setVerdict(true)}>{pick("Approve", "Duyệt")}</button>
                <button type="button" className="button secondary" onClick={() => setVerdict(false)}>{pick("Decline", "Từ chối")}</button>
              </> : <>
                <strong className="verdict">{verdict ? pick("Approved by you", "Bạn đã duyệt") : pick("Declined by you", "Bạn đã từ chối")}</strong>
                <TransitionLink transition="line" className="button dark" href="/review">{pick("Open the support desk", "Mở bàn hỗ trợ")}</TransitionLink>
              </>}
            </div>
          </div>
        </article>
        <article className="finale">
          <i data-cable="" className="cable-end-lead" />
          <div className="phone" data-exchange="phone"><i data-cable="" className="cable-end" /></div>
          <div>
            <h2>{pick("Your turn", "Tới lượt bạn")}</h2>
            <GuestEntryLink className="button primary large">{pick("Ask Navi", "Hỏi Navi")}</GuestEntryLink>
          </div>
        </article>
      </section>
    </main>
  );
}
