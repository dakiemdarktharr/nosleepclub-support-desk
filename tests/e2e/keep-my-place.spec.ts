import type { APIRequestContext, Page } from "@playwright/test";
import { test, expect } from "./fixtures";
import { openFromMenu } from "./intake-helpers";

async function ticket(request: APIRequestContext, rawText = "VPN không kết nối") {
  const reply = await request.post("/api/support/requests", { data: { requesterMode: "guest", rawText, confirmed: true, idempotencyKey: crypto.randomUUID() } });
  return (await reply.json()).data as { id: string; version: number };
}


/** Holds the page's scripts back, as a slow connection does. The returned function lets them load. */
async function holdScripts(page: Page) {
  let open = false;
  const waiting: Array<() => void> = [];
  await page.route("**/_next/static/chunks/**", async (route) => {
    if (!open) await new Promise<void>((resolve) => waiting.push(resolve));
    await route.continue().catch(() => undefined);
  });
  return () => { open = true; waiting.splice(0).forEach((resolve) => resolve()); };
}

test("a question typed on the home page before its scripts load is still asked", async ({ page }) => {
  const release = await holdScripts(page);
  await page.goto("/", { waitUntil: "commit" });
  const ask = page.getByRole("button", { name: "Hỏi Navi", exact: true });
  await page.locator("#ask").fill("VPN không kết nối");
  await expect(ask).toBeDisabled();
  release();
  await expect(ask).toBeEnabled();
  await ask.click();
  await expect(page).toHaveURL(/guest/);
  await expect(page.locator("blockquote.asked")).toHaveText("VPN không kết nối");
});

test("the form waits for the page's scripts instead of losing what was typed", async ({ page }) => {
  const release = await holdScripts(page);
  await page.goto("/guest", { waitUntil: "commit" });
  const box = page.getByLabel("Mô tả yêu cầu", { exact: true });
  await expect(box).toBeVisible();
  await expect(box).toBeDisabled();
  await expect(page.getByRole("button", { name: "Gửi", exact: true })).toBeDisabled();
  release();
  await box.fill("VPN không kết nối");
  await expect(box).toHaveValue("VPN không kết nối");
});

test("the incident area stays when the support group changes", async ({ page }) => {
  await page.goto("/guest");
  await page.getByLabel("Mô tả yêu cầu", { exact: true }).fill("Mất mạng văn phòng");
  const site = page.getByLabel("Khu vực sự cố", { exact: true });
  await site.fill("DEMO-HQ");
  await page.getByLabel("Nhóm hỗ trợ", { exact: true }).selectOption("NETWORK_VPN");
  await expect(site).toHaveValue("DEMO-HQ");
});

test("keyboard focus follows the form to its answer and back", async ({ page }) => {
  await page.goto("/guest");
  const box = page.getByLabel("Mô tả yêu cầu", { exact: true });
  await box.fill("VPN không kết nối");
  await page.getByRole("button", { name: "Gửi", exact: true }).focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { level: 1 })).toBeFocused();
  await page.getByRole("button", { name: /Quay lại sửa|Hỏi câu khác/ }).click();
  await expect(box).toBeFocused();
  await expect(box).toHaveValue("VPN không kết nối");
});

test("a half-written question and keyboard focus survive the other buttons", async ({ page, request }) => {
  const row = await ticket(request);
  await page.goto(`/requests/${row.id}`);
  const box = page.getByLabel("Hỏi tiếp", { exact: true });
  await box.fill("Tôi đang gõ dở câu hỏi rất dài");
  const explain = page.getByRole("button", { name: "C. Giải thích bước này" });
  await explain.focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { name: /Giải thích bước/ })).toBeVisible();
  await expect(box).toHaveValue("Tôi đang gõ dở câu hỏi rất dài");
  await expect(explain).toBeFocused();
});

test("text written before signing in is still there on the way back", async ({ page }) => {
  await page.goto("/send-help");
  const box = page.getByLabel("Mô tả yêu cầu", { exact: true });
  await box.fill("Mô tả rất dài tôi vừa gõ");
  await page.locator(".rail-note").getByRole("link", { name: "Đăng nhập" }).click();
  await expect(page).toHaveURL(/login/);
  await page.goBack();
  await expect(box).toHaveValue("Mô tả rất dài tôi vừa gõ");
});

