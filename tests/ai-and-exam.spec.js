// AI tools (local models) and the exam-page spec fixer.
import { test, expect } from "@playwright/test";
import { imageFile, download, imageSize, watchErrors, dismissConsent } from "./helpers.js";

let errors;
test.beforeEach(async ({ page }) => { await dismissConsent(page); errors = watchErrors(page); });
test.afterEach(() => expect(errors).toEqual([]));

test("background remover runs the local model", async ({ page }) => {
  await page.goto("/ai-tools.html");
  await page.setInputFiles("#aiBgFile", await imageFile(page, { w: 400, h: 300 }));
  await expect(page.locator("#aiBgOut img").first()).toBeVisible({ timeout: 45_000 });
});

test("object remover fills the painted area (OpenCV in a worker)", async ({ page }) => {
  await page.goto("/ai-tools.html");
  await page.setInputFiles("#objRemoveFile", await imageFile(page, { w: 600, h: 400, face: false }));
  const canvas = page.locator("#objRemoveCanvas");
  await canvas.scrollIntoViewIfNeeded();
  const box = await canvas.boundingBox();
  // The test image has a red square at 10-18% of width/height.
  await page.mouse.move(box.x + box.width * 0.08, box.y + box.height * 0.08);
  await page.mouse.down();
  for (let f = 0.08; f <= 0.2; f += 0.02) await page.mouse.move(box.x + box.width * f, box.y + box.height * f, { steps: 3 });
  for (let f = 0.08; f <= 0.2; f += 0.02) await page.mouse.move(box.x + box.width * 0.2, box.y + box.height * f, { steps: 3 });
  for (let f = 0.08; f <= 0.2; f += 0.02) await page.mouse.move(box.x + box.width * f, box.y + box.height * 0.2, { steps: 3 });
  for (let f = 0.08; f <= 0.2; f += 0.02) await page.mouse.move(box.x + box.width * 0.08, box.y + box.height * f, { steps: 3 });
  await page.mouse.up();
  await page.click("#objRemoveFill");
  await expect(page.locator("#objRemoveOut img")).toBeVisible({ timeout: 45_000 });
  expect(await page.evaluate(() => typeof window.cv)).toBe("undefined"); // stayed off the page
});

test("exam page fixes a signature to spec (SSC CGL)", async ({ page }) => {
  await page.goto("/ssc-cgl-signature.html");
  const spec = JSON.parse(await page.locator("#exam-spec").textContent()).docs.signature;
  await page.locator('.drop input[type="file"]').first().setInputFiles(await imageFile(page, { w: 1200, h: 500, face: false }));
  const out = await download(page, () => page.locator(".result .dl").first().click());
  expect(imageSize(out.bytes)).toMatchObject({ w: spec.width, h: spec.height, type: "jpeg" });
  expect(out.bytes.length).toBeGreaterThanOrEqual(spec.minKB * 1024);
  expect(out.bytes.length).toBeLessThanOrEqual(spec.maxKB * 1000);
});

// New exam pages: the first upload box on each page makes a file inside its band.
for (const [file, key] of [["tnpsc-photo-signature.html", "photo"], ["dsssb-photo-signature.html", "postcardPhoto"]]) {
  test(`exam page fixes the first document to spec (${file})`, async ({ page }) => {
    await page.goto("/" + file);
    const docs = JSON.parse(await page.locator("#exam-spec").textContent()).docs;
    expect(Object.keys(docs)[0]).toBe(key);
    const spec = docs[key];
    await page.locator('.drop input[type="file"]').first().setInputFiles(await imageFile(page, { w: 1500, h: 2000, face: true }));
    const out = await download(page, () => page.locator(".result .dl").first().click());
    expect(imageSize(out.bytes)).toMatchObject({ w: spec.width, h: spec.height, type: "jpeg" });
    expect(out.bytes.length).toBeGreaterThanOrEqual(spec.minKB * 1024);
    expect(out.bytes.length).toBeLessThanOrEqual(spec.maxKB * 1000);
  });
}
