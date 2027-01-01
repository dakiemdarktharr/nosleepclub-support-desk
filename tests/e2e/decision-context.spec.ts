import { expect, test, type Page } from "./fixtures";

test("a prior battery guide is history after the workflow changes", async ({ page, request }) => {
  const post = async (path: string, data: object) => {
    const res = await request.post("/api/support/requests" + path, { data });
    expect(res.ok()).toBe(true);
    return (await res.json()).data;
  };
  const first = await post("", { requesterMode: "guest", rawText: "Pin tụt nhanh", confirmed: true, idempotencyKey: crypto.randomUUID() });
  const explained = await post("/" + first.id + "/feedback", { choice: "EXPLAIN", step: 0, version: first.version });
  const pending = await post("/" + first.id + "/conversation", { question: "Pipeline staging failed", version: explained.version });
  const row = await post("/" + first.id + "/clarification", { version: pending.version, fields: { repository: "org/app", pipeline: "build" } });
  expect(row.decision.handlingMode).toBe("SIMULATED_WORKFLOW");
  await page.goto("/requests/" + row.id);
  const history = page.locator("details").filter({ has: page.locator('[data-guide="sender-history"]') });
  await expect(history).toBeVisible();
  await expect.soft(page.getByRole("button", { name: /Tôi đã làm được/ })).toHaveCount(0);
  await expect.soft(page.locator('[data-guide="sender-followup"]')).toHaveCount(0);
  await expect.soft(page.locator('[aria-label="Kết quả quyết định"]').first()).toBeVisible();
  await expect.soft(page.getByRole("heading", { name: /Giải thích bước 1/ })).toHaveCount(0);
  await history.locator("summary").first().click();
  await expect.soft(history).toContainText(first.assistance[0].summary);
  await expect(history).toContainText(explained.stepExplanations[0].text);
});

test("preview and reviewer keep free text identifiers while localizing actual options", async ({ page }) => {
  await page.goto("/guest");
  await page.getByRole("button", { name: "Chọn theo danh mục" }).click();
  await page.getByLabel("Nhóm hỗ trợ", { exact: true }).selectOption("CI_CD");
  await page.getByLabel("Nhu cầu cụ thể", { exact: true }).selectOption("PIPELINE_FAILED");
  const field = (label: string) => page.locator('[data-guide="sender-fields"] label').filter({ hasText: label }).first();
  await field("Kho mã nguồn").locator("input").fill("other");
  await field("Quy trình triển khai").locator("input").fill("read");
  await field("Môi trường").locator("select").selectOption("staging");
  await page.getByRole("button", { name: "Gửi", exact: true }).click();
  await page.locator(".understood summary").click();
  for (const [name, value] of [["Kho mã nguồn", "other"], ["Quy trình triển khai", "read"]]) {
    const item = page.locator(".understood dl > div").filter({ hasText: name });
    expect.soft(await item.locator("dd").innerText()).toBe(value);
  }
  const saved = page.waitForResponse(res => res.url().endsWith("/api/support/requests") && res.request().method() === "POST");
  await page.getByRole("button", { name: "Xác nhận và gửi yêu cầu" }).click();
  const row = (await (await saved).json()).data;
  await page.waitForURL("**/requests/" + row.id);
  await page.goto("/review?requestId=" + row.id);
  await page.getByRole("button", { name: "Xem lịch sử & bằng chứng" }).click();
  const fields = page.locator("#it-panel-evidence .it-request-fields");
  await expect(fields).toBeVisible();
  await expect(fields).toContainText("Kiểm thử");
  for (const list of [fields, page.locator(".it-intake .it-request-fields")]) {
    for (const [name, value] of [["Kho mã nguồn", "other"], ["Quy trình triển khai", "read"]]) {
      expect.soft(await list.locator("div").filter({ hasText: name }).locator("dd").innerText()).toBe(value);
    }
  }
});

async function receipts(page: Page) {
  const calls: string[] = [];
  const receipt = (id: string) => ({ json: { success: true, data: {
    fullName: "Demo " + id, jobName: "Test", scopes: [], status: "PENDING",
  } } });
  await page.route("**/api/identity/applications/*", route => {
    const id = route.request().url().split("/").at(-1)!;
    calls.push(id);
    if (route.request().headers()["x-tracking-token"] !== "fake-" + id) return route.fulfill({ status: 403 });
    return route.fulfill(receipt(id));
  });
  const change = (hash: string) => page.evaluate(value => { window.location.hash = value; }, hash);
  return { calls, receipt, change };
}

test("changing receipt fragments updates both inputs, results and subsequent refresh", async ({ page }) => {
  const { calls, change } = await receipts(page);
  const result = page.locator(".identity-result");
  await page.goto("/identity/track#id=test-A&token=fake-test-A");
  await expect(result).toContainText("Demo test-A");
  await change("id=test-B&token=fake-test-B");
  await expect(result).toContainText("Demo test-B");
  await expect(page.getByLabel("Mã đơn")).toHaveValue("test-B");
  await expect(page.getByLabel("Khóa theo dõi")).toHaveValue("fake-test-B");
  await page.getByRole("button", { name: "Xem trạng thái" }).click();
  await expect.poll(() => calls).toEqual(["test-A", "test-B", "test-B"]);
  await page.goBack();
  await expect(result).toContainText("Demo test-A");
  await change("id=test-C");
  await expect(result).toHaveCount(0);
  await expect(page.getByLabel("Khóa theo dõi")).toHaveValue("");
  await change("");
  await expect(page.getByLabel("Mã đơn")).toHaveValue("");
  expect(calls).toEqual(["test-A", "test-B", "test-B", "test-A"]);
});

test("a late receipt cannot replace a newer one after a hash change", async ({ page }) => {
  const { change, receipt } = await receipts(page);
  let release!: () => void;
  const hold = new Promise<void>(resolve => { release = resolve; });
  await page.route("**/api/identity/applications/test-A", async route => {
    await hold;
    await route.fulfill(receipt("test-A"));
  });
  const sent = page.waitForRequest("**/api/identity/applications/test-A");
  await page.goto("/identity/track#id=test-A&token=fake-test-A");
  await sent;
  const response = page.waitForResponse("**/api/identity/applications/test-A");
  try {
    await change("id=test-B&token=fake-test-B");
    await expect(page.locator(".identity-result")).toContainText("Demo test-B");
  } finally {
    release();
    await (await response).finished();
  }
  await page.evaluate(() => new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
  await expect(page.locator(".identity-result")).toContainText("Demo test-B");
});
