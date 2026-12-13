// The offline promise and the Android share-target flow.
import { test, expect } from "@playwright/test";
import { PDFLib, pdfFile, download, dismissConsent } from "./helpers.js";

test.beforeEach(async ({ page }) => dismissConsent(page));

async function waitForPrecache(page) {
  await page.goto("/index.html");
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
    // wait until the service worker controls the page and the precache is filled
    for (let i = 0; i < 100 && !navigator.serviceWorker.controller; i++) await new Promise((r) => setTimeout(r, 100));
    for (let i = 0; i < 100; i++) {
      const names = await caches.keys();
      const pre = names.find((n) => n.startsWith("uploadsure-precache-"));
      if (pre && (await (await caches.open(pre)).match("/js/redact-tool.js"))) return;
      await new Promise((r) => setTimeout(r, 150));
    }
    throw new Error("precache never filled");
  });
}

test("site and PDF tools work with no network", async ({ page, context }) => {
  await waitForPrecache(page);
  await context.setOffline(true);
  for (const p of ["/pdf-tools.html", "/image-tools.html", "/ai-tools.html", "/ssc-cgl-signature.html"]) {
    await page.goto(p);
    await expect(page.locator("h1")).toBeVisible();
  }
  await page.goto("/pdf-tools.html");
  await expect(page.locator(".offline-pill")).toBeVisible();
  await page.setInputFiles("#mFile", [pdfFile("a.pdf", 1), pdfFile("b.pdf", 2)]);
  await page.click("#mMake");
  const out = await download(page, () => page.locator("#mOut button").click());
  expect((await PDFLib.PDFDocument.load(out.bytes)).getPageCount()).toBe(3);
});

test("shared files reach the chosen tool", async ({ page }) => {
  await waitForPrecache(page);
  const pdf = pdfFile("marksheet.pdf", 3).buffer.toString("base64");
  const finalUrl = await page.evaluate(async (b64) => {
    const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
    const fd = new FormData();
    fd.append("files", new File([bytes], "marksheet.pdf", { type: "application/pdf" }));
    return (await fetch("/share-target", { method: "POST", body: fd })).url;
  }, pdf);
  expect(new URL(finalUrl).pathname).toBe("/shared.html");

  await page.goto("/shared.html");
  await expect(page.locator("#sharedFiles")).toContainText("marksheet.pdf");
  await page.getByRole("link", { name: "Split / extract pages" }).click();
  await expect(page.locator("#sEditor")).toBeVisible();
  await expect(page.locator("#sThumbs > *")).toHaveCount(3);
  expect(page.url()).not.toContain("shared=1");
});
