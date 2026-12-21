// Single-tool landing pages: each one loads its tool, with the preset for that page.
import { test, expect } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";
import { ROOT, PDFLib, pdfFile, imageFile, imageSize, download, zipEntries, watchErrors, dismissConsent } from "./helpers.js";

const PAGES = [
  "compress-image-to-20kb.html", "compress-image-to-50kb.html", "compress-image-to-100kb.html",
  "resize-photo-3-5x4-5-cm.html", "merge-pdf.html", "compress-pdf-to-200kb.html",
  "remove-pdf-password.html", "remove-background.html", "jpg-to-pdf.html", "pdf-to-jpg.html",
];

let errors;
test.beforeEach(async ({ page }) => { await dismissConsent(page); errors = watchErrors(page); });
test.afterEach(() => expect(errors).toEqual([]));

test("every landing page is in the sitemap, the footer and the offline cache", async () => {
  const sitemap = fs.readFileSync(path.join(ROOT, "sitemap.xml"), "utf8");
  const sw = fs.readFileSync(path.join(ROOT, "service-worker.js"), "utf8");
  for (const p of PAGES) {
    expect(sitemap, p).toContain(`https://www.uploadsure.in/${p}<`);
    expect(sw, p).toContain(`"/${p}"`);
  }
});

for (const kb of [20, 50, 100]) {
  test(`compress to ${kb} KB: preset and result`, async ({ page }) => {
    await page.goto(`/compress-image-to-${kb}kb.html`);
    await expect(page.locator("h1")).toHaveText(`Compress Image to ${kb} KB`);
    await expect(page.locator("#cKB")).toHaveValue(String(kb));
    await page.setInputFiles("#cFile", await imageFile(page, { w: 2400, h: 1800 }));
    const out = await download(page, () => page.locator("#cOut button").click());
    expect(out.bytes.length).toBeLessThanOrEqual(kb * 1024);
    expect(out.name).toContain(`_${kb}kb.jpg`);
  });
}

test("resize page is preset to 3.5 × 4.5 cm and gives 413 × 531 px", async ({ page }) => {
  await page.goto("/resize-photo-3-5x4-5-cm.html");
  await expect(page.locator("#rUnit")).toHaveValue("cm");
  await expect(page.locator("#rW")).toHaveValue("3.5");
  await expect(page.locator("#rH")).toHaveValue("4.5");
  await page.setInputFiles("#rFile", await imageFile(page, { w: 1200, h: 1600 }));
  const out = await download(page, () => page.locator("#rOut button").click());
  expect(imageSize(out.bytes)).toMatchObject({ w: 413, h: 531 });
});

test("merge PDF page merges", async ({ page }) => {
  await page.goto("/merge-pdf.html");
  await page.setInputFiles("#mFile", [pdfFile("a.pdf", 2), pdfFile("b.pdf", 3)]);
  await page.click("#mMake");
  const out = await download(page, () => page.locator("#mOut button").click());
  expect((await PDFLib.PDFDocument.load(out.bytes)).getPageCount()).toBe(5);
});

test("compress PDF page starts on Custom size, 200 KB", async ({ page }) => {
  await page.goto("/compress-pdf-to-200kb.html");
  await expect(page.locator('#pcSeg [data-lvl="target"]')).toHaveClass(/on/);
  await expect(page.locator("#pcTargetField")).toBeVisible();
  await expect(page.locator("#pcTargetKB")).toHaveValue("200");
});

test("JPG to PDF page builds a PDF", async ({ page }) => {
  await page.goto("/jpg-to-pdf.html");
  await page.setInputFiles("#pFile", [await imageFile(page, { name: "1.jpg" }), await imageFile(page, { name: "2.jpg" })]);
  await page.click("#pMake");
  const out = await download(page, () => page.locator("#pOut button").click());
  expect((await PDFLib.PDFDocument.load(out.bytes)).getPageCount()).toBe(2);
});

test("PDF to JPG page exports pages", async ({ page }) => {
  await page.goto("/pdf-to-jpg.html");
  await page.setInputFiles("#p2jFile", pdfFile("report.pdf", 2));
  const out = await download(page, () => page.locator("#p2jOut button").click());
  expect(zipEntries(out.bytes)).toEqual(["page-01.jpg", "page-02.jpg"]);
});

test("remove password and remove background pages load their tools", async ({ page }) => {
  await page.goto("/remove-pdf-password.html");
  await expect(page.locator("#ulMake")).toBeDisabled();
  await page.setInputFiles("#ulFile", pdfFile("a.pdf", 1));
  await page.goto("/remove-background.html");
  await expect(page.locator("#aiBgFile")).toHaveCount(1);
});
