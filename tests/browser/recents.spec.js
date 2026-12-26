import { expect, test } from "@playwright/test";

async function expectEmptyRecents(page) {
  const recents = page.getByRole("region", { name: "Recents", exact: true });
  await expect(recents.getByText("No recent documents yet.")).toBeVisible();
  await expect(recents.locator("button, a, input, select, textarea")).toHaveCount(0);
  await expect(page.locator("body")).not.toContainText(/owner code|cloud|public history|shared history|publishing/i);
  await expect(page.locator("vite-error-overlay")).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
}

test("Recents loads on its own with no setup or extra controls", async ({ page }, info) => {
  const methods = [];
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => {
    if (["warning", "error"].includes(message.type())) errors.push(message.text());
  });
  let canPublish = false;
  await page.route("**/api/history", async (route) => {
    methods.push(route.request().method());
    await route.fulfill({ json: { documents: [], canPublish } });
  });
  for (const width of [1280, 375]) {
    await page.setViewportSize({ width, height: 812 });
    await page.goto("/");
    await expectEmptyRecents(page);
    await expect(page.getByRole("button")).toHaveCount(1);
    await expect(page.getByRole("button", { name: "New Receipt" })).toBeEnabled();
    await page.screenshot({ path: info.outputPath(`home-${width}.png`), fullPage: true });
    canPublish = true;
  }
  expect(methods.length).toBeGreaterThanOrEqual(2);
  expect(new Set(methods)).toEqual(new Set(["GET"]));
  expect(errors).toEqual([]);
});

test("Recents links never access local history, send credentials or show the editor", async ({ page, context, baseURL }, info) => {
  const reads = [];
  await context.addCookies([{ name: "session", value: "test", url: baseURL }]);
  await page.addInitScript(() => {
    const getItem = Storage.prototype.getItem;
    Storage.prototype.getItem = function (key) {
      if (key === "adplix-document-history-v1") window.readLocalHistory = true;
      return getItem.call(this, key);
    };
  });
  await page.route("**/api/history", async (route) => {
    const request = route.request();
    reads.push({ method: request.method(), headers: await request.allHeaders() });
    await route.fulfill({ json: { documents: [] } });
  });
  await page.setViewportSize({ width: 375, height: 812 });
  for (const url of ["/?history=1", "/?history=1#old-link"]) {
    await page.goto("about:blank");
    await page.goto(url);
    await expect(page).toHaveURL("/?history=1");
    await expect(page).toHaveTitle("Recents · Adplix Media");
    await expectEmptyRecents(page);
    await expect(page.locator("button, form")).toHaveCount(0);
    expect(await page.evaluate(() => window.readLocalHistory)).toBeUndefined();
  }
  expect(reads.length).toBeGreaterThanOrEqual(2);
  for (const { method, headers } of reads) {
    expect(method).toBe("GET");
    expect(headers.cookie).toBeUndefined();
    expect(headers.authorization).toBeUndefined();
  }
  await page.screenshot({ path: info.outputPath("recents-mobile.png"), fullPage: true });
});

test("Recents recovers on reconnect without a refresh button", async ({ page }) => {
  let offline = true;
  await page.route("**/api/history", (route) => offline
    ? route.fulfill({ status: 503, json: {} })
    : route.fulfill({ json: { documents: [] } }));
  await page.goto("/");
  const recents = page.getByRole("region", { name: "Recents" });
  await expect(recents.getByRole("status")).toContainText("Couldn’t load");
  await expect(recents.getByRole("button")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "New Receipt" })).toBeEnabled();
  offline = false;
  await page.evaluate(() => window.dispatchEvent(new Event("online")));
  await expectEmptyRecents(page);
});
