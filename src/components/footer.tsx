"use client";
import { usePick } from "@/lib/i18n";
import { SiteAccess } from "./site-access";

export function Footer() {
  const pick = usePick();
  return (
    <footer className="site-footer">
      <p>{pick("Demo with made-up data. Don't enter real details.", "Bản demo dùng dữ liệu giả lập. Đừng nhập thông tin thật.")}</p>
      <SiteAccess />
    </footer>
  );
}
