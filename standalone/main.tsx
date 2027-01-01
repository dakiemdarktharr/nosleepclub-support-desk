import "./environment";
import "./backend";
import { Component, useEffect, type ComponentType, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { ExchangeStage } from "@/components/exchange/exchange-stage";
import { Footer } from "@/components/footer";
import { Header } from "@/components/header";
import { JudgeGuide } from "@/components/judge-guide";
import { RequestDetail } from "@/components/request-detail";
import { ReviewConsole } from "@/components/review-console";
import { ReviewGroup } from "@/components/review-group";
import { LanguageProvider, languageCookie, useLanguage } from "@/lib/i18n";
import "@/app/globals.css";
import "./fonts.css";
import { siteLocation, useEntry, usePathname } from "./shims/navigation";

const pages = Object.fromEntries(Object.entries(import.meta.glob<{ default: ComponentType }>(["../src/app/**/page.tsx", "!../src/app/requests/**", "!../src/app/review/**"], { eager: true }))
  .map(([file, page]) => [file.slice("../src/app".length, -"/page.tsx".length) || "/", page.default]));

function Page() {
  const path = usePathname(), entry = useEntry();
  if (path.startsWith("/requests/")) return <RequestDetail key={path} id={decodeURIComponent(path.slice(10))} />;
  if (path === "/review") {
    const query = new URLSearchParams(siteLocation.search), group = query.get("groupId");
    if (group) return <ReviewGroup key={group} id={group} division={query.get("division") ?? undefined} pendingOnly={query.get("status") === "pending"} />;
    const id = query.get("requestId") ?? undefined, run = query.get("verifyRunId") ?? undefined;
    return <ReviewConsole key={id ?? run ?? "queue"} requestId={id} initialVerifyRunId={run} />;
  }
  const Found = pages[path] ?? pages["/"];
  return <Found key={siteLocation.search ? entry : path} />;
}

function RememberLanguage() {
  const { lang } = useLanguage();
  useEffect(() => { try { localStorage.setItem(languageCookie, lang); } catch { /* English next time. */ } }, [lang]);
  return null;
}
function savedLanguage() { try { return localStorage.getItem(languageCookie) === "vi" ? "vi" : "en"; } catch { return "en"; } }

class Shell extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  render() {
    return this.state.failed
      ? <main className="page page-narrow"><h1>This page stopped working</h1><button className="button primary" onClick={() => window.location.reload()}>Reload</button></main>
      : this.props.children;
  }
}

try { if (sessionStorage.getItem("vng-visited")) document.documentElement.dataset.visited = ""; } catch { /* The opening screen shows again. */ }
document.documentElement.lang = savedLanguage();
createRoot(document.getElementById("root")!).render(
  <Shell>
    <LanguageProvider initial={savedLanguage()}>
      <RememberLanguage />
      <ExchangeStage />
      <div id="site" className="site">
        <JudgeGuide><Header /><Page /><Footer /></JudgeGuide>
      </div>
    </LanguageProvider>
  </Shell>,
);
