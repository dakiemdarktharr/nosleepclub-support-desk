"use client";
import { usePick, useT } from "@/lib/i18n";
import Link from "next/link";
import { useEffect, useState } from "react";
import { identityApi } from "./identity-ui";
import { BrowserApiError } from "@/lib/browser-api";

/** Says whether the staff pages show stored records or this visitor's samples.
 * Display only: the server decides which data every request may touch. */
export function DataScopeNote() {
  const t = useT(), pick = usePick();
  const [scope, setScope] = useState<"sample" | "stored">();
  useEffect(() => {
    let active = true;
    const check = () => void identityApi<{ canReviewIds: boolean }>("session")
      .then((session) => { if (active) setScope(session.canReviewIds ? "stored" : "sample"); })
      .catch((cause: unknown) => {
        // A lost connection says nothing about the session; only the server's answer changes a known scope.
        const ended = cause instanceof BrowserApiError && cause.code === "AUTHENTICATION_REQUIRED";
        if (active) setScope((known) => known && !ended ? known : "sample");
      });
    check();
    // The session can end, or start, in another tab while this page stays open.
    window.addEventListener("focus", check);
    return () => { active = false; window.removeEventListener("focus", check); };
  }, []);
  if (!scope) return null;
  // A div: the rail hides its own paragraphs on narrow screens, and this note must stay.
  return <div className="it-scope-note">
    {scope === "stored" ? t("Đang xem hồ sơ đã lưu bằng phiên quản trị.") :
      <><strong>{pick("Sample data", "Dữ liệu mẫu")}</strong>{pick(", visible only in this browser. ", " — chỉ trình duyệt này thấy. ")}<Link href="/login">{t("Đăng nhập quản trị")}</Link>{t(" để xử lý hồ sơ thật.")}</>}
  </div>;
}
