import { expect, test, type Page } from "./fixtures";

const guest = (rawText: string) => ({ requesterMode: "guest", rawText, confirmed: true, idempotencyKey: crypto.randomUUID() });

async function followUp(page: Page, question: string) {
  const first = await page.request.post("/api/support/requests", { data: guest("VPN không kết nối") });
  expect(first.status()).toBe(201);
  const { id } = (await first.json()).data;
  await page.goto("/requests/" + id);
  await page.getByLabel("Hỏi tiếp", { exact: true }).fill(question);
  const response = page.waitForResponse(r => r.url().endsWith("/conversation"));
  await page.getByRole("button", { name: "Gửi câu hỏi", exact: true }).click();
  const result = await response;
  expect(result.ok()).toBe(true);
  return (await result.json()).data;
}

for (const question of ["The VPN is broken again. It was fixed.", "Đừng nối máy cho nhân viên."]) {
  test("the conversation stays open: " + question, async ({ page }) => {
    const row = await followUp(page, question);
    expect(row.status).toBe("AUTO_APPROVED");
    expect(row.knowledgeCandidate).toBeUndefined();
    await page.reload();
    await expect(page.getByLabel("Hỏi tiếp", { exact: true })).toBeVisible();
  });
}

test("a leave question after VPN guidance gets its own HR guide", async ({ page }) => {
  const row = await followUp(page, "Tôi chưa hiểu cách làm đơn nghỉ phép, bạn giúp được không?");
  expect(row.canonical.intentLabel).toBe("HR_LEAVE");
  expect(row.supportNeed.reportedFailedRounds).toBe(0);
  await expect(page.getByText(row.assistance.at(-1).summary, { exact: true }).first()).toBeVisible();
});

const github = "Xin read-only repo demo/docs trên GitHub để kiểm tra hướng dẫn thử nghiệm.";
const jira = "Xin role Developer trong Jira project DEMO để xử lý công việc thử nghiệm.";
async function propose(page: Page) {
  const res = page.waitForResponse(r => r.url().endsWith("/api/support/preview"));
  await page.getByRole("button", { name: "Gửi", exact: true }).click();
  return (await (await res).json()).data;
}
for (const edit of ["jira", "shorter", "empty", "unchanged", "structured"]) {
  test("a duration proposal belongs to the original description: " + edit, async ({ page }) => {
    await page.goto("/guest");
    const text = page.getByLabel("Mô tả yêu cầu", { exact: true });
    if (edit === "structured") {
      await page.getByRole("button", { name: "Chọn theo danh mục" }).click();
      await page.getByLabel("Nhóm hỗ trợ", { exact: true }).selectOption("GIT_PERMISSION");
    }
    await text.fill(github);
    expect((await propose(page)).durationProposal.hours).toBe(8);
    await page.getByRole("button", { name: "Dùng 8 giờ và kiểm tra lại" }).click();
    if (edit === "empty" || edit === "structured") {
      await text.clear();
      await page.getByRole("button", { name: "Gửi", exact: true }).click();
      await expect(page.getByText("Nhập mô tả yêu cầu hoặc chọn một nhu cầu cụ thể trong danh mục.")).toBeVisible();
      return;
    }
    if (edit !== "unchanged") await text.fill(edit === "jira" ? jira : github.slice(0, -1) + " trong 2 giờ.");
    const result = await propose(page);
    if (edit === "unchanged") {
      expect(result.input.fields.duration).toBe("8 hours");
      return;
    }
    expect(result.input.fields.duration).toBeUndefined();
    if (edit === "jira") {
      expect(result.durationProposal.hours).toBe(4);
      await expect(page.getByRole("button", { name: "Dùng 4 giờ và kiểm tra lại" })).toBeVisible();
    } else {
      expect(result.canonical.entities.duration).toMatch(/^2\b/);
      expect(result.canonical.riskSignals).not.toContain("CONFLICT");
    }
  });
}

for (const contact of ["", " demo@example.test"]) {
  test("review history shows handoff text without a summary, masked contact: " + Boolean(contact), async ({ page }) => {
    const row = await followUp(page, "Nhờ nhân viên hỗ trợ giúp tôi. Tôi chỉ rảnh lúc 11 giờ." + contact);
    expect(row.status).toBe("ESCALATED");
    expect(row.feedback.at(-1).replyText).toContain("11 giờ");
    expect(row.feedback.at(-1).replyText).not.toContain("demo@example.test");
    await page.route("**/api/review/*/summary", route => route.abort());
    await page.goto("/review?requestId=" + row.id);
    await page.locator('[data-guide="reviewer-history"]').click();
    await page.getByRole("tab", { name: /Lịch sử xử lý/ }).click();
    const history = page.locator("#it-panel-history");
    const message = history.locator(".reviewer-messages li").filter({ hasText: "Tôi chỉ rảnh lúc 11 giờ." });
    await expect(message).toBeVisible();
    if (contact) await expect(message).toContainText("[REDACTED");
    await expect(page.locator("body")).not.toContainText("demo@example.test");
  });
}

test("a group that disallows duration never offers an unusable proposal", async ({ page }) => {
  await page.goto("/guest");
  await page.getByRole("button", { name: "Chọn theo danh mục" }).click();
  const text = page.getByLabel("Mô tả yêu cầu", { exact: true });
  await text.fill(github);
  expect((await propose(page)).durationProposal).toBeNull();
  await expect(page.getByRole("group", { name: "Thời hạn đề xuất" })).toHaveCount(0);
  await page.getByRole("button", { name: "Quay lại sửa" }).click();
  await text.clear();
  await page.getByRole("button", { name: "Gửi", exact: true }).click();
  await expect(page.getByText("Nhập mô tả yêu cầu hoặc chọn một nhu cầu cụ thể trong danh mục.")).toBeVisible();
});

test("editing the description preserves an explicit structured duration", async ({ page }) => {
  await page.goto("/guest");
  await page.getByRole("button", { name: "Chọn theo danh mục" }).click();
  await page.getByLabel("Nhóm hỗ trợ", { exact: true }).selectOption("GIT_PERMISSION");
  await page.getByText("Thông tin khác bạn đã biết (không bắt buộc)").click();
  const duration = page.getByRole("textbox", { name: /^Thời hạn/ });
  await duration.fill("2 hours");
  await page.getByLabel("Mô tả yêu cầu", { exact: true }).fill(github);
  await expect(duration).toHaveValue("2 hours");
  expect((await propose(page)).input.fields.duration).toBe("2 hours");
});
