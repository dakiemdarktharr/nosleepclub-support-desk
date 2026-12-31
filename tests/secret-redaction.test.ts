import { describe, expect, it } from "vitest";
import { redact } from "@/domain/redaction";

describe("Passwords and tokens in a request", () => {
  it.each([
    ["mật khẩu của tôi là Abc@12345", "Abc@12345"],
    ["Mật khẩu của em là hunterhunter, vào không được", "hunterhunter"],
    ["mật khẩu Windows là Xy9!kkkk nhé", "Xy9!kkkk"],
    ["mat khau cua toi la Abc@12345", "Abc@12345"],
    ["mat khau la Abc@12345", "Abc@12345"],
    ["mk wifi tầng 3: vng88889999", "vng88889999"],
    ["password for VPN is Zx81-Qwerty", "Zx81-Qwerty"],
    ["My new password for the mail account: \"Tr0ub4dor\"", "Tr0ub4dor"],
    ["pass: S3cret!pw", "S3cret!pw"],
    ["password is expired-2026-Q4", "expired-2026-Q4"],
    ["password for VPN is Admin-2024", "Admin-2024"],
    ["pass: vpn-123456", "vpn-123456"],
    ["mk wifi: 01-01-1990", "01-01-1990"],
    ["password for VPN is Mậtkhẩu2026", "khẩu2026"],
    ["mk wifi: Đăng12345", "ăng12345"],
    ["mật khẩu của tôi là Đườnglên", "ườnglên"],
    ["mật khẩu Abc!12345 không vào được", "Abc!12345"],
    ["token expired99x không dùng được", "expired99x"],
  ])("never keeps the value in: %s", (text, secret) => {
    const result = redact(text);
    expect(result.text).not.toContain(secret);
    expect(result.markers).toContain("SECRET_VALUE");
  });

  it.each([
    "My password is not working on the VPN",
    "my password is expired.",
    "Password expired, cannot login",
    "The token expired yesterday",
    "mat khau windows het han",
    "mật khẩu Windows của tôi hết hạn",
    "mật khẩu của tôi là sai, xin cấp lại",
    "mật khẩu của tôi là không đúng",
    "mat khau cua toi la khong dung",
    "password for VPN error code: 0x80070005",
    "mật khẩu hết hạn ngày: 01/10/2026",
    "Mật khẩu là gì?",
    "Question about secret management",
    "Password reset for laptop LT-2231 fails, error: 0x80070005",
    "password changed on: 2026-10-01",
    "Mật khẩu trên máy LT-2231: không đăng nhập được",
    "password reset page is https://sso.example.test/v2",
  ])("keeps a problem report readable: %s", (text) => {
    expect(redact(text)).toEqual({ text: text.normalize("NFKC"), markers: [] });
  });

  it("gives the same result when redacted text is redacted again", () => {
    const once = redact("mật khẩu của tôi là Abc@12345, password for VPN is Zx81-Qwerty").text;
    expect(redact(once).text).toBe(once);
  });
});
