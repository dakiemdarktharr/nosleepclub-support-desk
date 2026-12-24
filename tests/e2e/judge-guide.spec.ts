import { expect, freshTest as test, type Page } from "./fixtures";
import { employeeIdentity, fillEmployeeIdentity, startTour, openFromMenu, openFilters } from "./intake-helpers";

for (const viewport of [{ width: 1280, height: 600 }, { width: 844, height: 390 }, { width: 390, height: 844 }]) {
  test(`tour leaves header navigation reachable at ${viewport.width}x${viewport.height}`, async ({ page }) => {
    await page.setViewportSize(viewport);
    await startTour(page);
    const tip = page.getByRole("region", { name: "Hướng dẫn thao tác" });
    await expect(tip).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
    const home = page.getByRole("link", { name: "VNG Support", exact: true });
    await home.scrollIntoViewIfNeeded();
    await expect.poll(async () => {
      const header = await page.locator(".site-header").boundingBox();
      const box = await tip.boundingBox();
      return header && box ? box.y >= header.y + header.height : false;
    }).toBe(true);
    // A real click must work with the tour open, without force or dismissing it.
    await home.click({ timeout: 5000 });
    await expect(page.getByRole("button", { name: "Hỏi Navi", exact: true })).toBeVisible();
    await expect(tip).not.toBeVisible();
  });
}

async function departmentGuideGeometry(page: Page) {
  return page.evaluate(() => {
    const department = document.querySelector('select[aria-label="Phòng ban"]');
    const employeeId = document.querySelector('input[aria-label="Mã nhân viên"]');
    const ring = document.querySelector(".guide-target-ring");
    if (!department || !employeeId || !ring) return null;
    const field = department.getBoundingClientRect();
    const id = employeeId.getBoundingClientRect();
    const highlight = ring.getBoundingClientRect();
    return {
      ringTracksDepartment:
        Math.abs(highlight.left - (field.left - 4)) < 2 &&
        Math.abs(highlight.top - (field.top - 4)) < 2 &&
        Math.abs(highlight.width - (field.width + 8)) < 2 &&
        Math.abs(highlight.height - (field.height + 8)) < 2,
      ringOverlapsId:
        highlight.left < id.right && highlight.right > id.left &&
        highlight.top < id.bottom && highlight.bottom > id.top,
    };
  });
}

for (const mode of ["Mô tả vấn đề", "Chọn theo danh mục"]) {
  test(`${mode}: department highlight excludes employee ID and follows resizing`, async ({ page }, info) => {
    await startTour(page);
    await page.getByRole("button", { name: mode, exact: true }).click();
    const tip = page.getByRole("region", { name: "Hướng dẫn thao tác" });
    const department = page.getByLabel("Phòng ban", { exact: true });
    const employeeId = page.getByLabel("Mã nhân viên", { exact: true });
    await expect(tip).toContainText("Chọn phòng ban");
    const originalViewport = page.viewportSize()!;
    for (const viewport of [originalViewport, { width: 320, height: 568 }, { width: 844, height: 390 }]) {
      await page.setViewportSize(viewport);
      await department.scrollIntoViewIfNeeded();
      await expect.poll(() => departmentGuideGeometry(page)).toEqual({
        ringTracksDepartment: true,
        ringOverlapsId: false,
      });
    }
    await page.setViewportSize(originalViewport);
    await department.scrollIntoViewIfNeeded();
    await expect.poll(() => departmentGuideGeometry(page)).toMatchObject({ ringTracksDepartment: true });
    await page.screenshot({ path: `artifacts/guide-department-${info.project.name}-${mode === "Mô tả vấn đề" ? "freeform" : "structured"}.png` });
    await employeeId.fill("DEMO-42");
    await employeeId.press("Tab");
    await expect(tip).toContainText("Chọn phòng ban");
    await department.selectOption("");
    await expect(tip).toContainText("Chọn phòng ban");
    await employeeId.fill("");
    await department.selectOption("engineering");
    await expect(tip).toContainText("2. Chọn nhóm hỗ trợ");
    await expect(employeeId).toHaveValue("");
  });
}

test("structured sender tour points to the fields before the description", async ({ page }) => {
  await startTour(page);
  const tip = page.getByRole("region", { name: "Hướng dẫn thao tác" });
  await page.getByRole("button", { name: "Chọn theo danh mục", exact: true }).click();
  await expect(tip).toContainText("Chọn phòng ban");
  await fillEmployeeIdentity(page);
  await page.getByLabel("Nhóm hỗ trợ", { exact: true }).selectOption("DATABASE");
  await expect(tip).toContainText("3. Chọn nhu cầu");
  await page.getByLabel("Nhu cầu cụ thể", { exact: true }).selectOption("DATABASE_READ_ACCESS");
  await expect(tip).toContainText("Điền thông tin theo danh mục");
  await expect(page.locator('[data-guide="sender-fields"]')).toBeVisible();
  await tip.getByRole("button", { name: "Tiếp theo", exact: true }).click();
  await expect(tip).toContainText("4. Mô tả tình huống");
  await page.getByLabel("Mô tả yêu cầu", { exact: true }).fill("Xin quyền chỉ đọc dữ liệu demo");
  await expect(tip).toContainText("5. Gửi để xem phản hồi");
});

test("the tour starts only from Help and can be skipped", async ({ page }) => {
  const tip = page.getByRole("region", { name: "Hướng dẫn thao tác" });
  await page.goto("/send-help");
  await expect(page.getByLabel("Mô tả yêu cầu", { exact: true })).toBeVisible();
  await expect(tip).toHaveCount(0);
  await startTour(page);
  await expect(tip).toContainText("1. Chọn cách gửi");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await tip.getByRole("button", { name: "Bỏ qua hướng dẫn", exact: true }).click();
  await expect(tip).toHaveCount(0);
  await page.reload();
  await expect(page.getByLabel("Mô tả yêu cầu", { exact: true })).toBeVisible();
  await expect(tip).toHaveCount(0);
});

