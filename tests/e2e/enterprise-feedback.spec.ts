import { expect, test } from "./fixtures";
import { employeeIdentity, fillEmployeeIdentity, openFilters } from "./intake-helpers";

test("affect-only feedback keeps the ticket open until an explicit outcome", async ({ page, request }) => {
  const response = await request.post("/api/support/requests", { data: {
    ...employeeIdentity, rawText: "VPN không kết nối", confirmed: true, idempotencyKey: crypto.randomUUID(),
  } });
  expect(response.status()).toBe(201);
  const { data: row } = await response.json();
  await page.goto(`/requests/${row.id}`);
  for (const text of ["Tôi rất hài lòng.", "Tôi rất bực mình."]) {
    await page.getByLabel("Hỏi tiếp", { exact: true }).fill(text);
    await page.getByRole("button", { name: "Gửi câu hỏi", exact: true }).click();
    await expect(page.getByLabel("Hỏi tiếp", { exact: true })).toHaveValue("");
    await expect(page.getByRole("status").filter({ hasText: "Đã ghi nhận phản hồi" })).toBeVisible();
    await expect(page.getByText("Trạng thái:")).toContainText("Đã có hướng dẫn");
  }
  const saved = (await (await request.get(`/api/support/requests/${row.id}`)).json()).data;
  expect(saved.feedback.map((item: { choice: string }) => item.choice)).toEqual(["COMMENT", "COMMENT"]);
  expect(saved.knowledgeCandidate).toBeUndefined();
  await page.getByLabel("Hỏi tiếp", { exact: true }).fill("Cảm ơn, đã làm được.");
  await page.getByRole("button", { name: "Gửi câu hỏi", exact: true }).click();
  await expect(page.getByText("Trạng thái:")).toContainText("Đã hoàn tất");
});

for (const text of ["tôi không vào acc youtube được", "tôi không vào acc youtube được, làm sao để vào?"]) {
  test(`account help works without question syntax: ${text}`, async ({ page }) => {
    await page.goto("/send-help");
    await fillEmployeeIdentity(page);
    await page.getByLabel("Mô tả yêu cầu", { exact: true }).fill(text);
    await page.getByRole("button", { name: "Gửi", exact: true }).click();
    await expect(page.getByRole("article", { name: "Câu trả lời của trợ lý" })).toContainText("Google");
    await page.getByRole("button", { name: "Lưu và tiếp tục trò chuyện" }).click();
    await expect(page).toHaveURL(/\/requests\//);
    await page.getByLabel("Hỏi tiếp", { exact: true }).fill("tôi không vào được");
    await page.getByRole("button", { name: "Gửi câu hỏi", exact: true }).click();
    await expect(page.getByLabel("Hỏi tiếp", { exact: true })).toHaveValue("");
    await expect(page.getByText("Trạng thái:")).toContainText("Đã có hướng dẫn");
    await page.getByLabel("Hỏi tiếp", { exact: true }).fill("cảm ơn, đã làm được");
    await page.getByRole("button", { name: "Gửi câu hỏi", exact: true }).click();
    await expect(page.getByText("Trạng thái:")).toContainText("Đã hoàn tất");
  });
}
test("reviewer can select separate policy and authority queues", async ({ page }) => {
  const create = async (rawText: string) => {
    const response = await page.request.post("/api/support/requests", { data: { ...employeeIdentity, rawText, confirmed: true, idempotencyKey: crypto.randomUUID() } });
    expect(response.ok(), await response.text()).toBe(true);
    return (await response.json()).data.id as string;
  };
  const security = await create("Open port 3389 public");
  const authority = await create("Cấp quyền admin production");
  await page.goto("/review");
  await openFilters(page);
  const queue = page.getByLabel("Hàng đợi chuyển tiếp");
  await queue.selectOption("OUT_OF_POLICY");
  await expect(page.locator(`.review-list a[href='/review?requestId=${security}']`)).toContainText("Nơi tiếp nhận: Ban IT");
  await expect(page.locator(`.review-list a[href='/review?requestId=${authority}']`)).toHaveCount(0);
  await queue.selectOption("AUTHORITY_REQUIRED");
  await expect(page.locator(`.review-list a[href='/review?requestId=${authority}']`)).toContainText("Cần thẩm quyền");
  await expect(page.locator(`.review-list a[href='/review?requestId=${security}']`)).toHaveCount(0);
});
test("the 3D stage lets the page show through and never blocks clicks", async ({ page }) => {
  await page.goto("/");
  const stage = page.locator(".exchange-canvas");
  await expect(stage).toBeAttached();
  await expect(stage).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
  await expect(stage).toHaveCSS("pointer-events", "none");
});
