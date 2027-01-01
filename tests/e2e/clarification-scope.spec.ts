import { expect, test, type Page } from "./fixtures";

async function preview(page: Page, text: string) {
  await page.goto("/guest");
  await page.getByLabel("Mô tả yêu cầu", { exact: true }).fill(text);
  const response = page.waitForResponse(r => r.url().endsWith("/api/support/preview"));
  await page.getByRole("button", { name: "Gửi", exact: true }).click();
  const result = (await (await response).json()).data;
  const region = page.getByRole("region", { name: "Kiểm tra dữ kiện" });
  await expect(region).toBeVisible();
  return { result, region };
}

test("a restart question does not trigger a smoke alert", async ({ page }) => {
  const { region, result } = await preview(page, "Máy tính có khởi động lại được không?");
  await expect(region).not.toContainText("Không chờ phản hồi trong ứng dụng");
  expect(result.canonical.intentLabel).toBe("DEVICE_RESTART_GUIDANCE");
  await expect(region).toContainText(result.assistance.summary);
});

test("smoke during startup still gets emergency instructions", async ({ page }) => {
  const { region } = await preview(page, "Máy in có khói khi khởi động");
  await expect(region).toContainText("Không chờ phản hồi trong ứng dụng");
});

test("clarifying the location in both fields keeps the HR request together", async ({ page, request }) => {
  const res = await request.post("/api/support/requests", {
    data: { requesterMode: "guest", rawText: "Điều hòa bị hỏng", confirmed: true, idempotencyKey: crypto.randomUUID() },
  });
  const row = (await res.json()).data;
  expect(row.status).toBe("NEEDS_INFORMATION");
  await page.goto("/requests/" + row.id);
  await page.getByRole("textbox", { name: /^Vị trí/ }).fill("Khu A");
  await page.getByLabel("Thông tin làm rõ", { exact: true }).fill("Khu A, tầng 2");
  const response = page.waitForResponse(r => r.url().endsWith("/clarification"));
  await page.getByRole("button", { name: "Gửi bổ sung" }).click();
  expect((await (await response).json()).data.decision).toMatchObject({ division: "HR", action: "ESCALATE" });
  await expect(page.getByRole("button", { name: "Gửi bổ sung" })).toHaveCount(0);
});

for (const failure of ["network", "server", "malformed"]) {
  test("waits for a verified scope after a " + failure + " failure", async ({ page }) => {
    let recover = false, reads = 0;
    await page.route("**/api/identity/session", route => {
      if (recover) return route.fulfill({ json: { success: true, data: { canReviewIds: true } } });
      if (failure === "network") return route.abort();
      if (failure === "server") return route.fulfill({ status: 503, json: { success: false } });
      return route.fulfill({ json: { success: true, data: {} } });
    });
    await page.route("**/api/support/requests?*", route => {
      reads++;
      return route.fulfill({ json: { success: true, data: { items: [], total: 47, nextCursor: null } } });
    });
    await page.goto("/review");
    const retry = page.getByRole("button", { name: "Thử tải lại", exact: true });
    const label = page.locator(".it-scope-note");
    await expect(retry.or(label)).toBeVisible();
    await expect(label).toHaveCount(0);
    expect(reads).toBe(0);
    recover = true;
    await retry.click();
    await expect(label).toContainText("Đang xem hồ sơ đã lưu");
    const total = page.locator("h2").filter({ hasText: "Yêu cầu phù hợp" });
    await expect(total).toContainText("47");
    // A transient failure after verification must not relabel this queue.
    recover = false;
    const checked = failure === "network"
      ? page.waitForEvent("requestfailed", r => r.url().endsWith("/api/identity/session"))
      : page.waitForResponse("**/api/identity/session");
    await page.evaluate(() => window.dispatchEvent(new Event("focus")));
    await checked;
    await page.evaluate(() => new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
    await expect(label).toContainText("Đang xem hồ sơ đã lưu");
    await expect(total).toContainText("47");
  });
}

test("a hidden incident site cannot produce a blank preview", async ({ page }) => {
  let calls = 0;
  page.on("request", r => { if (r.url().endsWith("/api/support/preview")) calls++; });
  await page.goto("/guest");
  const description = page.getByLabel("Mô tả yêu cầu", { exact: true });
  await description.fill("Sự cố sập mạng");
  const site = page.getByLabel("Khu vực sự cố", { exact: true });
  await site.fill("DEMO-HQ");
  await description.clear();
  await expect(site).toBeHidden();
  await page.getByRole("button", { name: "Gửi", exact: true }).click();
  await expect(page.getByText("Nhập mô tả yêu cầu hoặc chọn một nhu cầu cụ thể trong danh mục.")).toBeVisible();
  expect(calls).toBe(0);
});

test("the printer guide targets the remaining symptom", async ({ page }) => {
  const { region } = await preview(page, "Máy in đang offline, không hết giấy");
  await expect(region).toContainText("Máy in đang offline. Kiểm tra nguồn");
  await expect(region).not.toContainText("nạp đúng loại");
});

test("the server rejects an incident code as the only content", async ({ request }) => {
  for (const path of ["preview", "requests"]) {
    const res = await request.post("/api/support/" + path, { data: {
      requesterMode: "guest", rawText: "", fields: { incidentSite: "DEMO-HQ" },
      confirmed: path === "requests", idempotencyKey: crypto.randomUUID(),
    } });
    expect.soft(res.status()).toBe(422);
  }
});

test("staff pages stay closed until a session check succeeds on focus", async ({ page }) => {
  let available = false;
  await page.route("**/api/identity/session", route => available
    ? route.fulfill({ json: { success: true, data: { canReviewIds: false } } })
    : route.abort());
  for (const path of ["/audit", "/verify", "/review?groupId=demo"]) {
    available = false;
    await page.goto(path);
    const label = page.locator(".it-scope-note");
    const retry = page.getByRole("button", { name: "Thử tải lại", exact: true });
    await expect(retry.or(label).first()).toBeVisible();
    await expect.soft(label).toHaveCount(0);
    available = true;
    await page.evaluate(() => window.dispatchEvent(new Event("focus")));
    await expect(label).toContainText("Dữ liệu mẫu");
  }
});

for (const text of ["co khoi dong co may phat", "co khoi luong lon"]) {
  test("ambiguous unaccented reports stay urgent: " + text, async ({ page }) => {
    const { region, result } = await preview(page, text);
    expect(result.decision.ruleIds).toContain("COMPANY-WORKPLACE_SAFETY-URGENT");
    await expect(region).toContainText("Không chờ phản hồi trong ứng dụng");
  });
}
