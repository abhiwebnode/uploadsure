// Every page loads cleanly: no script errors, no broken same-origin
// requests, header/footer rendered, one <h1>, a real <title>.
import { test, expect } from "@playwright/test";
import { PAGES, watchErrors, dismissConsent } from "./helpers.js";

test.beforeEach(async ({ page }) => dismissConsent(page));

for (const file of PAGES) {
  test(`page loads cleanly: ${file}`, async ({ page }) => {
    const errors = watchErrors(page);
    await page.goto("/" + file);
    await page.waitForLoadState("load");
    await expect(page.locator("#site-header .brand, #site-header a[href='/']").first()).toBeVisible();
    await expect(page.locator("h1")).toHaveCount(1);
    expect((await page.title()).length).toBeGreaterThan(5);
    expect(errors).toEqual([]);
  });
}

test("heavy PDF libraries are not loaded until a tool needs them", async ({ page }) => {
  await page.goto("/pdf-tools.html");
  await page.waitForLoadState("load");
  expect(await page.evaluate(() => [typeof window.PDFLib, typeof window.pdfjsLib, typeof window.jspdf]))
    .toEqual(["undefined", "undefined", "undefined"]);
});

// Layout stability on a phone-sized screen (Google's "good" CLS is < 0.1).
for (const url of ["/index.html", "/pdf-tools.html", "/image-tools.html", "/ai-tools.html", "/ssc-cgl-signature.html"]) {
  test(`no layout shift on mobile: ${url}`, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.addInitScript(() => {
      window.__cls = 0;
      new PerformanceObserver((list) => {
        for (const e of list.getEntries()) if (!e.hadRecentInput) window.__cls += e.value;
      }).observe({ type: "layout-shift", buffered: true });
    });
    await page.goto(url);
    await page.waitForTimeout(2000);
    expect(await page.evaluate(() => window.__cls)).toBeLessThan(0.02);
  });
}
