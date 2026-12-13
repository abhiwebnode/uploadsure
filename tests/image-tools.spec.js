// Image tools: sizes, formats and ZIP output are what the user asked for.
import { test, expect } from "@playwright/test";
import { PDFLib, imageFile, download, imageSize, zipEntries, watchErrors, dismissConsent } from "./helpers.js";

let errors;
test.beforeEach(async ({ page }) => {
  await dismissConsent(page);
  errors = watchErrors(page);
  await page.goto("/image-tools.html");
});
test.afterEach(() => expect(errors).toEqual([]));

test("compress lands under the KB limit", async ({ page }) => {
  await page.fill("#cKB", "30");
  await page.setInputFiles("#cFile", await imageFile(page, { w: 2000, h: 1500 }));
  const out = await download(page, () => page.locator("#cOut button").click());
  expect(out.bytes.length).toBeLessThanOrEqual(30 * 1024);
  expect(imageSize(out.bytes).type).toBe("jpeg");
});

test("batch download is one ZIP", async ({ page }) => {
  await page.setInputFiles("#cFile", [await imageFile(page, { name: "one.jpg" }), await imageFile(page, { name: "two.jpg" })]);
  await expect(page.locator("#cOut button")).toHaveText("Download all (ZIP)");
  const out = await download(page, () => page.locator("#cOut button").click());
  expect(out.name).toBe("uploadsure-images.zip");
  expect(zipEntries(out.bytes)).toHaveLength(2);
});

test("resize gives exact pixels", async ({ page }) => {
  await page.fill("#rW", "200");
  await page.fill("#rH", "230");
  await page.setInputFiles("#rFile", await imageFile(page));
  const out = await download(page, () => page.locator("#rOut button").click());
  expect(imageSize(out.bytes)).toMatchObject({ w: 200, h: 230 });
});

test("convert PNG to JPG", async ({ page }) => {
  await page.locator("#convSeg button", { hasText: /JPE?G/i }).first().click();
  await page.setInputFiles("#vFile", await imageFile(page, { name: "a.png", type: "image/png" }));
  const out = await download(page, () => page.locator("#vOut button").click());
  expect(imageSize(out.bytes).type).toBe("jpeg");
});

test("images to PDF", async ({ page }) => {
  await page.setInputFiles("#pFile", [await imageFile(page, { name: "1.jpg" }), await imageFile(page, { name: "2.jpg" })]);
  await page.click("#pMake");
  const out = await download(page, () => page.locator("#pOut button").click());
  expect((await PDFLib.PDFDocument.load(out.bytes)).getPageCount()).toBe(2);
});

test("HTML to image", async ({ page }) => {
  await page.fill("#htmlSrc", '<div style="padding:20px;background:#fe0">Hello</div>');
  await page.click("#htmlRender");
  const out = await download(page, () => page.locator("#htmlOut button").click());
  expect(imageSize(out.bytes).type).toBe("png");
});
