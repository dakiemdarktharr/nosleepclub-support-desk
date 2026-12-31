"use client";
import { useRouter } from "next/navigation";
import { createContext, useContext, useEffect, useMemo, useState } from "react";
import type { ReactNode } from "react";
import { languageCookie } from "./language";
import { knownEnglish, toEnglish } from "./translate";

export { languageCookie };
export type Lang = "en" | "vi";

/** `exact` is for text people wrote: only known sample sentences change, never parts of it. */
export type Translate = { <T>(value: T): T; exact(value: string): string; locale: string };
type LanguageValue = { lang: Lang; setLang: (lang: Lang) => void; t: Translate };

function translator(lang: Lang): Translate {
  const translate = <T,>(value: T): T =>
    (lang === "en" && typeof value === "string" ? toEnglish(value) : value) as T;
  const exact = (value: string) => (lang === "en" ? (knownEnglish(value.trim()) ?? value) : value);
  return Object.assign(translate, { exact, locale: lang === "en" ? "en-GB" : "vi-VN" });
}

const LanguageContext = createContext<LanguageValue>({ lang: "vi", setLang: () => undefined, t: translator("vi") });

export function LanguageProvider({ initial, children }: { initial: Lang; children: ReactNode }) {
  const [lang, setLang] = useState(initial), router = useRouter();
  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);
  const value = useMemo<LanguageValue>(
    () => ({
      lang,
      t: translator(lang),
      setLang(next) {
        document.cookie = `${languageCookie}=${next}; path=/; max-age=31536000; samesite=lax`;
        setLang(next);
        router.refresh(); // page titles come from the server
      },
    }),
    [lang, router],
  );
  return <LanguageContext.Provider value={value}>{children}</LanguageContext.Provider>;
}

export const useT = () => useContext(LanguageContext).t;
export const useLanguage = () => useContext(LanguageContext);
/** New interface copy, written in both languages side by side. */
export function usePick() {
  const { lang } = useContext(LanguageContext);
  return (en: string, vi: string) => (lang === "en" ? en : vi);
}
