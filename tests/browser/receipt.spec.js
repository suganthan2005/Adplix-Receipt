import { test, expect } from "@playwright/test";
import { readFile } from "node:fs/promises";
import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";

async function downloadText(page) {
  const pending = page.waitForEvent("download");
  await page.locator(".heading-download").click();
  const download = await pending;
  const data = new Uint8Array(await readFile(await download.path()));
  const pdf = await getDocument({ data, useSystemFonts: false }).promise;
  const text = [];
  for (let index = 1; index <= pdf.numPages; index++) {
    const content = await (await pdf.getPage(index)).getTextContent();
    text.push(...content.items.map((item) => item.str));
  }
  await pdf.destroy();
  return text.join(" ").replace(/\s+/gu, " ");
}

test("invoice 192 balance and editable payment defaults stay correct in previews and downloads", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1200 });
  await page.goto("/");
  await page.getByRole("button", { name: "New Receipt" }).first().click();
  await page.getByRole("radio", { name: "Invoice", exact: true }).check();
  await page.getByLabel("Document number").fill("192");
  await page.getByLabel("Issue date").fill("2026-12-04");
  await page.getByLabel("Organisation name").fill("Harivel promoters");
  await page.getByLabel("Contact (optional)", { exact: true }).fill("Ramaraj");
  await page.getByLabel("Phone (optional)", { exact: true }).fill("9750223381");
  await page.getByLabel("Service", { exact: true }).fill("Social media handling + lead generation");
  await page.getByLabel("Price (INR)", { exact: true }).fill("20000");
  await page.getByLabel("Amount paid (INR)", { exact: true }).fill("10000");
  await page.getByRole("button", { name: "Add another service" }).click();
  await page.getByLabel("Service", { exact: true }).nth(1).fill("Ads");
  await page.getByLabel("Price (INR)", { exact: true }).nth(1).fill("5000");
  await expect(page.locator(".total-row.balance")).toContainText("₹15,000.00");
  const preview = page.locator(".preview-paper");
  await expect(preview).toHaveCount(1);
  await expect(preview).toContainText(/TOTAL AMOUNT\s*₹25,000\.00\s*AMOUNT PAID\s*₹10,000\.00\s*BALANCE DUE\s*₹15,000\.00/);
  await expect(preview).toContainText("Fifteen thousand rupees only");
  await expect(preview).toContainText("Account: 45591853212");
  await expect(preview).toContainText("IFSC: SBIN0012793");
  await expect(preview.locator('a[aria-label="Click here to pay"]')).toHaveAttribute(
    "href",
    "upi://pay?pa=azhiq2004-2@oksbi&pn=Mohamed%20Ashiq%20A&aid=uGICAgMC4wcv_AQ",
  );
  await page.evaluate(() => document.fonts.ready);
  await preview.screenshot({ path: "test-results/invoice-192.png" });
  const original = await downloadText(page);
  expect(original).toMatch(/TOTAL AMOUNT ₹25,000\.00 AMOUNT PAID ₹10,000\.00 BALANCE DUE ₹15,000\.00/);
  expect(original).toContain("Name: ADPLIXMEDIA Bank: SBI BANK Account: 45591853212 IFSC: SBIN0012793");
  expect(original).toContain("Click here to pay");

  await page.getByText("Business & payment details", { exact: true }).click();
  for (const [label, initial, changed] of [
    ["Account holder", "ADPLIXMEDIA", "Edited Holder"],
    ["Bank", "SBI BANK", "Edited Bank"],
    ["Account number", "45591853212", "123456789"],
    ["IFSC / routing code", "SBIN0012793", "EDITED123"],
  ]) {
    const field = page.getByLabel(label, { exact: true });
    await expect(field).toHaveValue(initial);
    await field.fill(changed);
  }
  await page.getByRole("radio", { name: "Receipt", exact: true }).check();
  await page.getByLabel("Amount paid (INR)", { exact: true }).first().fill("15000");
  await expect(preview).toContainText("Ten thousand rupees only");
  await expect(preview).toContainText("Name: Edited Holder");
  const edited = await downloadText(page);
  expect(edited).toMatch(/TOTAL AMOUNT ₹25,000\.00 AMOUNT PAID ₹15,000\.00 BALANCE DUE ₹10,000\.00/);
  expect(edited).toContain("Name: Edited Holder Bank: Edited Bank Account: 123456789 IFSC: EDITED123");
  expect(edited).not.toContain("SBIN0012793");

  await page.getByLabel("Amount paid (INR)", { exact: true }).first().fill("25000");
  await expect(page.locator(".total-row.balance")).toContainText("—");
  await expect(preview).toContainText(/BALANCE DUE\s*—/);
  await page.locator(".heading-download").click();
  await expect(page.getByLabel("Amount paid (INR)", { exact: true }).first()).toHaveAttribute("aria-invalid", "true");
  await page.getByLabel("Amount paid (INR)", { exact: true }).first().fill("15000");
  await expect(preview).toContainText(/BALANCE DUE\s*₹10,000\.00/);

  await page.getByRole("button", { name: "New Receipt" }).last().click();
  await expect(page.getByLabel("Account holder", { exact: true })).toHaveValue("ADPLIXMEDIA");
  await expect(page.getByLabel("Bank", { exact: true })).toHaveValue("SBI BANK");
  await expect(page.getByLabel("Account number", { exact: true })).toHaveValue("45591853212");
  await expect(page.getByLabel("IFSC / routing code", { exact: true })).toHaveValue("SBIN0012793");
});

