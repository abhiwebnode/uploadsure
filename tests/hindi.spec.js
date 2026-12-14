// Hindi exam pages: language, hreflang pairs, and the resizer in Hindi.
import { test, expect } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";
import { ROOT, imageFile, download, imageSize, watchErrors, dismissConsent } from "./helpers.js";

const HINDI = fs.readdirSync(ROOT).filter((f) => f.endsWith("-hindi.html")).sort();
const read = (f) => fs.readFileSync(path.join(ROOT, f), "utf8");
const alt = (html, lang) => (html.match(new RegExp(`hreflang="${lang}" href="([^"]+)"`)) || [])[1];

test("every Hindi page is lang=hi and pairs with its English page both ways", () => {
  expect(HINDI.length).toBeGreaterThanOrEqual(20);
  for (const f of HINDI) {
    const hi = read(f);
    expect(hi, f).toContain('<html lang="hi"');
    const enFile = f.replace(/-hindi\.html$/, ".html");
    const en = read(enFile);
    expect(alt(hi, "hi-IN"), f).toBe(`https://www.uploadsure.in/${f}`);
    expect(alt(hi, "en-IN"), f).toBe(`https://www.uploadsure.in/${enFile}`);
    expect(alt(en, "hi-IN"), enFile).toBe(`https://www.uploadsure.in/${f}`);
    expect(hi).toContain(`<link rel="canonical" href="https://www.uploadsure.in/${f}">`);
    expect(en, enFile).not.toContain('class="lang-switch"'); // the header toggle switches language
    expect(hi, f).not.toContain('class="lang-switch"');
    for (const m of hi.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)) JSON.parse(m[1]);
  }
});

test("internal notes never reach a page", () => {
  for (const f of fs.readdirSync(ROOT).filter((x) => x.endsWith(".html"))) {
    expect(read(f), f).not.toMatch(/SEO hook|Update yearly|before publishing|Pixel-exact validator|page should say/);
  }
});

test("Hindi page: resizer speaks Hindi and still hits the spec", async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto("/ssc-cgl-signature-hindi.html");
  await dismissConsent(page);
  await expect(page.locator("h1")).toContainText("सिग्नेचर साइज");
  await expect(page.locator("#examBody .drop .t").first()).toHaveText("सिग्नेचर यहाँ डालें");
  const spec = JSON.parse(await page.locator("#exam-spec").textContent()).docs.signature;
  await page.locator(".ai-clean").first().uncheck(); // the test image has no ink to clean
  await page.locator('.drop input[type="file"]').first().setInputFiles(await imageFile(page, { w: 1200, h: 500, face: false }));
  await expect(page.locator(".result .rfg-title").first()).toHaveText("SSC CGL के लिए तैयार");
  const out = await download(page, () => page.locator(".result .dl").first().click());
  expect(imageSize(out.bytes)).toMatchObject({ w: spec.width, h: spec.height, type: "jpeg" });
  expect(out.bytes.length).toBeGreaterThanOrEqual(spec.minKB * 1024);
  expect(out.bytes.length).toBeLessThanOrEqual(spec.maxKB * 1000);
  await expect(page.locator(".result .dl").first()).toHaveText("सिग्नेचर डाउनलोड करें");
  await page.click("#langBtn");
  await expect(page).toHaveURL(/\/ssc-cgl-signature\.html$/);
  await expect(page.locator("#examBody .drop .t").first()).toHaveText("Drop your signature here");
  expect(errors).toEqual([]);
});

test("Hindi home pairs with the English home and links to working Hindi pages", async ({ page }) => {
  const hi = read("hindi.html"), en = read("index.html");
  expect(hi).toContain('<html lang="hi"');
  expect(alt(hi, "en-IN")).toBe("https://www.uploadsure.in/");
  expect(alt(hi, "hi-IN")).toBe("https://www.uploadsure.in/hindi.html");
  expect(alt(en, "hi-IN")).toBe("https://www.uploadsure.in/hindi.html");
  expect(hi).not.toContain("google-site-verification"); // stays on index.html only
  for (const m of hi.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)) JSON.parse(m[1]);
  // every local link on the page points at a file that exists
  for (const [, href] of hi.matchAll(/href="([^"#:?]+\.html)/g)) expect(fs.existsSync(path.join(ROOT, href)), href).toBe(true);
  for (const f of HINDI.filter((x) => x !== "exam-photo-size-hindi.html")) expect(read(f), f).toContain('<a href="hindi.html">होम</a>');

  const errors = watchErrors(page);
  await page.goto("/index.html");
  await dismissConsent(page);
  await expect(page.locator(".lang-switch")).toHaveCount(0); // the header toggle does this now
  await page.click("#langBtn");
  await expect(page).toHaveURL(/\/hindi\.html$/);
  await expect(page.locator("h1")).toContainText("फोटो और PDF का साइज बदलें");
  await expect(page.locator("#exams .exam-card")).toHaveCount(10);
  await page.locator("#exams .exam-card").first().click();
  await expect(page).toHaveURL(/ssc-cgl-signature-hindi\.html$/);
  expect(errors).toEqual([]);
});
