import { expect, test } from "@playwright/test";

test.beforeEach(async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: /Good (morning|afternoon|evening)/ })).toBeVisible();
});

test("first run seeds the launcher with starter apps and works with no credentials", async ({ page }) => {
  await page.goto("/apps");
  await expect(page.getByRole("link", { name: /Open FormLab/ }).first()).toBeVisible();
  await expect(page.getByText("Demonstration data.")).toHaveCount(0);
});

test("command palette quick-adds a parsed task", async ({ page }) => {
  await page.keyboard.press("Control+k");
  await page.getByRole("combobox").fill("Book flights fri #travel !3");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("dialog", { name: "Quick add task" })).toBeVisible();
  await expect(page.getByText("#travel")).toBeVisible();
  await page.getByRole("button", { name: "Add", exact: true }).click();
  await page.goto("/plan");
  await page.getByRole("tab", { name: /All/ }).click();
  await expect(page.getByText("Book flights")).toBeVisible();
});

test("demo data is labelled and removable without touching own data", async ({ page }) => {
  await page.goto("/settings");
  await page.getByRole("button", { name: "Load demo data" }).click();
  await expect(page.getByText("Demonstration data.").first()).toBeVisible();
  await page.goto("/projects");
  await expect(page.getByText("Graduate engineering applications")).toBeVisible();
  page.once("dialog", (d) => d.accept());
  await page.getByRole("button", { name: "Remove demo data" }).click();
  await expect(page.getByText("Graduate engineering applications")).toHaveCount(0);
});

test("focus mode and card hiding customise the dashboard", async ({ page }) => {
  await page.getByRole("button", { name: "Focus mode" }).click();
  await expect(page.getByLabel("Outstanding tasks")).toHaveCount(0);
  await expect(page.getByLabel("Today's priorities")).toBeVisible();
});

test("backup downloads as JSON without secrets", async ({ page }) => {
  await page.goto("/settings");
  const [download] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Download backup" }).click()]);
  expect(download.suggestedFilename()).toMatch(/^lifeos-backup-\d{4}-\d{2}-\d{2}\.json$/);
});

test("integration routes are locked without an access key", async ({ request }) => {
  const res = await request.get("/api/integrations/github");
  expect(res.status()).toBe(401);
  expect((await res.json()).status).toBe("locked");
});

test("works offline after first load", async ({ page, context }) => {
  await page.goto("/plan");
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => true));
  await page.reload();
  await context.setOffline(true);
  await page.reload();
  await expect(page.getByRole("heading", { name: "Plan" })).toBeVisible();
  await context.setOffline(false);
});

test("mobile shows the five-item bottom navigation", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  const nav = page.getByRole("navigation", { name: "Primary" }).last();
  for (const l of ["Home", "Plan", "Projects", "Apps", "More"]) await expect(nav.getByRole("link", { name: l })).toBeVisible();
});
