"use client";
import { createContext, useContext, useEffect, useMemo, useState } from "react";
import type { ReactNode } from "react";
import dictionary from "./en.json";

export type Lang = "en" | "vi";
export const languageCookie = "vng-lang";

// The domain layer writes Vietnamese. English is looked up by that source text,
// so policy, stored records and tests keep one wording.
const english = dictionary as Record<string, string>;
const vietnamese = /[àáảãạăằắẳẵặâầấẩẫậèéẻẽẹêềếểễệìíỉĩịòóỏõọôồốổỗộơờớởỡợùúủũụưừứửữựỳýỷỹỵđ]/i;
const cache = new Map<string, string>();
let patterns: Array<{ test: RegExp; english: string }> | undefined;

function compiledPatterns() {
  patterns ??= Object.keys(english)
    .filter((key) => key.includes("{0}"))
    .sort((a, b) => b.length - a.length)
    .map((key) => ({
      test: new RegExp(
        `^${key
          .split(/(\{\d\})/)
          .map((part) => (/^\{\d\}$/.test(part) ? "([\\s\\S]*?)" : part.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")))
          .join("")}$`,
      ),
      english: english[key],
    }));
  return patterns;
}

function lookup(text: string): string {
  const exact = english[text];
  if (exact !== undefined) return exact;
  if (!vietnamese.test(text)) return text;
  for (const pattern of compiledPatterns()) {
    const match = pattern.test.exec(text);
    if (match)
      return pattern.english.replace(/\{(\d)\}/g, (_, index: string) => toEnglish(match[Number(index) + 1]));
  }
  for (const separator of [/(\n+)/, /((?<=[.?!])\s+)/, /(; | · | \/ )/, /(: |, )/]) {
    const parts = text.split(separator);
    if (parts.length > 1) return parts.map((part) => toEnglish(part)).join("");
  }
  return text;
}

export function toEnglish(source: string): string {
  const known = cache.get(source);
  if (known !== undefined) return known;
  const inner = source.replace(/[ \t]+/g, " ").trim();
  const start = source.slice(0, source.length - source.trimStart().length);
  const end = source.slice(source.trimEnd().length);
  const result = inner ? `${start}${lookup(inner)}${end}` : source;
  if (cache.size > 3000) cache.clear();
  cache.set(source, result);
  return result;
}

/** `exact` is for text people wrote: only known sample sentences change, never parts of it. */
export type Translate = { <T>(value: T): T; exact(value: string): string; locale: string };
type LanguageValue = { lang: Lang; setLang: (lang: Lang) => void; t: Translate };

function translator(lang: Lang): Translate {
  const translate = <T,>(value: T): T =>
    (lang === "en" && typeof value === "string" ? toEnglish(value) : value) as T;
  const exact = (value: string) => (lang === "en" ? (english[value.trim()] ?? value) : value);
  return Object.assign(translate, { exact, locale: lang === "en" ? "en-GB" : "vi-VN" });
}

const LanguageContext = createContext<LanguageValue>({ lang: "vi", setLang: () => undefined, t: translator("vi") });

export function LanguageProvider({ initial, children }: { initial: Lang; children: ReactNode }) {
  const [lang, setLang] = useState(initial);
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
      },
    }),
    [lang],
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
