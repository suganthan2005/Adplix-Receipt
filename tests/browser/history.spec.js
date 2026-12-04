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

test("downloaded documents persist by month and reopen for editing without duplicates", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1100 });
  await page.goto("/");
  const history = page.getByRole("region", { name: "Saved invoices & receipts" });
  await expect(history).toContainText("0 saved");
  await createInvoice(page, "192", "2025-12-31", "Older Studio");
  await createInvoice(page, "193", "2026-01-20", "January Studio");
  await createInvoice(page, "194", "2026-12-04", "December Studio");
  await expect(history.locator(".history-item")).toHaveCount(3);

  await page.reload();
  await expect(page.getByLabel("Organisation name")).toHaveCount(0);
  await expect(history.locator(".history-month h3")).toHaveText([
    "December 20261 document", "January 20261 document", "December 20251 document",
  ]);
  await expect(history.locator(".history-item").first()).toContainText("December Studio");
  await expect(history.locator(".history-item").first()).toContainText("₹750.00");
  await page.screenshot({ path: "test-results/history-desktop.png", fullPage: true });

  await page.getByRole("button", { name: "Open invoice 192", exact: true }).click();
  await expect(page.getByLabel("Organisation name")).toHaveValue("Older Studio");
  await expect(page.getByLabel("Price (INR)", { exact: true })).toHaveValue("1000");
  await expect(page.getByLabel("Amount paid (INR)", { exact: true })).toHaveValue("250");
  await page.getByLabel("Issue date").fill("2026-11-15");
  await page.getByLabel("Organisation name").fill("Edited Studio");
  await page.getByLabel("Amount paid (INR)", { exact: true }).fill("1000");
  await page.getByRole("radio", { name: "Receipt", exact: true }).check();
  expect((await downloadPDF(page)).suggestedFilename()).toBe("receipt-192.pdf");
  await expect(history.locator(".history-item")).toHaveCount(3);
  await expect(history.locator(".history-month h3")).toHaveText([
    "December 20261 document", "November 20261 document", "January 20261 document",
  ]);
  const edited = history.locator(".history-item").filter({ hasText: "Edited Studio" });
  await expect(edited).toContainText("Receipt #192");
  await expect(edited).toContainText("Balance due₹0.00");
  await expect(history).not.toContainText("Older Studio");
  await expect(history).toContainText("December Studio");

  // Opening an old invoice must not make the next new document reuse its number.
  await page.getByRole("button", { name: "New Receipt", exact: true }).click();
  await expect(page.getByLabel("Document number")).toHaveValue("195");
  await page.getByLabel("Organisation name").fill("Unsaved draft");
  await page.reload();
  await expect(history.locator(".history-item")).toHaveCount(3);
  await expect(history).not.toContainText("Unsaved draft");
  await page.getByRole("button", { name: "Open receipt 192", exact: true }).click();
  await expect(page.getByLabel("Issue date")).toHaveValue("2026-11-15");
  await expect(page.getByLabel("Organisation name")).toHaveValue("Edited Studio");
  await expect(page.locator(".preview-paper")).toContainText("Zero rupees only");
  await expect(page.locator(".preview-paper a")).toHaveAttribute("href", "https://adplix-receipt.vercel.app/?pay=1");
  await downloadPDF(page);
  await expect(history.locator(".history-item")).toHaveCount(3);

  await page.setViewportSize({ width: 375, height: 812 });
  await page.reload();
  await expect(history.locator(".history-item")).toHaveCount(3);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
  await page.screenshot({ path: "test-results/history-mobile.png", fullPage: true });
  await page.getByRole("button", { name: "Open invoice 194", exact: true }).click();
  await expect(page.getByLabel("Organisation name")).toHaveValue("December Studio");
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
