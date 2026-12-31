import type { Page } from "@playwright/test";

export const employeeIdentity = {
  fields: { department: "engineering", employeeId: "EMP-E2E-001" },
};

export async function fillEmployeeIdentity(page: Page) {
  await page.getByLabel("Phòng ban", { exact: true }).selectOption("engineering");
  await page.getByLabel("Mã nhân viên", { exact: true }).fill("EMP-E2E-001");
}

/** Opens a page from the top menu, which is folded behind a button on phones. */
export async function openFromMenu(page: Page, name: "Gửi yêu cầu" | "Theo dõi yêu cầu" | "Bàn hỗ trợ" | "Hướng dẫn" | "Đăng nhập") {
  const menu = page.locator(".menu-button");
  if (await menu.isVisible()) await menu.click();
  await page.locator(".site-header").getByRole("link", { name, exact: true }).click();
}

/** The optional tour starts only from Help. */
export async function startTour(page: Page) {
  await page.goto("/help");
  await page.getByRole("button", { name: "Chỉ tôi cách dùng", exact: true }).click();
  await page.waitForURL(/\/send-help$/);
}

/** On phones the support desk folds its filters behind one button. */
export async function openFilters(page: Page) {
  const toggle = page.locator(".it-filter-toggle");
  await toggle.waitFor({ state: "attached" });
  if (await toggle.isVisible() && await toggle.getAttribute("aria-expanded") === "false") await toggle.click();
}
