import { expect, test, type Page } from "./fixtures";

async function mockScope(page: Page) {
  let stored = true;
  const session = (active: boolean) => active
    ? { json: { success: true, data: { id: "demo", canReviewIds: true } } }
    : { status: 401, json: { success: false, error: { code: "AUTHENTICATION_REQUIRED", message: "Signed out" } } };
  await page.route("**/api/identity/session", route => route.fulfill(session(stored)));
  const focus = async (next: boolean) => {
    stored = next;
    await page.evaluate(() => window.dispatchEvent(new Event("focus")));
    await expect(page.locator(".it-scope-note")).toContainText(next ? "Đang xem hồ sơ đã lưu" : "Dữ liệu mẫu");
  };
  const name = () => stored ? "stored" : "sample";
  const count = () => stored ? 47 : 2;
  const get = async (path: string, data: () => unknown) => page.route("**/api/" + path, route =>
    route.fulfill({ json: { success: true, data: data() } }));
  return { focus, get, name, count, session };
}

test("audit events and totals follow sign-out and sign-in with the scope label", async ({ page }) => {
  const { focus, get, name, count } = await mockScope(page);
  await get("support/events?*", () => ({ items: [{
    id: "event", action: "DECISION", actor: "employee-demo", timestamp: "2026-12-30T01:00:00Z",
    requestId: "12345678-1111-4444-8888-222222222222", afterStatus: "AUTO_APPROVED",
    explanation: name() + "-event", ruleIds: [], missingFields: [], safeEvidence: [], requestKind: "GUIDANCE",
    riskLevel: "LOW", bucket: "ROUTINE", approvalStatus: "none", nextStep: "Demo",
  }], total: 1, nextCursor: null }));
  await get("support/metrics", () => ({ total: count(), resolvedFeedback: 0, handoffs: 0, modelFailures: 0, pendingReview: 0 }));
  await page.goto("/audit");
  const events = page.locator(".support-timeline");
  const total = page.locator(".audit-metrics dd").first();
  await expect(events).toContainText("stored-event");
  await expect(total).toHaveText("47");
  await focus(false);
  await expect(events).toContainText("sample-event");
  await expect(total).toHaveText("2");
  await expect(events).not.toContainText("stored-event");
  await focus(true);
  await expect(events).toContainText("stored-event");
  await expect(total).toHaveText("47");
});

test("review queue and filters do not carry stored results into samples", async ({ page }) => {
  const { focus, get, count } = await mockScope(page);
  await get("support/requests?*", () => ({ items: [], total: count(), nextCursor: null }));
  await page.goto("/review");
  const total = page.locator("h2").filter({ hasText: "Yêu cầu phù hợp" }).locator("span").first();
  await expect(total).toHaveText("47");
  const employee = page.locator("#review-employee-id");
  if (!await employee.isVisible()) await page.locator(".it-filter-toggle").click();
  await employee.fill("demo77");
  await expect.poll(() => page.evaluate(() => Object.values(sessionStorage).some(value => value.includes("demo77")))).toBe(true);
  await focus(false);
  await expect(employee).toHaveValue("");
  await expect(total).toHaveText("2");
});

test("a group is read again in the new scope", async ({ page }) => {
  const { focus, get, name } = await mockScope(page);
  await get("review/groups/demo", () => ({
    title: name() + "-group", membership: "demo", replies: [],
    members: [{ id: "12345678-1111-4444-8888-222222222222", status: "ESCALATED", createdAt: "2026-12-30T01:00:00Z", text: "Synthetic" }],
  }));
  await page.goto("/review?groupId=demo");
  await expect(page.getByText("stored-group")).toBeVisible();
  await focus(false);
  await expect(page.getByText("sample-group")).toBeVisible();
  await expect(page.getByText("stored-group")).toHaveCount(0);
});

test("saved Verify history is scoped to the current session", async ({ page }) => {
  const { focus, get, name } = await mockScope(page);
  await get("support/verify-runs", () => [{ id: name() + "-run", pack: "de-a-v3", completed: 2, total: 5 }]);
  await page.goto("/verify");
  const history = page.locator("details").filter({ hasText: "Lịch sử kiểm thử gần đây" });
  await expect(history).toContainText("stored-r");
  await focus(false);
  await expect(history).toContainText("sample-r");
  await expect(history).not.toContainText("stored-r");
});

test("a late focus response cannot revert the newer session", async ({ page }) => {
  const { focus, get, session } = await mockScope(page);
  await get("support/events?*", () => ({ items: [], total: 0, nextCursor: null }));
  await get("support/metrics", () => ({ total: 0, resolvedFeedback: 0, handoffs: 0, modelFailures: 0, pendingReview: 0 }));
  await page.goto("/audit");
  const note = page.locator(".it-scope-note");
  await expect(note).toContainText("Đang xem hồ sơ đã lưu");
  let release!: () => void;
  const hold = new Promise<void>(resolve => { release = resolve; });
  await page.route("**/api/identity/session", async route => {
    await hold;
    await route.fulfill(session(true));
  }, { times: 1 });
  const sent = page.waitForRequest("**/api/identity/session");
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  await sent;
  await focus(false);
  const response = page.waitForResponse("**/api/identity/session");
  release();
  await (await response).finished();
  await page.evaluate(() => new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
  await expect(note).toContainText("Dữ liệu mẫu");
});
