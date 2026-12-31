import { expect, test } from "./fixtures";
import { openFromMenu } from "./intake-helpers";

for (const [name, destination] of [
  ["Đăng nhập", "/login"],
  ["Bàn hỗ trợ", "/review"],
  ["Gửi yêu cầu", "/guest"],
] as const) {
  test(`the same switchboard travels to ${destination}, home and back`, async ({ page }) => {
    await page.goto("/");
    await page.locator(".exchange-canvas").evaluate(element => { (window as Window & { stage?: Element }).stage = element; });
    const sameStage = () => page.evaluate(() => document.querySelector(".exchange-canvas") === (window as Window & { stage?: Element }).stage);
    await openFromMenu(page, name);
    await expect(page).toHaveURL(new RegExp(`${destination}$`));
    expect(await sameStage()).toBe(true);
    await page.getByRole("link", { name: "VNG Support", exact: true }).click();
    await expect(page).toHaveURL(/\/$/);
    await expect(page.getByRole("button", { name: "Hỏi Navi", exact: true })).toBeVisible();
    await page.goBack();
    await expect(page).toHaveURL(new RegExp(`${destination}$`));
    expect(await sameStage()).toBe(true);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  });
}

test("buttons respond to pointer and keyboard", async ({ page }, info) => {
  await page.goto("/guest");
  const button = page.getByRole("button", { name: "Gửi", exact: true });
  await expect(button).toHaveCSS("transform", "none");
  if (info.project.name === "chromium") {
    await button.hover();
    await expect(button).toHaveCSS("background-color", "rgb(255, 115, 64)");
  }
  await button.focus();
  await page.keyboard.down("Space");
  await expect(button).toHaveCSS("transform", "matrix(0.985, 0, 0, 0.985, 0, 2)");
  await page.keyboard.up("Space");
  await expect(button).toHaveCSS("transform", "none");
});

test("reduced motion keeps navigation instant and retains a static, labelled AI progress bar", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  await page.getByRole("link", { name: "Hỏi Navi", exact: true }).click();
  await expect(page).toHaveURL(/\/guest$/);
  let release!: () => void;
  const gate = new Promise<void>(resolve => { release = resolve; });
  await page.route("**/api/support/preview", async route => { await gate; await route.continue(); });
  await page.getByLabel("Mô tả yêu cầu", { exact: true }).fill("DNS là gì?");
  await page.getByRole("button", { name: "Gửi", exact: true }).click();
  const progress = page.getByRole("progressbar", { name: "Đang chờ phản hồi" });
  await expect(progress).toBeVisible();
  await expect(progress).not.toHaveAttribute("aria-valuenow");
  await expect(progress.locator("span")).toHaveCSS("animation-name", "none");
  release();
  await expect(progress).toHaveCount(0);
});

test("AI pending survives slow responses, clears on failure and keeps the draft for retry", async ({ page }, info) => {
  await page.goto("/guest");
  let release!: () => void;
  const gate = new Promise<void>(resolve => { release = resolve; });
  await page.route("**/api/support/preview", async route => {
    await gate;
    await route.fulfill({ status: 503, json: { success: false, error: { message: "Dịch vụ tạm thời gián đoạn. Vui lòng thử lại." } } });
  });
  const input = page.getByLabel("Mô tả yêu cầu", { exact: true });
  await input.fill("VPN liên tục ngắt kết nối. Hướng dẫn tôi kiểm tra an toàn.");
  await page.getByRole("button", { name: "Gửi", exact: true }).click();
  await expect(page.getByRole("progressbar")).toBeVisible();
  await expect(input).toBeDisabled();
  await page.locator(".ai-pending").scrollIntoViewIfNeeded();
  await page.locator(".ai-progress > span").evaluate(element => {
    for (const animation of element.getAnimations()) { animation.pause(); animation.currentTime = 650; }
  });
  await page.locator(".ai-pending").screenshot({ path: `artifacts/motion-ai-card-${info.project.name}.png` });
  await page.screenshot({ path: `artifacts/motion-ai-${info.project.name}.png`, fullPage: true });
  release();
  await expect(page.getByRole("main").getByRole("alert")).toContainText("gián đoạn");
  await expect(page.getByRole("progressbar")).toHaveCount(0);
  await expect(input).toHaveValue("VPN liên tục ngắt kết nối. Hướng dẫn tôi kiểm tra an toàn.");
  await expect(input).toBeEnabled();
  await page.unroute("**/api/support/preview");
  await page.getByRole("button", { name: "Gửi", exact: true }).click();
  await expect(page.locator('[data-guide="sender-confirm"]')).toBeEnabled();
  await expect(page.getByRole("progressbar")).toHaveCount(0);
});

