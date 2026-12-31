import { expect, test } from "./fixtures";

const signedIn = { json: { success: true, data: { id: "alphanv", assurance: "demo", department: "engineering", canReviewIds: true } } };
const signedOut = { status: 401, json: { success: false, error: { code: "AUTHENTICATION_REQUIRED", message: "Đăng nhập để tiếp tục." } } };

test("a request sent after the session ended is refused, and the text stays", async ({ page }) => {
  // The page was opened while signed in; the browser no longer holds the session cookie.
  await page.route("**/api/identity/session", (route) => route.fulfill(signedIn));
  await page.goto("/send-help");
  await expect(page.getByText("ID alphanv", { exact: false })).toBeVisible();
  const text = "VPN báo lỗi 809 khi làm việc ở nhà";
  await page.getByRole("main").getByRole("textbox").first().fill(text);
  await page.getByRole("button", { name: "Gửi", exact: true }).click();
  const alert = page.getByRole("main").getByRole("alert");
  await expect(alert).toContainText("Phiên đăng nhập đã hết nên chưa có gì được gửi");
  await expect(alert.getByRole("link", { name: "Đăng nhập lại ở tab mới" })).toHaveAttribute("target", "_blank");
  await expect(page.getByRole("main").getByRole("textbox").first()).toHaveValue(text);
});

test("open pages notice a session that started or ended in another tab", async ({ page }) => {
  let active = false;
  await page.route("**/api/identity/session", (route) => route.fulfill(active ? signedIn : signedOut));
  const backToTab = () => page.evaluate(() => window.dispatchEvent(new Event("focus")));

  await page.goto("/send-help");
  await expect(page.getByText("Dữ liệu mẫu:", { exact: true })).toBeVisible();
  active = true;
  await backToTab();
  await expect(page.getByText("ID alphanv", { exact: false })).toBeVisible();

  await page.goto("/review");
  await expect(page.getByText("Đang xem hồ sơ đã lưu bằng phiên quản trị.")).toBeVisible();
  active = false;
  await backToTab();
  await expect(page.locator(".it-scope-note")).toContainText("Dữ liệu mẫu");
});