test("sender follows actual controls, sees feedback and does not repeat after returning home", async ({ page }, info) => {
  await startTour(page);
  const tip = page.getByRole("region", { name: "Hướng dẫn thao tác" });
  await expect(tip).toContainText("1. Chọn cách gửi");
  await page.getByRole("button", { name: "Mô tả vấn đề", exact: true }).click();
  await expect(tip).toContainText("Chọn phòng ban");
  await fillEmployeeIdentity(page);
  await expect(tip).toContainText("2. Chọn nhóm hỗ trợ");
  await page.getByLabel("Nhóm hỗ trợ", { exact: true }).selectOption("NETWORK_VPN");
  await expect(tip).toContainText("4. Mô tả tình huống");
  await page.getByLabel("Mô tả yêu cầu", { exact: true }).fill("VPN không kết nối");
  await expect(tip).toContainText("5. Gửi để xem phản hồi");
  await expect(page.getByLabel("Mô tả yêu cầu", { exact: true })).toBeFocused();
  await page.screenshot({ path: `artifacts/judge-sender-${info.project.name}.png` });
  await page.getByRole("button", { name: "Gửi", exact: true }).click();
  await expect(tip).toContainText("Kiểm tra phản hồi");
  await tip.getByRole("button", { name: "Tiếp theo" }).click();
  await expect(tip).toContainText("Xác nhận hoặc lưu hội thoại");
  await page.getByRole("button", { name: "Xác nhận và gửi yêu cầu" }).click();
  await expect(tip).toContainText("Theo dõi kết quả");
  await tip.getByRole("button", { name: "Tiếp theo" }).click();
  await expect(tip).toContainText("Thử các lựa chọn hỗ trợ");
  await page.getByRole("button", { name: "C. Giải thích bước này" }).click();
  await expect(tip).toContainText("Tiếp tục hỏi hoặc bổ sung");
  await expect(page.getByRole("heading", { name: "Giải thích bước 1" })).toBeVisible();
  await page.getByLabel("Hỏi tiếp", { exact: true }).fill("VPN vẫn không kết nối");
  await expect(tip).toContainText("Gửi nội dung tiếp theo");
  await page.getByRole("button", { name: "Gửi câu hỏi", exact: true }).click();
  await expect(tip).toContainText("Xem lại toàn bộ quá trình");
  await page.getByText("Lịch sử yêu cầu và hướng dẫn", { exact: true }).click();
  await expect(tip).not.toBeVisible();
  await page.getByRole("link", { name: "VNG Support", exact: true }).click();
  await openFromMenu(page, "Gửi yêu cầu");
  await expect(tip).not.toBeVisible();
  await page.reload();
  await expect(tip).not.toBeVisible();
});

test("reviewer tour is independent and never executes a decision automatically", async ({ page, request }, info) => {
  const response = await request.post("/api/support/requests", { data: {
    ...employeeIdentity, rawText: "Mở port 3389 public", mode: "freeform", serviceGroup: "OTHER", confirmed: true, idempotencyKey: crypto.randomUUID(),
  } });
  expect(response.ok()).toBe(true);
  const { data: row } = await response.json();
  await startTour(page);
  const tip = page.getByRole("region", { name: "Hướng dẫn thao tác" });
  await expect(tip).toBeVisible();
  await page.getByRole("link", { name: "VNG Support", exact: true }).click();
  await openFromMenu(page, "Gửi yêu cầu");
  await expect(tip).not.toBeVisible();
  await page.getByRole("link", { name: "VNG Support", exact: true }).click();
  await openFromMenu(page, "Bàn hỗ trợ");
  await expect(tip).toContainText("1. Tìm yêu cầu cần xử lý");
  await openFilters(page);
  await page.getByLabel("Hiển thị", { exact: true }).selectOption("all");
  await expect(tip).toContainText("2. Mở một hồ sơ");
  await page.locator(`a[href="/review?requestId=${row.id}"]`).click();
  await expect(tip).toContainText("3. Đọc yêu cầu");
  await tip.getByRole("button", { name: "Tiếp theo" }).click();
  await page.getByLabel("Tin nhắn cho người gửi").fill("Dừng yêu cầu demo để kiểm tra nhật ký.");
  await expect(tip).toContainText("5. Chọn quyết định phù hợp");
  const unchanged = (await (await request.get(`/api/support/requests/${row.id}`)).json()).data;
  expect(unchanged.status).toBe("ESCALATED");
  await page.screenshot({ path: `artifacts/judge-reviewer-${info.project.name}.png` });
  await page.getByRole("button", { name: "Dừng xử lý", exact: true }).click();
  await expect(tip).toContainText("6. Kiểm tra nhật ký");
  await page.getByRole("button", { name: "Xem lịch sử & bằng chứng", exact: true }).click();
  await expect(page.locator("#request-audit")).toBeVisible();
  await expect(page.locator("#request-audit")).toContainText("Dừng yêu cầu demo để kiểm tra nhật ký.");
  await tip.getByRole("button", { name: "Hoàn tất hướng dẫn" }).click();
  await page.getByRole("link", { name: "VNG Support", exact: true }).click();
  await openFromMenu(page, "Bàn hỗ trợ");
  await expect(tip).not.toBeVisible();
});

test("the tour can be started again from a fresh tab", async ({ page, context }) => {
  await startTour(page);
  await page.close();
  const fresh = await context.newPage();
  await startTour(fresh);
  await expect(fresh.getByRole("region", { name: "Hướng dẫn thao tác" })).toContainText("1. Chọn cách gửi");
});