test("edit multiple services, preview accurate totals, remove, and download", async ({
  page,
}) => {
  const exceptions = [];
  page.on("pageerror", (error) => exceptions.push(error.message));
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto("/");
  await expect(
    page.getByRole("button", { name: "New Receipt" }).first(),
  ).toBeVisible();
  await expect(page.getByLabel("Organisation name")).toHaveCount(0);
  await page.getByRole("button", { name: "New Receipt" }).first().click();
  await expect(
    page.getByRole("img", { name: "Receipt preview page 1" }),
  ).toBeVisible();
  await expect(page.getByLabel("Service", { exact: true })).toHaveValue("");
  await expect(page.getByLabel("Price (INR)", { exact: true })).toHaveValue("");
  await expect(page.locator("#service-options option")).toHaveCount(8);
  await page.getByLabel("Organisation name").fill("Example Studio");
  await page.getByLabel("Service", { exact: true }).first().fill("Social media handling");
  await page.getByLabel("Price (INR)", { exact: true }).fill("0.10");
  await page.getByLabel("Amount paid (INR)", { exact: true }).fill("0.10");
  await page.getByRole("button", { name: "Add another service" }).click();
  await expect(
    page.getByRole("heading", { name: "Services", exact: true }),
  ).toBeVisible();
  await page
    .getByLabel("Service", { exact: true })
    .nth(1)
    .fill("Video production");
  await page.getByLabel("Price (INR)", { exact: true }).nth(1).fill("0.20");
  await expect(page.locator(".total-panel .total-row").first()).toContainText(
    "₹0.30",
  );
  await expect(page.locator(".preview-paper")).toContainText("Example Studio");
  await expect(page.locator(".preview-paper")).toContainText("₹0.30");
  await page.getByRole("radio", { name: "Invoice", exact: true }).check();
  await expect(page.locator(".preview-paper")).toContainText("INVOICE NO: 185");
  await page.getByRole("button", { name: "Remove item 2" }).click();
  await expect(page.locator(".total-panel .total-row").first()).toContainText(
    "₹0.10",
  );
  const downloadPromise = page.waitForEvent("download");
  await page.locator(".heading-download").click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toBe("invoice-185.pdf");
  const bytes = await readFile(await download.path());
  expect(bytes.subarray(0, 5).toString()).toBe("%PDF-");
  await expect(page.locator(".heading-download")).toBeEnabled();
  expect(exceptions).toEqual([]);
  await expect(page.locator(".preview-status")).toHaveText(
    "Updates as you type",
  );
  await expect(page.locator(".preview-paper")).not.toContainText(
    "Video production",
  );
  await page.screenshot({ path: "test-results/desktop.png", fullPage: true });
});

