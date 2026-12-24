"use client";
import { useT } from "@/lib/i18n";
import type { ReactNode } from "react";
import Link from "next/link";
import { FlaskConical, IdCard, Inbox, ScrollText } from "lucide-react";
import { DataScopeNote } from "./data-scope-note";

type StaffSection = "review" | "audit" | "verify" | "identity";

const navigation: Array<{
  href: "/review" | "/audit" | "/verify" | "/identity/review";
  section: StaffSection;
  label: string;
  icon: typeof Inbox;
}> = [
  { href: "/review", section: "review", label: "Yêu cầu cần xử lý", icon: Inbox },
  { href: "/audit", section: "audit", label: "Lịch sử xử lý", icon: ScrollText },
  { href: "/verify", section: "verify", label: "Kiểm thử", icon: FlaskConical },
  { href: "/identity/review", section: "identity", label: "Cấp ID nhân viên", icon: IdCard },
];

export function StaffWorkspace({
  active,
  board,
  children,
}: {
  active: StaffSection;
  /** The switchboard, on pages where it chooses the team. */
  board?: ReactNode;
  children: ReactNode;
}) {
  const t = useT();
  return (
    <div className="it-workspace">
      <aside className="it-rail" data-exchange-sticky="" aria-label={t("Không gian hỗ trợ")}>
        {board}
        <nav aria-label={t("Điều hướng hỗ trợ")}>
          {navigation.map(({ href, section, label, icon: Icon }) => (
            <Link
              key={section}
              href={href}
              aria-current={active === section ? "page" : undefined}
            >
              <Icon size={18} />
              {t(label)}
            </Link>
          ))}
        </nav>
        {active !== "identity" && <DataScopeNote />}
      </aside>
      {children}
    </div>
  );
}
