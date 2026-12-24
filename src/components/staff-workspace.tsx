import type { ReactNode } from "react";
import Link from "next/link";
import { FlaskConical, Inbox, ShieldCheck } from "lucide-react";
import { DataScopeNote } from "./data-scope-note";

type StaffSection = "review" | "audit" | "verify" | "identity";

const navigation: Array<{
  href: "/review" | "/audit" | "/verify" | "/identity/review";
  section: StaffSection;
  label: string;
  icon: typeof Inbox;
}> = [
  { href: "/review", section: "review", label: "Yêu cầu cần xử lý", icon: Inbox },
  { href: "/audit", section: "audit", label: "Lịch sử xử lý", icon: ShieldCheck },
  { href: "/verify", section: "verify", label: "Kiểm thử", icon: FlaskConical },
  { href: "/identity/review", section: "identity", label: "Cấp ID nhân viên", icon: ShieldCheck },
];

export function StaffWorkspace({
  active,
  children,
}: {
  active: StaffSection;
  children: ReactNode;
}) {
  return (
    <div className="it-workspace">
      <aside className="it-rail" aria-label="Không gian hỗ trợ">
        <div className="it-rail-title">
          <Inbox size={22} />
          <strong>Support Desk</strong>
        </div>
        <p>Tiếp nhận và xử lý hỗ trợ</p>
        <nav aria-label="Điều hướng hỗ trợ">
          {navigation.map(({ href, section, label, icon: Icon }) => (
            <Link
              key={section}
              href={href}
              aria-current={active === section ? "page" : undefined}
            >
              <Icon size={18} />
              {label}
            </Link>
          ))}
        </nav>
        {active !== "identity" && <DataScopeNote />}
        <div className="it-demo-note">
          <ShieldCheck size={18} />
          <span>
            Môi trường mô phỏng
            <br />
            Mọi quyết định đều có nhật ký.
          </span>
        </div>
      </aside>
      {children}
    </div>
  );
}
