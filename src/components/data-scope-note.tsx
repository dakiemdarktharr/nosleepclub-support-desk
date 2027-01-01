"use client";
import { usePick, useT } from "@/lib/i18n";
import Link from "next/link";
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ComponentType } from "react";
import { ContentSkeleton } from "./loading-feedback";
import { identityApi } from "./identity-ui";
import { BrowserApiError } from "@/lib/browser-api";

type StaffScope = "sample" | "stored";
const ScopeContext = createContext<StaffScope>("sample");

export function useReviewFilterKey() {
  return useContext(ScopeContext) === "stored" ? "vng-review-filters-v1:stored" : "vng-review-filters-v1";
}

// The server authorizes every read. Remount the state owner and its label
// together so stale rows, drafts and pending responses stay in the old tree.
export function withStaffScope<Props extends object>(Page: ComponentType<Props>) {
  return function ScopedPage(props: Props) {
    const pick = usePick();
    const [scope, setScope] = useState<StaffScope | "unverified">();
    const sequence = useRef(0);
    const check = useCallback(async () => {
      const attempt = ++sequence.current;
      try {
        const session = await identityApi<{ canReviewIds: boolean }>("session");
        if (attempt !== sequence.current) return;
        if (typeof session?.canReviewIds !== "boolean") throw new Error("Invalid session response");
        setScope(session.canReviewIds ? "stored" : "sample");
      } catch (cause) {
        if (attempt !== sequence.current) return;
        // A transport failure neither establishes a sample session nor changes a known scope.
        const ended = cause instanceof BrowserApiError && cause.code === "AUTHENTICATION_REQUIRED";
        setScope(known => ended ? "sample" : known ?? "unverified");
      }
    }, []);
    useEffect(() => {
      const attempts = sequence;
      void check();
      window.addEventListener("focus", check);
      return () => { attempts.current++; window.removeEventListener("focus", check); };
    }, [check]);
    if (scope === "unverified") return <div role="alert">
      {pick("Could not verify which records to show.", "Chưa xác minh được phạm vi dữ liệu.")}{" "}
      <button type="button" className="button secondary" onClick={() => { setScope(undefined); void check(); }}>
        {pick("Retry", "Thử tải lại")}
      </button>
    </div>;
    // Keep the reviewer tour active while navigating from the queue to a record.
    if (!scope) return <div data-guide-loading=""><ContentSkeleton /></div>;
    return <ScopeContext.Provider value={scope} key={scope}><Page {...props} /></ScopeContext.Provider>;
  };
}

export function DataScopeNote() {
  const t = useT(), pick = usePick();
  const scope = useContext(ScopeContext);
  // A div: the rail hides its own paragraphs on narrow screens, and this note must stay.
  return <div className="it-scope-note">
    {scope === "stored" ? t("Đang xem hồ sơ đã lưu bằng phiên quản trị.") :
      <><strong>{pick("Sample data", "Dữ liệu mẫu")}</strong>{pick(", visible only in this browser. ", " — chỉ trình duyệt này thấy. ")}<Link href="/login">{t("Đăng nhập quản trị")}</Link>{t(" để xử lý hồ sơ thật.")}</>}
  </div>;
}
