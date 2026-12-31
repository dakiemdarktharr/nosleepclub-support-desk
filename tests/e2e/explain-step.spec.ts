import { expect, test } from "./fixtures";
import { employeeIdentity } from "./intake-helpers";

test("the step to explain is always one of the current guide", async ({ page, request }) => {
  const response = await request.post("/api/support/requests", {
    data: { ...employeeIdentity, rawText: "Máy tính không khởi động được", confirmed: true, idempotencyKey: crypto.randomUUID() },
  });
  const { data: row } = await response.json();
  const steps = row.assistance[0].stepByStepInstructions.length;
  expect(steps).toBeGreaterThan(2);
  let shorter = false;
  await page.route(`**/api/support/requests/${row.id}`, (route) => route.fulfill({ json: { success: true, data: shorter ? {
    ...row, version: row.version + 1, updatedAt: new Date(Date.parse(row.updatedAt) + 60_000).toISOString(),
    assistance: [...row.assistance, { ...row.assistance[0], stepByStepInstructions: row.assistance[0].stepByStepInstructions.slice(0, 2) }],
  } : row } }));
  await page.goto(`/requests/${row.id}`);
  const choice = page.getByLabel("Bước cần giải thích");
  await choice.selectOption(String(steps - 1));
  shorter = true;
  await expect(choice.locator("option")).toHaveCount(2, { timeout: 20_000 }); // The page asks for news every three seconds.

  const sent = page.waitForRequest(`**/api/support/requests/${row.id}/feedback`);
  await page.getByRole("button", { name: "C. Giải thích bước này" }).click();
  expect((await sent).postDataJSON()).toMatchObject({ choice: "EXPLAIN", step: Number(await choice.inputValue()) });
  expect((await sent).postDataJSON().step).toBeLessThan(2);
});
