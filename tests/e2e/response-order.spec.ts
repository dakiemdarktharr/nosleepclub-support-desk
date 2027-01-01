import { expect, test, type Page } from "./fixtures";

async function settle(page: Page) {
  await page.evaluate(() => new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
}

test("manual refresh cannot roll back a completion", async ({ page, request }) => {
  const created = await request.post("/api/support/requests", { data: {
    requesterMode: "guest", rawText: "VPN không kết nối", fields: {}, confirmed: true, idempotencyKey: crypto.randomUUID(),
  } });
  const { data: row } = await created.json();
  await page.goto(`/requests/${row.id}`);
  const done = page.getByRole("button", { name: "A. Tôi đã làm được" });
  await expect(done).toBeVisible();
  const path = `/api/support/requests/${row.id}`;
  let release!: () => void;
  const held = new Promise<void>(resolve => { release = resolve; });
  await page.route("**" + path, async route => {
    await held;
    await route.fulfill({ json: { success: true, data: row } });
  });
  const sent = page.waitForRequest("**" + path);
  await page.getByRole("button", { name: "Tải lại yêu cầu", exact: true }).click();
  await sent;
  await done.click();
  await expect(page.getByText("Trạng thái:")).toContainText("Đã hoàn tất");
  const response = page.waitForResponse("**" + path);
  release();
  await (await response).finished();
  await settle(page);
  await expect(page.getByText("Trạng thái:")).toContainText("Đã hoàn tất");
  await expect(done).toHaveCount(0);
});

test("sending a review message keeps the linked outage update visible", async ({ page, request }) => {
  const site = "DEMO-" + crypto.randomUUID().slice(0, 8).toUpperCase();
  const created = await request.post("/api/support/requests", { data: {
    requesterMode: "guest", rawText: "Mất mạng văn phòng", fields: { incidentSite: site },
    confirmed: true, idempotencyKey: crypto.randomUUID(),
  } });
  const { data: row } = await created.json();
  expect(row.incidentId).toBeTruthy();
  const group = (await (await request.get("/api/review/incidents")).json()).data
    .find((item: { id: string }) => item.id === row.incidentId);
  const published = await request.post("/api/review/incidents", { data: {
    id: group.id, version: group.version, updateId: crypto.randomUUID(), state: "INVESTIGATING",
  } });
  expect(published.ok()).toBe(true);
  await page.goto(`/review?requestId=${row.id}`);
  await page.getByRole("button", { name: "Xem lịch sử & bằng chứng" }).click();
  const incident = page.getByRole("region", { name: "Cập nhật sự cố chung" });
  await expect(incident).toContainText("Nhân viên hỗ trợ đang kiểm tra");
  await page.getByLabel("Tin nhắn cho người gửi").fill("Chúng tôi đang tiếp nhận yêu cầu của bạn.");
  await page.getByRole("button", { name: "Gửi cho người gửi", exact: true }).click();
  await expect(page.getByText(/Đã gửi tin nhắn vào hồ sơ người gửi/)).toBeVisible();
  await page.getByRole("tab", { name: "Thông tin & bằng chứng" }).click();
  await expect(incident).toContainText("Nhân viên hỗ trợ đang kiểm tra");
});

for (const field of ["Mã đơn", "Khóa theo dõi"]) {
  test(`editing ${field} discards the previous identity tracking response`, async ({ page }) => {
    const path = "**/api/identity/applications/demo-a";
    let release!: () => void;
    const held = new Promise<void>(resolve => { release = resolve; });
    await page.route(path, async route => {
      await held;
      await route.fulfill({ json: { success: true, data: {
        id: "demo-a", fullName: "Synthetic A", jobName: "Demo", status: "APPROVED", scopes: [], employeeId: "DEMO-A",
      } } });
    });
    await page.goto("/identity/track");
    await page.getByLabel("Mã đơn", { exact: true }).fill("demo-a");
    await page.getByLabel("Khóa theo dõi", { exact: true }).fill("test-value-a");
    const sent = page.waitForRequest(path);
    await page.getByRole("button", { name: "Xem trạng thái" }).click();
    await sent;
    await page.getByLabel(field, { exact: true }).fill("demo-b");
    const received = page.waitForResponse(path);
    release();
    await (await received).finished();
    await settle(page);
    await expect(page.getByRole("button", { name: "Xem trạng thái" })).toBeEnabled();
    await expect(page.locator(".identity-result")).toHaveCount(0);
  });
}