test("asking for details keeps the reviewer's own message and language", async ({ page, request, context, baseURL }) => {
  const row = await ticket(request, "Need database access");
  await context.addCookies([{ name: "vng-lang", value: "en", url: baseURL! }]);
  await page.goto(`/review?requestId=${row.id}`);
  const box = page.locator(".it-reason textarea");
  await box.fill("My own long careful message");
  await page.locator(".it-primary-actions button").nth(2).click();
  await expect(box).toHaveValue(/^My own long careful message\n\nPlease send /);
  expect(await box.inputValue()).not.toMatch(/[ạảấầẩẫậắằẳẵặẹẻẽếềểễệịỉĩọỏốồổỗộớờởỡợụủứừửữựỳỵỷỹđ]/i);
});

test("each page has its own title in the chosen language", async ({ page }) => {
  await page.goto("/guest");
  await expect(page).toHaveTitle("Tôi cần hỗ trợ | VNG Support");
  await openFromMenu(page, "Theo dõi yêu cầu");
  await expect(page).toHaveTitle("Theo dõi yêu cầu | VNG Support");
  const menu = page.getByRole("button", { name: "Menu", exact: true });
  if (await menu.isVisible()) await menu.click();
  await page.getByRole("button", { name: "English" }).click();
  await expect(page).toHaveTitle("Track a request | VNG Support");
});

test("employee suggestions close when the box is left and do not open by themselves", async ({ page }) => {
  await page.route("**/api/support/requests?view=employee-suggestions*", (route) => route.fulfill({ json: { success: true, data: ["EMP-001", "EMP-002"] } }));
  await page.goto("/review");
  // The queue mounts after the session check. Only then can visibility tell us
  // whether the mobile filter panel needs opening.
  await expect(page.locator(".it-scope-note")).toBeVisible();
  const filters = page.getByRole("button", { name: "Bộ lọc", exact: true });
  if (await filters.isVisible()) await filters.click();
  await page.locator("#review-employee-id").fill("EMP");
  const list = page.getByRole("listbox", { name: "Mã nhân viên gợi ý" });
  await expect(list).toBeVisible();
  await page.keyboard.press("Tab");
  await expect(list).toHaveCount(0);
  const asked = page.waitForResponse(/employee-suggestions/);
  await page.reload();
  await asked;
  await expect(page.locator("#review-employee-id")).toHaveValue("EMP");
  await expect(list).toHaveCount(0);
});

test("the region for staff messages exists before the first message", async ({ page, request }) => {
  const row = await ticket(request, "Need database access");
  await page.goto(`/requests/${row.id}`);
  await expect(page.locator(".request-status")).toBeVisible();
  const region = page.locator("section[aria-live]");
  await expect(region).toHaveCount(1);
  await request.post(`/api/review/${row.id}`, { data: { action: "SEND_MESSAGE", reason: "Bạn gửi thêm thông tin nhé", version: row.version } });
  await expect(region.getByText("Bạn gửi thêm thông tin nhé")).toBeVisible({ timeout: 10_000 });
});

test("sign-in explains a broken or missing answer from the server", async ({ page }) => {
  await page.goto("/login");
  await page.route("**/api/identity/login", (route) => route.fulfill({ status: 502, contentType: "text/html", body: "<html>Bad gateway</html>" }));
  await page.getByLabel("ID nhân viên").fill("EMP-1");
  await page.locator("form.identity-form button").click();
  await expect(page.getByText("Máy chủ chưa phản hồi đúng. Vui lòng thử lại.")).toBeVisible();
  await page.unroute("**/api/identity/login");
  await page.route("**/api/identity/login", (route) => route.abort());
  await page.locator("form.identity-form button").click();
  await expect(page.getByText(/Mất kết nối/)).toBeVisible();
});

