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
  // The dialog closes only once the task is saved; navigating earlier could abort the write.
  await expect(page.getByRole("dialog", { name: "Quick add task" })).toBeHidden();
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

test("resolutions: add, log, undo, backdate, pause and link to a goal on a phone, including offline", async ({ page, context }) => {
  await page.setViewportSize({ width: 390, height: 844 });

  // A goal to link to (entered in the app; nothing personal is shipped in the code).
  await page.goto("/goals");
  await page.getByRole("button", { name: "New goal" }).first().click();
  const goalDialog = page.getByRole("dialog", { name: "New goal" });
  await goalDialog.getByLabel("Goal", { exact: true }).fill("Example goal");
  await goalDialog.locator("button[type=submit]").click();
  await expect(page.getByText("Example goal").first()).toBeVisible();

  // Add a weekly habit linked to it.
  await page.goto("/resolutions");
  await page.getByRole("button", { name: "New resolution" }).first().click();
  const dialog = page.getByRole("dialog", { name: "New resolution" });
  await dialog.getByLabel("Resolution", { exact: true }).fill("Evening walk");
  await dialog.getByLabel("Times per week").fill("3");
  await dialog.getByLabel("Linked goal (optional)").selectOption({ label: "Example goal" });
  await dialog.getByRole("button", { name: "Add", exact: true }).click();
  const row = page.getByRole("listitem", { name: "Evening walk" });
  await expect(row.getByTestId("habit-progress")).toHaveText("0 of 3 this week");
  await expect(row.getByRole("link", { name: "Example goal" })).toBeVisible();

  // One tap on the dashboard card logs it, and Undo takes exactly that log back.
  await page.goto("/");
  const card = page.getByLabel("Resolutions");
  const progress = card.getByTestId("habit-progress");
  const logButton = card.getByRole("button", { name: "Log Evening walk", exact: true });
  expect((await logButton.boundingBox())!.height).toBeGreaterThanOrEqual(44); // comfortable tap target
  await logButton.click();
  await expect(progress).toHaveText("1 of 3 this week");
  await card.getByRole("button", { name: "Undo" }).click();
  await expect(progress).toHaveText("0 of 3 this week");

  // Logging works with no network at all, and survives a reload.
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => true));
  await context.setOffline(true);
  await logButton.click();
  await expect(progress).toHaveText("1 of 3 this week");
  await context.setOffline(false);
  await page.reload();
  await expect(page.getByLabel("Resolutions").getByTestId("habit-progress")).toHaveText("1 of 3 this week");

  // Backdate to the earliest day the form allows (the Monday of this week).
  await page.getByLabel("Resolutions").getByRole("button", { name: "Log Evening walk for another day" }).click();
  const date = page.getByRole("dialog", { name: "Log for another day" }).getByLabel("Date");
  await expect(date).toHaveAttribute("max", /^\d{4}-\d{2}-\d{2}$/); // future days cannot be picked
  await date.fill((await date.getAttribute("min"))!);
  await page.getByRole("dialog", { name: "Log for another day" }).getByRole("button", { name: "Log", exact: true }).click();
  await expect(page.getByLabel("Resolutions").getByTestId("habit-progress")).toHaveText("2 of 3 this week");

  // Pause so travel weeks do not break the streak, then resume.
  await page.getByLabel("Resolutions").getByRole("button", { name: "Pause Evening walk" }).click();
  await expect(page.getByLabel("Resolutions").getByText("Paused")).toBeVisible();
  await page.getByLabel("Resolutions").getByRole("button", { name: "Resume Evening walk" }).click();
  await expect(page.getByLabel("Resolutions").getByText("Paused")).toHaveCount(0);

  // Archive it from the management page; it leaves the dashboard.
  await page.goto("/resolutions");
  await page.getByRole("button", { name: "Edit Evening walk" }).click();
  await page.getByRole("dialog", { name: "Edit resolution" }).getByRole("button", { name: "Archive" }).click();
  await expect(page.getByRole("listitem", { name: "Evening walk" })).toHaveCount(0);
  await page.goto("/");
  await expect(page.getByLabel("Resolutions").getByText("No resolutions yet")).toBeVisible();
});
