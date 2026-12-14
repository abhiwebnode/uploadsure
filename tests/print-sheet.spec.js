// Passport photo print sheet: photos at true size on the chosen paper,
// 300 DPI JPG and an exact-size PDF.
import { test, expect } from "@playwright/test";
import { imageFile, download, imageSize, watchErrors, dismissConsent, PDFLib } from "./helpers.js";

let errors;
test.beforeEach(async ({ page }) => { await dismissConsent(page); errors = watchErrors(page); });
test.afterEach(() => expect(errors).toEqual([]));

const jpegDpi = (b) => (b[2] === 0xff && b[3] === 0xe0 && b[13] === 1 ? (b[14] << 8) | b[15] : null);
const px = (mm) => Math.round((mm / 25.4) * 300);

async function makeSheet(page, { size, paper, count } = {}) {
  await page.goto("/passport-photo-print-sheet.html");
  await page.setInputFiles("#psFile", await imageFile(page, { w: 900, h: 1200 }));
  if (size) await page.selectOption("#psSize", size);
  if (paper) await page.selectOption("#psPaper", paper);
  if (count) await page.fill("#psCount", String(count));
  await page.click("#psMake");
  await expect(page.locator("#psOut")).toContainText("Sheet ready");
}

/* Share of non-white pixels at the centre of each 300-DPI photo slot vs in the gaps. */
async function inkAt(page, bytes, points) {
  return page.evaluate(async ({ b64, points }) => {
    const img = await createImageBitmap(await (await fetch("data:image/jpeg;base64," + b64)).blob());
    const c = new OffscreenCanvas(img.width, img.height);
    const x = c.getContext("2d");
    x.drawImage(img, 0, 0);
    return points.map(([px, py]) => {
      const d = x.getImageData(px - 3, py - 3, 6, 6).data;
      let sum = 0;
      for (let i = 0; i < d.length; i += 4) sum += (d[i] + d[i + 1] + d[i + 2]) / 3;
      return Math.round(sum / (d.length / 4));
    });
  }, { b64: Buffer.from(bytes).toString("base64"), points });
}

test("print sheet: 8 India passport photos on a 4×6, 300 DPI", async ({ page }) => {
  await makeSheet(page);
  await expect(page.locator("#psSummary")).toContainText("8 photos of 3.5×4.5 cm");
  const out = await download(page, () => page.locator(".ps-dl-jpg").click());
  expect(out.name).toBe("photo_8x_3.5x4.5cm_on_4x6.jpg");
  // 4 across × 2 down needs the 4×6 turned sideways: 6×4 in = 1800×1200.
  expect(imageSize(out.bytes)).toMatchObject({ w: 1800, h: 1200, type: "jpeg" });
  expect(jpegDpi(out.bytes)).toBe(300);

  // Grid: 4×35 + 3×2 = 146 mm wide, 2×45 + 2 = 92 mm tall, centred.
  const x0 = (152.4 - 146) / 2, y0 = (101.6 - 92) / 2;
  const photoCentres = [0, 1, 2, 3].map((c) => [px(x0 + c * 37 + 17.5), px(y0 + 22.5)]);
  const corner = [[5, 5], [1795, 1195]];
  const v = await inkAt(page, out.bytes, [...photoCentres, ...corner]);
  v.slice(0, 4).forEach((g) => expect(g).toBeLessThan(235)); // photo there
  v.slice(4).forEach((g) => expect(g).toBeGreaterThan(250)); // white margin
});

test("print sheet: A4 PDF is exactly A4 and holds 30 photos", async ({ page }) => {
  await makeSheet(page, { paper: "a4" });
  await expect(page.locator("#psSummary")).toContainText("30 photos");
  const out = await download(page, () => page.locator(".ps-dl-pdf").click());
  expect(out.name).toBe("photo_30x_3.5x4.5cm_on_a4.pdf");
  const doc = await PDFLib.PDFDocument.load(out.bytes);
  expect(doc.getPageCount()).toBe(1);
  const { width, height } = doc.getPage(0).getSize();
  expect(width).toBeCloseTo(595.28, 0);  // 210 mm
  expect(height).toBeCloseTo(841.89, 0); // 297 mm
});

test("print sheet: chosen count and 2×2 inch edge to edge", async ({ page }) => {
  await makeSheet(page, { count: 4 });
  await expect(page.locator("#psSummary")).toContainText("4 photos");
  let out = await download(page, () => page.locator(".ps-dl-jpg").click());
  expect(out.name).toBe("photo_4x_3.5x4.5cm_on_4x6.jpg");

  await page.selectOption("#psSize", "us");
  await page.fill("#psCount", "");
  await expect(page.locator("#psSummary")).toContainText("6 photos of 5.08×5.08 cm");
  await expect(page.locator("#psSummary")).toContainText("edge to edge");
  await page.click("#psMake");
  out = await download(page, () => page.locator(".ps-dl-jpg").click());
  expect(imageSize(out.bytes)).toMatchObject({ w: 1200, h: 1800 });
  await expect(page.locator("#psOut")).toContainText("without cropping");
});
