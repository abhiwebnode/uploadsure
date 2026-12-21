// The document helper: questionnaire → every file at the exact size.
import { test, expect } from "@playwright/test";
import { imageFile, download, imageSize, zipEntries, watchErrors } from "./helpers.js";

const consentOnly = (page) => page.addInitScript(() => {
  try { localStorage.setItem("uploadsure_cookie_consent", "declined"); localStorage.setItem("uploadsure-install-dismissed", String(Date.now())); } catch (e) {}
});
const seen = (page) => page.addInitScript(() => { try { localStorage.setItem("uploadsure-wizard-seen", "1"); } catch (e) {} });

let errors;
test.beforeEach(async ({ page }) => { errors = watchErrors(page); await consentOnly(page); });
test.afterEach(() => expect(errors).toEqual([]));

test("opens once on a first visit to the home page, never on tool pages", async ({ page }) => {
  await page.goto("/merge-pdf.html");
  await page.waitForTimeout(2500);
  await expect(page.locator(".fw-overlay")).toHaveCount(0);
  await page.goto("/index.html");
  await expect(page.locator(".fw-overlay")).toBeVisible({ timeout: 6000 });
  await expect(page.locator(".fw-q")).toHaveText("What are you preparing for?");
  await page.keyboard.press("Escape");
  await expect(page.locator(".fw-overlay")).toBeHidden();
  await page.reload();
  await page.waitForTimeout(2500);
  await expect(page.locator(".fw-overlay")).toHaveCount(0);
});

test("exam path: IBPS PO → photo + signature → ZIP of both", async ({ page }) => {
  await seen(page);
  await page.goto("/index.html?wizard=1");
  await page.locator(".fw-opt", { hasText: "Government job" }).click();
  await page.fill(".fw-search", "ibps po");
  await page.locator(".fw-opt", { hasText: "IBPS PO" }).first().click();
  await expect(page.locator(".fw-q")).toHaveText("IBPS PO");
  const items = page.locator(".fw-docs .pack-item");
  await expect(items).toHaveCount(4);
  await items.nth(0).locator('input[type="file"]').first().setInputFiles(await imageFile(page, { w: 900, h: 1200 }));
  await expect(items.nth(0).locator(".result.show")).toBeVisible({ timeout: 20000 });
  await expect(page.locator(".fw-all")).toBeHidden();
  await items.nth(1).locator('input[type="file"]').first().setInputFiles(await imageFile(page, { w: 800, h: 300, face: false }));
  await expect(page.locator(".fw-all")).toBeVisible({ timeout: 20000 });
  const zip = await download(page, () => page.locator(".fw-all button").click());
  expect(zip.name).toBe("ibps_po_documents.zip");
  expect(zipEntries(zip.bytes).sort()).toEqual(["ibps_po_photo_200x230.jpg", "ibps_po_signature_140x60.jpg"]);
});

test("not listed: signature 6 × 2 cm → 472 × 157 px at 200 DPI", async ({ page }) => {
  await seen(page);
  await page.goto("/merge-pdf.html?wizard=1");
  await page.locator(".fw-opt", { hasText: "Something else" }).click();
  await page.locator(".fw-opt", { hasText: "Signature" }).click();
  await page.locator(".fw-chip", { hasText: "6 × 2 cm" }).click();
  await expect(page.locator(".fw-px")).toHaveText("= 472 × 157 pixels at 200 DPI");
  await page.click(".fw-go");
  await page.locator('.fw-docs input[type="file"]').first().setInputFiles(await imageFile(page, { w: 800, h: 300, face: false }));
  const out = await download(page, () => page.locator(".fw-docs .result .dl").click());
  expect(out.name).toBe("my_form_signature_472x157.jpg");
  expect(imageSize(out.bytes)).toMatchObject({ w: 472, h: 157 });
  expect(out.bytes.length).toBeGreaterThanOrEqual(10 * 1024);
  expect(out.bytes.length).toBeLessThanOrEqual(20 * 1000);
  await page.click(".fw-another");
  await expect(page.locator(".fw-q")).toHaveText("What do you need to prepare?");
  await page.click(".fw-back");
  await expect(page.locator(".fw-q")).toContainText("Signature: 472 × 157 px");
});

test("not listed: PDF → the compressor with the size filled in", async ({ page }) => {
  await seen(page);
  await page.goto("/index.html?wizard=1");
  await page.locator(".fw-opt", { hasText: "Something else" }).click();
  await page.locator(".fw-opt", { hasText: "Document as PDF" }).click();
  await page.locator(".fw-chip", { hasText: "500 KB" }).click();
  await page.click(".fw-go");
  await expect(page).toHaveURL(/compress-pdf-to-200kb\.html\?kb=500$/);
  await expect(page.locator("#pcTargetKB")).toHaveValue("500");
});

test("the menu item opens it without leaving the page", async ({ page }) => {
  await seen(page);
  await page.goto("/pdf-tools.html");
  await page.evaluate(() => document.querySelector('a[href="?wizard=1"]').click());
  await expect(page.locator(".fw-overlay")).toBeVisible();
  await expect(page).toHaveURL(/pdf-tools\.html$/);
});
