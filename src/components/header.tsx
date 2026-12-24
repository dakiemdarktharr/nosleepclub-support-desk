"use client";
import Link from "next/link";
import type { Route } from "next";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { Menu, X } from "lucide-react";
import { useLanguage, usePick } from "@/lib/i18n";
import { TransitionLink } from "./route-transition";

export function Header() {
  const path = usePathname(), pick = usePick(), { lang, setLang } = useLanguage();
  const [open, setOpen] = useState(false);
  // Closing on a link press, not on arrival: a menu opened while the next page loads must stay open.
  useEffect(() => {
    const close = () => setOpen(false);
    window.addEventListener("popstate", close);
    return () => window.removeEventListener("popstate", close);
  }, []);
  const items = [
    { href: path === "/send-help" ? "/send-help" : "/guest", label: pick("Ask", "Gửi yêu cầu"), on: /^\/(guest|send-help|workspace)/.test(path) },
    { href: "/track", label: pick("Track", "Theo dõi yêu cầu"), on: /^\/(track|requests)/.test(path) },
    { href: "/review", label: pick("Support desk", "Bàn hỗ trợ"), on: /^\/(review|audit|verify|identity\/review)/.test(path) },
    { href: "/help", label: pick("Help", "Hướng dẫn"), on: path === "/help" },
  ];
  return (
    <header className="site-header">
      <TransitionLink href="/" className="brand" transition="wipe" aria-label="VNG Support" onClick={() => setOpen(false)}>
        <svg viewBox="0 0 40 40" width="38" height="38" aria-hidden="true">
          <rect width="40" height="40" rx="12" fill="#f05a22" />
          <path d="M9 13.5c0-1.4 1.1-2.5 2.5-2.5h7c1 0 1.7.5 2.1 1.3l.9 1.9h7c1.4 0 2.5 1.1 2.5 2.5v10.8c0 1.4-1.1 2.5-2.5 2.5h-17A2.5 2.5 0 0 1 9 27.5z" fill="#ffcc04" />
          <path d="M14.5 21.5c0 4 2.5 5.9 5.5 5.9s5.5-1.9 5.5-5.9z" fill="#202124" />
        </svg>
        <span>VNG Support</span>
      </TransitionLink>
      <button type="button" className="menu-button" aria-expanded={open} aria-controls="site-nav" onClick={() => setOpen(!open)}>
        {open ? <X size={22} aria-hidden="true" /> : <Menu size={22} aria-hidden="true" />}{pick("Menu", "Menu")}
      </button>
      <div id="site-nav" className="site-nav" data-open={open} onClick={(event) => { if ((event.target as Element).closest("a")) setOpen(false); }}>
        <nav aria-label={pick("Main menu", "Điều hướng chính")}>
          {items.map(({ href, label, on }) => <Link key={href} prefetch href={href as Route} aria-current={on ? "page" : undefined}>{label}</Link>)}
        </nav>
        <div className="site-tools">
          <div className="languages" role="group" aria-label={pick("Language", "Ngôn ngữ")}>
            <button type="button" lang="en" aria-label="English" aria-pressed={lang === "en"} onClick={() => setLang("en")}>EN</button>
            <button type="button" lang="vi" aria-label="Tiếng Việt" aria-pressed={lang === "vi"} onClick={() => setLang("vi")}>VI</button>
          </div>
          <Link prefetch href="/login" className="button secondary" aria-current={path === "/login" ? "page" : undefined}>{pick("Sign in", "Đăng nhập")}</Link>
        </div>
      </div>
    </header>
  );
}
