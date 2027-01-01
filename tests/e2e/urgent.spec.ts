import { expect, test } from "./fixtures";

const urgent = "Không chờ phản hồi trong ứng dụng.";

test("the sender sees the existing urgent instruction in preview and tracking", async ({ page }) => {
  await page.goto("/guest");
  await page.getByLabel("Mô tả yêu cầu", { exact: true }).fill("Có khói ở văn phòng");
  await page.locator('[data-guide="sender-send"]').click();
  await expect(page.locator('[data-guide="sender-confirm"]')).toBeVisible();
  await expect.soft(page.locator(".thread")).toContainText(urgent);
  await page.locator('[data-guide="sender-confirm"]').click();
  await expect(page).toHaveURL(/\/requests\//);
  await expect(page.locator(".thread")).toContainText(urgent);
});

test("a new urgent decision replaces the greeting and keeps it in history", async ({ page, request }) => {
  const res = await request.post("/api/support/requests", { data: {
    rawText: "Xin chào", requesterMode: "guest", fields: {}, confirmed: true, idempotencyKey: crypto.randomUUID(),
  } });
  expect(res.status()).toBe(201);
  const { data } = await res.json();
  await page.goto(`/requests/${data.id}`);
  const answer = page.getByRole("article", { name: "Câu trả lời của trợ lý" });
  await expect(answer).toBeVisible();
  await page.getByLabel("Hỏi tiếp", { exact: true }).fill("Có khói ở văn phòng");
  await page.getByRole("button", { name: "Gửi câu hỏi", exact: true }).click();
  await expect(page.getByLabel("Hỏi tiếp", { exact: true })).toHaveCount(0);
  await expect.soft(page.locator(".thread")).toContainText(urgent);
  await expect.soft(answer).not.toBeVisible();
  await page.locator('[data-guide="sender-history"]').click();
  await expect(page.locator(".history").getByRole("article", { name: "Câu trả lời của trợ lý" })).toBeVisible();
});
