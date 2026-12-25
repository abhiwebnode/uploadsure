// Photo with name and date: text is printed, output hits the preset's
// exact pixels and KB band.
import { test, expect } from "@playwright/test";
import { imageFile, download, imageSize, watchErrors, dismissConsent } from "./helpers.js";

let errors;
test.beforeEach(async ({ page }) => { await dismissConsent(page); errors = watchErrors(page); });
test.afterEach(() => expect(errors).toEqual([]));

const presets = [
  { key: "tnpsc", w: 130, h: 170, minKB: 30, maxKB: 40 },
  { key: "upsc", w: 413, h: 531, minKB: 20, maxKB: 200 },
  { key: "mppsc", w: 413, h: 531, minKB: 25, maxKB: 100 },
  { key: "kerala", w: 150, h: 200, minKB: 5, maxKB: 30 },
];

for (const p of presets) {
  test(`name & date photo: ${p.key} preset`, async ({ page }) => {
    await page.goto("/photo-with-name-and-date.html");
    await page.setInputFiles("#ndFile", await imageFile(page, { w: 900, h: 1200 }));
    await page.fill("#ndName", "Rahul Kumar");
    await page.fill("#ndDate", "2026-12-10");
    await page.selectOption("#ndPreset", p.key);
    await page.click("#ndMake");
    const out = await download(page, () => page.locator("#ndOut .dl").click());

    expect(out.name).toBe(`photo_name_date_${p.w}x${p.h}.jpg`);
    expect(imageSize(out.bytes)).toMatchObject({ w: p.w, h: p.h, type: "jpeg" });
    expect(out.bytes.length).toBeGreaterThanOrEqual(p.minKB * 1024);
    expect(out.bytes.length).toBeLessThanOrEqual(p.maxKB * 1000);
    await expect(page.locator("#ndOut")).toContainText("RAHUL KUMAR · 10-12-2026");

    // The bottom strip is white with dark text; the photo above it is not.
    const stats = await page.evaluate(async (b64) => {
      const img = await createImageBitmap(await (await fetch("data:image/jpeg;base64," + b64)).blob());
      const c = new OffscreenCanvas(img.width, img.height);
      const x = c.getContext("2d");
      x.drawImage(img, 0, 0);
      const rows = (y0, y1) => {
        const d = x.getImageData(0, Math.round(y0 * img.height), img.width, Math.round((y1 - y0) * img.height)).data;
        let white = 0, dark = 0;
        for (let i = 0; i < d.length; i += 4) {
          const v = (d[i] + d[i + 1] + d[i + 2]) / 3;
          if (v > 235) white++; else if (v < 90) dark++;
        }
        return { white: white / (d.length / 4), dark: dark / (d.length / 4) };
      };
      return { strip: rows(0.8, 1), photo: rows(0.05, 0.6) };
    }, Buffer.from(out.bytes).toString("base64"));
    expect(stats.strip.white).toBeGreaterThan(0.5);
    expect(stats.strip.dark).toBeGreaterThan(0.03);
    expect(stats.strip.white).toBeGreaterThan(stats.photo.white + 0.15);
  });
}

test("name & date photo: custom size and empty-name guard", async ({ page }) => {
  await page.goto("/photo-with-name-and-date.html");
  await page.setInputFiles("#ndFile", await imageFile(page, { w: 640, h: 480 }));
  await expect(page.locator("#ndMake")).toBeDisabled();
  await page.fill("#ndName", "A. Sharma");
  await page.selectOption("#ndPreset", "custom");
  await page.fill("#ndW", "300");
  await page.fill("#ndH", "400");
  await page.fill("#ndMinKB", "10");
  await page.fill("#ndMaxKB", "50");
  await page.click("#ndMake");
  const out = await download(page, () => page.locator("#ndOut .dl").click());
  expect(imageSize(out.bytes)).toMatchObject({ w: 300, h: 400, type: "jpeg" });
  expect(out.bytes.length).toBeLessThanOrEqual(50 * 1000);
  expect(out.bytes.length).toBeGreaterThanOrEqual(10 * 1024);
});
