import { test, expect } from "@playwright/test";
import { readFile } from "node:fs/promises";
import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";

const upiUrl = "upi://pay?pa=azhiq2004-2@oksbi&pn=ADPLIXMEDIA&aid=uGICAgMC4wcv_AQ";

test("downloaded PDF opens branded UPI and QR options without showing the UPI ID", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "New Receipt" }).first().click();
  await page.getByLabel("Organisation name").fill("Example Studio");
  await page.getByLabel("Service", { exact: true }).fill("Ads Spend");
  await page.getByLabel("Price (INR)", { exact: true }).fill("5000");
  const previewLink = page.getByRole("link", { name: "Click here to pay" });
  await expect(previewLink).toHaveAttribute("target", "_blank");
  const pending = page.waitForEvent("download");
  await page.locator(".heading-download").click();
  const download = await pending;
  const data = new Uint8Array(await readFile(await download.path()));
  const pdf = await getDocument({ data, useSystemFonts: false }).promise;
  const annotations = await (await pdf.getPage(pdf.numPages)).getAnnotations();
  const link = annotations.find((item) => item.subtype === "Link");
  // PDF.js discards upi:// actions. A usable `url`, not only `unsafeUrl`, is essential.
  expect(link.url).toBe("https://adplix-receipt.vercel.app/?pay=1");
  await expect(previewLink).toHaveAttribute("href", link.url);
  await pdf.destroy();

  // Exercise the public link's route against the local app before deployment.
  const destination = new URL(link.url);
  await page.goto(destination.pathname + destination.search);
  await expect(page).toHaveTitle("Pay Adplix Media");
  await expect(page.getByRole("heading", { name: "Pay Adplix Media" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Open UPI app" })).toHaveAttribute("href", upiUrl);
  await expect(page.getByText("ADPLIXMEDIA", { exact: true })).toBeVisible();
  await expect(page.getByText("Mohamed Ashiq A", { exact: true })).toHaveCount(0);
  await expect(page.getByRole("textbox")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Copy UPI ID" })).toHaveCount(0);
  await expect(page.locator("body")).not.toContainText("UPI ID");
  await expect(page.locator("body")).not.toContainText("azhiq2004-2@oksbi");
  const qr = page.getByRole("img", { name: "Scan to pay Adplix Media with UPI" });
  await expect(qr).toBeVisible();
  await expect.poll(() => qr.evaluate((img) => img.naturalWidth)).toBe(240);

  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.screenshot({ path: "test-results/payment-desktop.png", fullPage: true });
  await page.setViewportSize({ width: 320, height: 812 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
  await expect(page.getByRole("link", { name: "Open UPI app" })).toBeVisible();
  await page.screenshot({ path: "test-results/payment-mobile.png", fullPage: true });
});

test("payment page keeps the branded UPI link available if QR rendering fails", async ({ page }) => {
  await page.addInitScript(() => {
    HTMLCanvasElement.prototype.toDataURL = () => { throw new Error("Canvas unavailable"); };
  });
  await page.goto("/?pay=1");
  await expect(page.getByText("QR code unavailable. Reload this page or use Open UPI app.")).toBeVisible();
  await expect(page.getByText("ADPLIXMEDIA", { exact: true })).toBeVisible();
  await expect(page.locator("body")).not.toContainText("UPI ID");
  await expect(page.getByRole("link", { name: "Open UPI app" })).toHaveAttribute("href", upiUrl);
});
