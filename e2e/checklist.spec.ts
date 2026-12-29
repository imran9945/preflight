import { readFile } from "node:fs/promises";
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

test.beforeEach(({ page }) => page.goto("/"));

const line = (page: Page, name: string) =>
  page.getByRole("listitem").filter({ has: page.getByRole("heading", { name, exact: true }) });
const answer = (page: Page, name: string, choice: "Yes" | "No" | "Leave out") =>
  line(page, name).getByRole("radio", { name: choice, exact: true }).check();
const openFile = (page: Page, content: object) =>
  page.locator('input[type="file"]').setInputFiles({
    name: "file.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(content)),
  });
const scan = {
  tool: "preflight-scan",
  version: 1,
  target: "https://example.com/",
  at: "2026-12-30T10:00:00.000Z",
  results: [
    { check: "hsts", outcome: "fail", detail: "Strict-Transport-Security is not set" },
    { check: "csp", outcome: "pass", detail: "Set, and it limits scripts" },
  ],
};

test("keeps what was said apart from what was tested", async ({ page }) => {
  await answer(page, "Strict transport security", "Yes");
  await answer(page, "Content security policy", "Yes");
  await expect(line(page, "Content security policy")).toContainText("You said yes");
  await openFile(page, scan);
  await expect(line(page, "Content security policy")).toContainText("Tested");
  await expect(line(page, "Strict transport security")).toContainText("You said yes, the scan says no");
  await expect(page.getByRole("link", { name: /Transport\s*, (not finished|failing)/ })).toBeVisible();
});

test("one failed stop item means not ready, and the answers survive a reload", async ({ page }) => {
  await answer(page, "Restoring a backup", "No");
  await expect(page.getByRole("heading", { name: "Not ready" })).toBeVisible();
  await page.reload();
  await expect(page.getByRole("heading", { name: "Not ready" })).toBeVisible();
  await expect(page.getByRole("link", { name: /Recovery\s*, failing/ })).toBeVisible();
});

test("leaving something out needs a reason", async ({ page }) => {
  await answer(page, "Database queries", "Leave out");
  await expect(line(page, "Database queries")).toContainText("No answer");
  await page.getByLabel(/Why doesn't this apply/).fill("There is no database");
  await expect(line(page, "Database queries")).toContainText("Left out");
});

test("asks about payments only when there are payments", async ({ page }) => {
  await expect(page.getByRole("heading", { name: "Card details" })).toBeHidden();
  await page.getByLabel("It takes payments").check();
  await expect(page.getByRole("heading", { name: "Card details" })).toBeVisible();
});

test("downloads a report, and a file that opens again", async ({ page }) => {
  await page.getByLabel("App name").fill("Teapot Tracker");
  await answer(page, "Backups", "Yes");
  const download = async (button: string) => {
    const [file] = await Promise.all([
      page.waitForEvent("download"),
      page.getByRole("button", { name: button }).click(),
    ]);
    return { name: file.suggestedFilename(), content: await readFile(await file.path(), "utf8") };
  };
  const report = await download("Download the report");
  expect(report.name).toBe("teapot-tracker-checklist.md");
  expect(report.content).toContain("Backups: Automatic, and stored away from the server | You said yes");
  const saved = await download("Save the checklist");
  await page.getByRole("button", { name: "Start over" }).click();
  await page.getByRole("button", { name: "Delete all answers" }).click();
  await expect(page.getByLabel("App name")).toHaveValue("");
  await openFile(page, JSON.parse(saved.content));
  await expect(page.getByLabel("App name")).toHaveValue("Teapot Tracker");
  await openFile(page, { hello: 1 });
  await expect(page.getByText("This file was not made by Preflight")).toBeVisible();
});

test("is accessible and fits its window", async ({ page }) => {
  await openFile(page, scan);
  for (const trait of ["It takes payments", "People upload files"]) await page.getByLabel(trait).check();
  await answer(page, "Passwords", "Yes");
  await answer(page, "Restoring a backup", "No");
  await answer(page, "Database queries", "Leave out");
  await answer(page, "Strict transport security", "Yes");
  const { violations } = await new AxeBuilder({ page }).analyze();
  expect(violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`)).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
});