test("deciding one ID application keeps the reason written on another", async ({ page }) => {
  let done = false;
  const row = (n: number) => ({ id: `00000000-0000-4000-8000-00000000000${n}`, version: 1, status: "PENDING", fullName: `Nguyen ${n}`, requestedScopes: [], job: { kind: "existing" }, profile: { name: "Job" } });
  await page.route("**/api/identity/**", (route) => {
    const url = route.request().url(), ok = (data: unknown) => route.fulfill({ json: { success: true, data } });
    if (route.request().method() === "POST") { done = true; return ok({ employeeId: "E1" }); }
    if (url.includes("/review?")) return ok({ items: done ? [row(2)] : [row(1), row(2)], hasMore: false });
    if (url.includes("/audit")) return ok({ items: [], hasMore: false });
    return route.fulfill({ status: 401, json: { success: false, error: { code: "AUTHENTICATION_REQUIRED", message: "x" } } });
  });
  await page.goto("/identity/review");
  const card = (n: number) => page.locator("article").filter({ hasText: `Nguyen ${n}` });
  await card(2).locator("textarea").fill("Lý do rất dài cho đơn thứ hai");
  await card(1).locator("textarea").fill("Lý do cho đơn thứ nhất");
  await card(1).getByRole("button", { name: "Duyệt và cấp ID" }).click();
  await expect(card(1)).toHaveCount(0);
  await expect(card(2).locator("textarea")).toHaveValue("Lý do rất dài cho đơn thứ hai");
});

test.describe("Verify", () => {
  const judge = async (page: Page, text: string) => {
    await page.goto("/verify");
    await page.getByLabel("Phòng ban", { exact: true }).selectOption("engineering");
    await page.getByLabel("Mã nhân viên", { exact: true }).fill("EMP-DUP");
    await page.getByLabel("Yêu cầu tự do").fill(text);
  };
  test("a run stops when the page is left and does not change the next page's address", async ({ page }) => {
    let cases = 0;
    await page.route("**/verify-runs/*/cases", async (route) => { cases++; await new Promise((resolve) => setTimeout(resolve, 1000)); await route.continue(); });
    await page.goto("/verify");
    await page.getByRole("button", { name: "Chạy toàn bộ test (5)", exact: true }).click();
    await expect(page).toHaveURL(/run=/);
    await page.getByRole("link", { name: "Yêu cầu cần xử lý", exact: true }).click();
    await expect(page).toHaveURL(/\/review$/, { timeout: 20_000 });
    const sent = cases;
    await page.waitForTimeout(3000); // longer than one delayed case: a run that goes on would send the next
    expect(cases).toBe(sent);
    expect(page.url()).toMatch(/\/review$/);
  });
  test("sending again after a lost reply does not create a second ticket", async ({ page }) => {
    const keys: string[] = [];
    await page.route("**/api/support/requests", async (route) => {
      if (route.request().method() !== "POST") return route.continue();
      keys.push(route.request().postDataJSON().idempotencyKey);
      if (keys.length === 1) { await route.fetch(); return route.abort(); }
      return route.continue();
    });
    await judge(page, "VPN không kết nối được máy tôi");
    const go = page.getByRole("button", { name: "Đánh giá input mới" });
    await go.click();
    await expect(page.getByText(/Mất kết nối/)).toBeVisible();
    await go.click();
    await expect(page.getByText(/Kiểm tra lưu trữ: PASS/)).toBeVisible({ timeout: 25_000 });
    expect(keys).toHaveLength(2);
    expect(keys[1]).toBe(keys[0]);
  });
  test("text typed while an input is evaluated stays", async ({ page }) => {
    await page.route("**/api/support/requests", async (route) => {
      if (route.request().method() === "POST") await new Promise((resolve) => setTimeout(resolve, 1500));
      await route.continue();
    });
    await judge(page, "VPN không kết nối");
    await page.getByRole("button", { name: "Đánh giá input mới" }).click();
    await expect(page.getByText("Đang kiểm tra tình huống mới")).toBeVisible();
    await page.getByLabel("Yêu cầu tự do").fill("Tình huống thứ hai");
    await expect(page.getByText(/Kiểm tra lưu trữ: PASS/)).toBeVisible({ timeout: 25_000 });
    await expect(page.getByRole("button", { name: "Đánh giá input mới" })).toBeEnabled();
    await expect(page.getByLabel("Yêu cầu tự do")).toHaveValue("Tình huống thứ hai");
  });
});