test("invalid, blank, and negative amounts never crash and block export", async ({
  page,
}) => {
  const exceptions = [];
  const downloads = [];
  page.on("pageerror", (error) => exceptions.push(error.message));
  page.on("download", (download) => downloads.push(download));
  await page.goto("/");
  await page.getByRole("button", { name: "New Receipt" }).first().click();
  await page.locator(".heading-download").click();
  await expect(page.locator(".error-summary")).toBeFocused();
  await expect(page.getByLabel("Organisation name")).toHaveAttribute(
    "aria-invalid",
    "true",
  );
  await page.getByLabel("Organisation name").fill("Example Studio");
  for (const value of ["", "-5", "0.001", "abc"]) {
    await page.getByLabel("Price (INR)", { exact: true }).fill(value);
    await expect(
      page.getByRole("heading", { name: "Create a receipt." }),
    ).toBeVisible();
    await page.locator(".heading-download").click();
    await expect(
      page.getByLabel("Price (INR)", { exact: true }),
    ).toHaveAttribute("aria-invalid", "true");
  }
  await page.getByRole("button", { name: "Remove item 1" }).click();
  await page.locator(".heading-download").click();
  await expect(page.locator("#services-error")).toContainText(
    "Add at least one service",
  );
  expect(exceptions).toEqual([]);
  expect(downloads).toEqual([]);
  await expect(page.locator(".history-item")).toHaveCount(0);
});

test("new receipt increments the current receipt number", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "New Receipt" }).first().click();
  const number = page.getByLabel("Document number");
  await expect(number).toHaveValue("185");
  await number.fill("500");
  await page.getByRole("button", { name: "New Receipt" }).last().click();
  await expect(page.getByLabel("Document number")).toHaveValue("501");
  await expect(page.getByLabel("Service", { exact: true })).toHaveValue("");
  await expect(page.getByLabel("Price (INR)", { exact: true })).toHaveValue("");
});

test("phone layout has no page overflow and supports optional business settings", async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto("/");
  await page.getByRole("button", { name: "New Receipt" }).first().click();
  await expect(
    page.getByRole("img", { name: "Receipt preview page 1" }),
  ).toBeVisible();
  await page
    .getByLabel("Organisation name")
    .fill("A considerably longer customer organisation for a small screen");
  await page.getByText("Business & payment details", { exact: true }).click();
  await page
    .getByLabel("Account holder", { exact: true })
    .fill("Example Holder");
  await expect(page.locator(".preview-paper")).toContainText("Example Holder");
  const dimensions = await page.evaluate(() => ({
    width: document.documentElement.clientWidth,
    scroll: document.documentElement.scrollWidth,
  }));
  expect(dimensions.scroll).toBeLessThanOrEqual(dimensions.width);
  await expect(page.locator(".mobile-download")).toBeVisible();
  await page.screenshot({ path: "test-results/mobile.png", fullPage: true });
  await page.setViewportSize({ width: 812, height: 375 });
  const landscape = await page.evaluate(
    () =>
      document.documentElement.scrollWidth <=
      document.documentElement.clientWidth,
  );
  expect(landscape).toBe(true);
});

test("PDF asset failure shows an error and recovers on retry", async ({
  page,
}) => {
  await page.route("**/assets/Poppins-Regular.ttf", (route) => route.abort());
  await page.goto("/");
  await page.getByRole("button", { name: "New Receipt" }).first().click();
  await expect(
    page.getByText(
      "The preview could not be generated. Edit a field to try again.",
    ),
  ).toBeVisible();
  await page.getByLabel("Organisation name").fill("Example Studio");
  await page.getByLabel("Service", { exact: true }).fill("Website");
  await page.getByLabel("Price (INR)", { exact: true }).fill("100");
  await page.getByLabel("Amount paid (INR)", { exact: true }).fill("100");
  await page.locator(".heading-download").click();
  await expect(page.locator(".error-summary")).toContainText(
    "Your PDF could not be downloaded",
  );
  await expect(page.locator(".history-item")).toHaveCount(0);
  await page.unroute("**/assets/Poppins-Regular.ttf");
  const downloadPromise = page.waitForEvent("download");
  await page.locator(".heading-download").click();
  expect((await downloadPromise).suggestedFilename()).toBe("receipt-185.pdf");
  await expect(page.locator(".history-item")).toHaveCount(1);
});
