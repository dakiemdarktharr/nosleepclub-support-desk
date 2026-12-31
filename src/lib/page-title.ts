import type { Metadata } from "next";
import { cookies } from "next/headers";
import { languageCookie } from "./i18n/language";

/** One title per page, in the visitor's language: tabs, history and screen readers tell pages apart by it. */
export const pageTitle = (en: string, vi: string) => async (): Promise<Metadata> => ({
  title: (await cookies()).get(languageCookie)?.value === "vi" ? vi : en,
});
