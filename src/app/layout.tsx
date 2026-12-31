import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import { cookies } from "next/headers";
import { ExchangeStage } from "@/components/exchange/exchange-stage";
import { Footer } from "@/components/footer";
import { Header } from "@/components/header";
import { JudgeGuide } from "@/components/judge-guide";
import { LanguageProvider } from "@/lib/i18n";
import "./globals.css";

const nunito = localFont({ src: "./fonts/Nunito.woff2", variable: "--font-nunito", weight: "200 1000", display: "swap" });
const baloo = localFont({ src: "./fonts/Baloo2.woff2", variable: "--font-baloo", weight: "400 800", display: "swap" });
export const metadata: Metadata = {
  title: { default: "VNG Support | Navi puts you through", template: "%s | VNG Support" },
  description: "Tell Navi what's wrong. It finds the right team, answers with sources and leaves risky decisions to a person.",
};
export const viewport: Viewport = { themeColor: "#e8ebed" };

// Runs before the first paint, so a returning visitor never sees the opening screen again.
const markVisited = `try{if(sessionStorage.getItem("vng-visited"))document.documentElement.dataset.visited=""}catch(e){}`;

export default async function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const lang = (await cookies()).get("vng-lang")?.value === "vi" ? "vi" : "en";
  return (
    <html lang={lang} className={`${nunito.variable} ${baloo.variable}`} suppressHydrationWarning>
      <head><script dangerouslySetInnerHTML={{ __html: markVisited }} /></head>
      <body>
        <LanguageProvider initial={lang}>
          <ExchangeStage />
          <div id="site" className="site">
            <JudgeGuide><Header />{children}<Footer /></JudgeGuide>
          </div>
        </LanguageProvider>
      </body>
    </html>
  );
}
