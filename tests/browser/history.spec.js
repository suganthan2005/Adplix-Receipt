import { test, expect } from "@playwright/test";

async function downloadPDF(page) {
  const pending = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download PDF", exact: true }).click();
  return pending;
}

async function createInvoice(page, number, date, customer) {
  await page.getByRole("button", { name: "New Receipt", exact: true }).click();
  await page.getByRole("radio", { name: "Invoice", exact: true }).check();
  await page.getByLabel("Document number").fill(number);
  await page.getByLabel("Issue date").fill(date);
  await page.getByLabel("Organisation name").fill(customer);
  await page.getByLabel("Service", { exact: true }).fill("Website");
  await page.getByLabel("Price (INR)", { exact: true }).fill("1000");
  await page.getByLabel("Amount paid (INR)", { exact: true }).fill("250");
  const download = await downloadPDF(page);
  expect(download.suggestedFilename()).toBe(`invoice-${number}.pdf`);
}

test.beforeEach(async ({ context }) => {
  await context.route("**/api/history", (route) => route.fulfill({ json: { documents: [] } }));
});

test("Recents groups documents by month and downloads without opening or updating them", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1100 });
  await page.goto("/");
  const history = page.getByRole("region", { name: "Recents", exact: true });
  await expect(history).toContainText("No recent documents yet.");
  await createInvoice(page, "192", "2025-12-31", "Older Studio");
  await createInvoice(page, "193", "2026-01-20", "January Studio");
  await createInvoice(page, "194", "2026-12-04", "December Studio");
  await expect(history.locator(".history-item")).toHaveCount(3);
  await expect(page.getByRole("link", { name: "Recents" })).toHaveAttribute("href", "#document-history");

  await page.reload();
  await expect(page.getByLabel("Organisation name")).toHaveCount(0);
  await expect(history.locator(".history-month h3")).toHaveText([
    "December 2026", "January 2026", "December 2025",
  ]);
  await expect(history.locator(".history-item").first()).toContainText("December Studio");
  await expect(history.locator(".history-item").first()).toContainText("₹750.00");
  await expect(history.getByRole("button")).toHaveText(["Download", "Download", "Download"]);
  await expect(history.locator("a, input")).toHaveCount(0);
  await expect(history).not.toContainText(/Public|This browser|Open|Publish/);
  await page.screenshot({ path: "test-results/history-desktop.png", fullPage: true });

  async function downloadRecent(number) {
    const pending = page.waitForEvent("download");
    await history.getByRole("button", { name: `Download invoice ${number}`, exact: true }).click();
    expect((await pending).suggestedFilename()).toBe(`invoice-${number}.pdf`);
  }

  const stored = await page.evaluate(() => ({ ...localStorage }));
  await downloadRecent("192");
  await expect(page.getByLabel("Organisation name")).toHaveCount(0);
  expect(await page.evaluate(() => ({ ...localStorage }))).toEqual(stored);

  // Downloading another document must not overwrite the active draft.
  await page.getByRole("button", { name: "New Receipt", exact: true }).click();
  await expect(page.getByLabel("Document number")).toHaveValue("195");
  await page.getByLabel("Organisation name").fill("Unsaved draft");
  await downloadRecent("193");
  await expect(page.getByLabel("Organisation name")).toHaveValue("Unsaved draft");
  await expect(page.getByLabel("Document number")).toHaveValue("195");

  await page.setViewportSize({ width: 375, height: 812 });
  await page.reload();
  await expect(history.locator(".history-item")).toHaveCount(3);
  await expect(history).not.toContainText("Unsaved draft");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
  await page.screenshot({ path: "test-results/history-mobile.png", fullPage: true });
  await downloadRecent("194");
  await expect(page.getByLabel("Organisation name")).toHaveCount(0);

  // The same rows on a shared link must remain download-only.
  const documents = JSON.parse(stored["adplix-document-history-v1"]);
  const methods = [];
  await page.route("**/api/history", (route) => {
    methods.push(route.request().method());
    return route.fulfill({ json: { documents } });
  });
  await page.goto("/?history=1");
  await expect(page.getByRole("button")).toHaveText(["Download", "Download", "Download"]);
  await downloadRecent("192");
  expect(new Set(methods)).toEqual(new Set(["GET"]));
});

test("PDF downloads still work when history storage is full", async ({ page }) => {
  await page.addInitScript(() => {
    const original = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key, value) {
      if (key === "adplix-document-history-v1")
        throw new DOMException("Storage full", "QuotaExceededError");
      return original.call(this, key, value);
    };
  });
  await page.goto("/");
  await createInvoice(page, "200", "2026-12-04", "Storage Test");
  await expect(page.getByRole("alert")).toContainText("Your PDF downloaded, but it could not be saved to history");
  await expect(page.locator(".history-item")).toHaveCount(0);
  await expect(page.locator(".heading-download")).toBeEnabled();
});

test("history updates across tabs and saves preserve documents created in another tab", async ({ page, context }) => {
  await page.goto("/");
  const other = await context.newPage();
  await other.goto("/");
  await createInvoice(page, "210", "2026-12-04", "First Tab");
  await expect(other.locator(".history-item")).toHaveCount(1);
  await createInvoice(other, "211", "2026-11-01", "Second Tab");
  await expect(page.locator(".history-item")).toHaveCount(2);
  await page.reload();
  await expect(page.locator(".history-item")).toHaveCount(2);
  await expect(page.locator(".document-history")).toContainText("First Tab");
  await expect(page.locator(".document-history")).toContainText("Second Tab");
});
