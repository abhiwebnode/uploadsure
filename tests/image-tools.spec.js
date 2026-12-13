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

// JFIF density: units byte at 13, X/Y density at 14-17.
const jpegDpi = (b) => (b[2] === 0xff && b[3] === 0xe0 && b[13] === 1 ? (b[14] << 8) | b[15] : null);
// PNG pHYs: pixels per metre → DPI.
function pngDpi(b) {
  const i = Buffer.from(b).indexOf("pHYs");
  return i < 0 ? null : Math.round(Buffer.from(b).readUInt32BE(i + 4) * 0.0254);
}

test("resize in cm uses DPI, writes it into the file, and fits KB", async ({ page }) => {
  await page.selectOption("#rUnit", "cm");
  await page.fill("#rW", "3.5");
  await page.fill("#rH", "4.5");
  await page.fill("#rDpi", "300");
  await page.fill("#rMinKB", "20");
  await page.fill("#rMaxKB", "50");
  await expect(page.locator("#rSummary")).toContainText("413 × 531 px at 300 DPI");
  await page.setInputFiles("#rFile", await imageFile(page, { w: 1600, h: 1200 }));
  const out = await download(page, () => page.locator("#rOut button").click());
  expect(out.name).toBe("photo_3.5x4.5cm.jpg");
  expect(imageSize(out.bytes)).toMatchObject({ w: 413, h: 531, type: "jpeg" });
  expect(jpegDpi(out.bytes)).toBe(300);
  expect(out.bytes.length).toBeGreaterThanOrEqual(20 * 1024);
  expect(out.bytes.length).toBeLessThanOrEqual(50 * 1000);
});

test("resize in inches keeps PNG and records DPI", async ({ page }) => {
  await page.selectOption("#rPreset", { label: "US passport / visa · 2 × 2 in" });
  await expect(page.locator("#rSummary")).toContainText("600 × 600 px at 300 DPI");
  await page.setInputFiles("#rFile", await imageFile(page, { name: "logo.png", type: "image/png" }));
  const out = await download(page, () => page.locator("#rOut button").click());
  expect(imageSize(out.bytes)).toMatchObject({ w: 600, h: 600, type: "png" });
  expect(pngDpi(out.bytes)).toBe(300);
});

test("switching unit converts the numbers (default 300 DPI)", async ({ page }) => {
  await page.fill("#rW", "413");
  await page.fill("#rH", "531");
  await page.selectOption("#rUnit", "cm");
  await expect(page.locator("#rW")).toHaveValue("3.5");
  await expect(page.locator("#rH")).toHaveValue("4.5");
  await page.selectOption("#rUnit", "mm");
  await expect(page.locator("#rW")).toHaveValue("35");
  await page.selectOption("#rUnit", "px");
  await expect(page.locator("#rW")).toHaveValue("413");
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

// A heavy, photo-like JPEG (noise defeats compression, like a real scan).
async function noisyPhoto(page, name, seed, w = 2400, h = 3200) {
  const b64 = await page.evaluate(async ({ w, h, seed }) => {
    const c = document.createElement("canvas");
    c.width = w; c.height = h;
    const x = c.getContext("2d");
    const d = x.createImageData(w, h);
    for (let i = 0; i < d.data.length; i += 4) {
      seed = (seed * 1103515245 + 12345) & 0x7fffffff;
      const n = seed % 90;
      d.data[i] = 150 + n; d.data[i + 1] = 140 + (n >> 1); d.data[i + 2] = 120 + (n >> 2); d.data[i + 3] = 255;
    }
    x.putImageData(d, 0, 0);
    x.fillStyle = "#111"; x.font = `${w / 20}px sans-serif`; x.fillText("SCANNED PAGE", w / 10, h / 4);
    const blob = await new Promise((r) => c.toBlob(r, "image/jpeg", 0.95));
    const bytes = new Uint8Array(await blob.arrayBuffer());
    let s = ""; for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    return btoa(s);
  }, { w, h, seed });
  return { name, mimeType: "image/jpeg", buffer: Buffer.from(b64, "base64") };
}

for (const limitKB of [200, 100]) {
  test(`images to PDF under ${limitKB} KB`, async ({ page }) => {
    const files = [await noisyPhoto(page, "a.jpg", 7), await noisyPhoto(page, "b.jpg", 99), await noisyPhoto(page, "c.jpg", 12345)];
    const inputKB = files.reduce((s, f) => s + f.buffer.length, 0) / 1024;
    expect(inputKB).toBeGreaterThan(limitKB * 5); // the input really is far too big
    await page.setInputFiles("#pFile", files);
    await page.fill("#pMaxKB", String(limitKB));
    await page.click("#pMake");
    await expect(page.locator("#pOut")).toContainText(`limit ${limitKB} KB`, { timeout: 45000 });
    const out = await download(page, () => page.locator("#pOut button").click());
    expect(out.name).toBe(`documents_${limitKB}kb.pdf`);
    expect(out.bytes.length).toBeLessThanOrEqual(limitKB * 1000);
    expect(out.bytes.length).toBeGreaterThan(limitKB * 1000 * 0.5); // used the budget, not crushed
    expect((await PDFLib.PDFDocument.load(out.bytes)).getPageCount()).toBe(3);
  });
}

test("HTML to image", async ({ page }) => {
  await page.fill("#htmlSrc", '<div style="padding:20px;background:#fe0">Hello</div>');
  await page.click("#htmlRender");
  const out = await download(page, () => page.locator("#htmlOut button").click());
  expect(imageSize(out.bytes).type).toBe("png");
});
