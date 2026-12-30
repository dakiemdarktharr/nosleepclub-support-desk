import { expect, test, type Page } from "./fixtures";

type Watched = Window & { stageDraws: number };
/** Reports the given graphics card and counts what the page draws in WebGL. */
async function useGraphics(page: Page, renderer: string) {
  await page.addInitScript((name) => {
    const watched = window as unknown as Watched, unmaskedRenderer = 0x9246;
    watched.stageDraws = 0;
    const { getParameter, drawElements } = WebGL2RenderingContext.prototype;
    WebGL2RenderingContext.prototype.getParameter = function (key) {
      return key === unmaskedRenderer ? name : getParameter.call(this, key);
    };
    WebGL2RenderingContext.prototype.drawElements = function (...values) {
      watched.stageDraws++;
      return drawElements.apply(this, values);
    };
  }, renderer);
}
const draws = (page: Page) => page.evaluate(() => (window as unknown as Watched).stageDraws);
const ready = "html[data-exchange-ready]";

// Drawing the 3D board on the processor blocked every page for seconds: the guest tracking journey, about
// 15 page loads, grew from 6 s to over 60 s in CI without any single step failing.
test("without a graphics card the still board stays and nothing is drawn while a guest moves around", async ({ page }) => {
  await useGraphics(page, "ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero)), SwiftShader driver)");
  await page.goto("/");
  await expect(page.locator(".board-navi")).toBeVisible();
  await page.getByRole("link", { name: "Hỏi Navi", exact: true }).click();
  await expect(page).toHaveURL(/\/guest$/);
  await page.getByLabel("Mô tả yêu cầu", { exact: true }).fill("VPN không kết nối");
  await page.waitForLoadState("networkidle");
  expect(await draws(page)).toBe(0);
  await expect(page.locator(ready)).toHaveCount(0);
});

test("with a graphics card the 3D board is still drawn", async ({ page }) => {
  await useGraphics(page, "ANGLE (Synthetic Test GPU Direct3D11 vs_5_0 ps_5_0, D3D11)");
  await page.goto("/");
  await expect(page.locator(ready)).toBeAttached({ timeout: 30_000 });
  expect(await draws(page)).toBeGreaterThan(0);
  await expect(page.locator(".board-navi")).toBeHidden();
});
