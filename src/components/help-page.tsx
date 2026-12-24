"use client";
import Link from "next/link";
import type { Route } from "next";
import { usePick } from "@/lib/i18n";
import { GuestEntryLink } from "./guest-entry-link";
import { RailPage } from "./rail-page";

export function HelpPage() {
  const pick = usePick();
  const items: Array<{ q: string; a: string; link?: { href: string; label: string } }> = [
    { q: pick("Do I need an account?", "Có cần tài khoản không?"),
      a: pick("No. Without one, your request is sample data: real staff don't see it, and it's deleted after 24 hours without activity.",
        "Không. Khi không đăng nhập, yêu cầu là dữ liệu mẫu: nhân viên thật không thấy và sẽ tự xóa sau 24 giờ không hoạt động.") },
    { q: pick("How do I follow my request?", "Theo dõi yêu cầu thế nào?"),
      a: pick("Keep the link to its page. You can ask more, add details or get a person there.", "Giữ liên kết trang yêu cầu. Bạn có thể hỏi tiếp, bổ sung hoặc nhờ nhân viên tại đó."),
      link: { href: "/track", label: pick("Track a request", "Theo dõi yêu cầu") } },
    { q: pick("What can Navi decide?", "Navi được quyết định gì?"),
      a: pick("Safe how-to help. Access, money and security always go to a person, and nothing here changes a real system.",
        "Các hướng dẫn an toàn. Quyền truy cập, tiền và bảo mật luôn do người quyết định; ở đây không thay đổi hệ thống thật.") },
    { q: pick("How do I get an employee ID?", "Xin ID nhân viên thế nào?"),
      a: pick("Apply with a name and a job. An admin checks it, and your ID appears on your private tracking link.",
        "Gửi họ tên và công việc. Quản trị viên kiểm tra, sau đó ID hiện ở liên kết theo dõi riêng của bạn."),
      link: { href: "/identity/new", label: pick("Apply for an ID", "Xin cấp ID") } },
    { q: pick("What does the admin secret do?", "Mã bí mật quản trị để làm gì?"),
      a: pick("It opens stored requests and ID approvals. An employee ID alone only proves which ID was typed.",
        "Mã này mở hồ sơ đã lưu và việc duyệt ID. Chỉ nhập ID nhân viên thì chưa chứng minh được danh tính."),
      link: { href: "/login", label: pick("Sign in", "Đăng nhập") } },
  ];
  return <RailPage>
    <h1>{pick("Help", "Hướng dẫn")}</h1>
    <div className="faq">
      {items.map((item, index) => <details key={item.q} name="help" open={index === 0}>
        <summary>{item.q}</summary>
        <p>{item.a}</p>
        {item.link && <Link className="text-link" href={item.link.href as Route}>{item.link.label}</Link>}
      </details>)}
    </div>
    <div className="actions">
      <button type="button" className="button secondary" onClick={() => window.dispatchEvent(new Event("vng-open-guide"))}>{pick("Show me around", "Chỉ tôi cách dùng")}</button>
      <GuestEntryLink className="button primary">{pick("Ask Navi", "Hỏi Navi")}</GuestEntryLink>
    </div>
  </RailPage>;
}