test("request skeleton resolves to the original record and followup shows AI progress", async ({ page, request }, info) => {
  const saved = await request.post("/api/support/requests", { data: { mode: "freeform", requesterMode: "guest", serviceGroup: "OTHER", rawText: "Máy in báo kẹt giấy. Tôi nên kiểm tra gì trước?", fields: {}, confirmed: true, idempotencyKey: crypto.randomUUID() } });
  expect(saved.status()).toBe(201);
  const row = (await saved.json()).data;
  let release!: () => void;
  const gate = new Promise<void>(resolve => { release = resolve; });
  await page.route(`**/api/support/requests/${row.id}`, async route => { await gate; await route.continue(); });
  await page.goto(`/requests/${row.id}`);
  const requestSkeleton = page.locator(".content-skeleton").filter({ hasText: "Đang tải yêu cầu…" });
  await expect(requestSkeleton).toBeVisible();
  await page.screenshot({ path: `artifacts/motion-skeleton-${info.project.name}.png`, fullPage: true, animations: "disabled" });
  release();
  await expect(requestSkeleton).toHaveCount(0);
  await expect(page.getByText(row.originalQuestion, { exact: true })).toBeVisible();
  let releaseFollowup!: () => void;
  const followupGate = new Promise<void>(resolve => { releaseFollowup = resolve; });
  await page.route(`**/api/support/requests/${row.id}/conversation`, async route => { await followupGate; await route.continue(); });
  await page.getByLabel("Hỏi tiếp", { exact: true }).fill("Tôi chưa làm được, nhờ nhân viên hỗ trợ.");
  await page.getByRole("button", { name: "Gửi câu hỏi", exact: true }).click();
  await expect(page.getByRole("progressbar")).toBeVisible();
  releaseFollowup();
  await expect(page.getByRole("progressbar")).toHaveCount(0);
  await expect(page.getByText("Trạng thái:")).toContainText("Đang chờ nhân viên");
});

test("changing the reduced-motion preference mid-move leaves the page usable", async ({ page }) => {
  await page.goto("/");
  await openFromMenu(page, "Đăng nhập");
  await page.emulateMedia({ reducedMotion: "reduce" });
  await expect(page.getByLabel("ID nhân viên", { exact: true })).toBeEditable();
  await expect.poll(() => page.evaluate(() => document.getAnimations().length)).toBe(0);
});

test("a stalled API releases the pending UI at the deadline without clearing the draft", async ({ page }) => {
  await page.goto("/guest");
  await page.clock.install();
  await page.route("**/api/support/preview", () => { /* Fault injection: no headers/body arrive. */ });
  const input = page.getByLabel("Mô tả yêu cầu", { exact: true });
  await input.fill("DNS là gì?");
  await page.getByRole("button", { name: "Gửi", exact: true }).click();
  await expect(page.getByRole("progressbar")).toBeVisible();
  await page.clock.fastForward(60_001);
  await expect(page.getByRole("main").getByRole("alert")).toContainText("Hết thời gian chờ xác nhận");
  await expect(page.getByRole("progressbar")).toHaveCount(0);
  await expect(input).toBeEditable();
  await expect(input).toHaveValue("DNS là gì?");
});

test("the first visit shows a short loading screen once, and no tour opens by itself", async ({ page }) => {
  await page.goto("/");
  await page.evaluate(() => sessionStorage.clear());
  await page.context().addInitScript(() => { if (!sessionStorage.getItem("cleared")) { sessionStorage.clear(); sessionStorage.setItem("cleared", "1"); } });
  const visitor = await page.context().newPage();
  await visitor.goto("/");
  await expect(visitor.locator(".loader")).toBeVisible();
  // The cord and every part of its plug stay joined while they slide to the socket.
  const gaps = await visitor.locator(".loader-plug").evaluate(plug => [0, 400, 750, 1500].flatMap(time => {
    plug.getAnimations().forEach(animation => { animation.currentTime = time; });
    const parts = [...plug.children].map(part => part.getBoundingClientRect()).sort((a, b) => a.left - b.left);
    return parts.slice(1).map((part, index) => part.left - parts[index].right);
  }));
  expect(gaps).toHaveLength(16);
  expect(Math.max(...gaps)).toBeLessThan(0);
  await expect(visitor.locator(".loader")).toHaveCount(0, { timeout: 6000 });
  await visitor.getByLabel("Bạn đang gặp vấn đề gì?").click();
  // Going away and back inside the app is still the same visit.
  await openFromMenu(visitor, "Bàn hỗ trợ");
  await expect(visitor.getByRole("heading", { name: "Tiếp nhận hỗ trợ", exact: true })).toBeVisible();
  await visitor.goBack();
  await expect(visitor.getByLabel("Bạn đang gặp vấn đề gì?")).toBeVisible();
  await expect(visitor.locator(".loader")).toHaveCount(0, { timeout: 1000 });
  await visitor.reload();
  await expect(visitor.getByLabel("Bạn đang gặp vấn đề gì?")).toBeVisible();
  await expect(visitor.locator(".loader")).toBeHidden();
  await openFromMenu(visitor, "Bàn hỗ trợ");
  await expect(visitor.getByRole("heading", { name: "Tiếp nhận hỗ trợ", exact: true })).toBeVisible();
  await expect(visitor.getByRole("region", { name: "Hướng dẫn thao tác" })).toHaveCount(0);
});
