// Single-tool pages built by tools/build-tool-pages.mjs: each one runs its real tool.
import { test, expect } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";
import { ROOT, PDFLib, pdfFile, imageFile, imageSize, download, watchErrors, dismissConsent } from "./helpers.js";

const read = (f) => fs.readFileSync(path.join(ROOT, f), "utf8");
const DIR = path.join(ROOT, "tools/tool-pages");
const PAGES = fs.readdirSync(DIR).flatMap((f) => JSON.parse(fs.readFileSync(path.join(DIR, f), "utf8")).pages);
const load = (bytes) => PDFLib.PDFDocument.load(bytes);

let errors;
test.beforeEach(async ({ page }) => { await dismissConsent(page); errors = watchErrors(page); });
test.afterEach(() => expect(errors).toEqual([]));

test("every tool page is in the sitemap once, cached offline, linked and unique", () => {
  const sitemap = read("sitemap.xml"), sw = read("service-worker.js");
  const others = fs.readdirSync(ROOT).filter((f) => f.endsWith(".html"));
  const seen = new Set();
  for (const p of PAGES) {
    const html = read(p.file);
    expect(sitemap.split(`https://www.uploadsure.in/${p.file}<`).length - 1, p.file).toBe(1);
    expect(sw, p.file).toContain(`"/${p.file}"`);
    expect(html).toContain(`<link rel="canonical" href="https://www.uploadsure.in/${p.file}">`);
    expect(html).not.toContain("Merge PDF Files");
    expect(others.filter((f) => f !== p.file && read(f).includes(`href="${p.file}"`)).length, `${p.file}: links from other pages`).toBeGreaterThanOrEqual(2);
    for (const [, href] of html.matchAll(/href="([^"#:?/]+\.html)/g)) expect(fs.existsSync(path.join(ROOT, href)), `${p.file} → ${href}`).toBe(true);
    for (const [, j] of html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)) JSON.parse(j);
    for (const k of [p.title[0], p.description, p.h1[0]]) { expect(seen.has(k), k).toBe(false); seen.add(k); }
  }
});

test("split PDF page keeps the pages asked for", async ({ page }) => {
  await page.goto("/split-pdf.html");
  await page.setInputFiles("#sFile", pdfFile("a.pdf", 9));
  await page.fill("#sRange", "1,3,7-9");
  await page.click("#sMake");
  const out = await download(page, () => page.locator("#sOut button").click());
  expect((await load(out.bytes)).getPageCount()).toBe(5);
});

test("rotate PDF page turns every page clockwise", async ({ page }) => {
  await page.goto("/rotate-pdf.html");
  await page.setInputFiles("#rpFile", pdfFile("a.pdf", 2));
  await page.click("#rpApply");
  const out = await download(page, () => page.locator("#rpOut button").click());
  expect((await load(out.bytes)).getPages().map((p) => p.getRotation().angle)).toEqual([90, 90]);
});

test("organize page removes a page", async ({ page }) => {
  await page.goto("/organize-pdf-pages.html");
  await page.setInputFiles("#orgFile", pdfFile("a.pdf", 3));
  await page.locator("#orgThumbs .pg button").first().click();
  await page.click("#orgMake");
  const out = await download(page, () => page.locator("#orgOut button").click());
  expect((await load(out.bytes)).getPageCount()).toBe(2);
});

test("page numbers, watermark and crop pages give a changed PDF", async ({ page }) => {
  for (const [url, id, setup] of [
    ["add-page-numbers-to-pdf", "pn", () => page.fill("#pnStart", "25")],
    ["watermark-pdf", "wp", () => page.fill("#wpText", "FOR KYC ONLY")],
    ["crop-pdf", "cp", () => page.fill("#cpMargin", "10")],
  ]) {
    await page.goto(`/${url}.html`);
    await setup();
    await page.setInputFiles(`#${id}File`, pdfFile("a.pdf", 2));
    await page.click(`#${id}Apply`);
    const out = await download(page, () => page.locator(`#${id}Out button`).click());
    const doc = await load(out.bytes);
    expect(doc.getPageCount()).toBe(2);
    if (id === "cp") expect(doc.getPage(0).getCropBox().width).toBeCloseTo(612 * 0.8, 0);
  }
});

test("sign PDF page places a signature, and can sign a second page after that", async ({ page }) => {
  await page.goto("/sign-pdf.html");
  await page.setInputFiles("#spPdfFile", pdfFile("a.pdf", 2));
  await page.setInputFiles("#spSigFile", await imageFile(page, { name: "s.png", type: "image/png", w: 300, h: 100, face: false }));
  await page.click("#spApply");
  const one = await download(page, () => page.locator("#spOut button").click());
  await page.setInputFiles("#spPdfFile", { name: "signed.pdf", mimeType: "application/pdf", buffer: one.bytes });
  await page.fill("#spPage", "2");
  await page.click("#spApply");
  await expect(page.locator("#spOut")).toContainText("page 2");
});

test("hide details page removes the text for real", async ({ page }) => {
  await page.goto("/redact-pdf.html");
  await page.setInputFiles("#rdFile", pdfFile("a.pdf", 1));
  await expect(page.locator("#rdEditor")).toBeVisible();
  const c = page.locator("#rdCanvas");
  await c.scrollIntoViewIfNeeded();
  const b = await c.boundingBox();
  await page.mouse.move(b.x + 20, b.y + 20);
  await page.mouse.down();
  await page.mouse.move(b.x + b.width * 0.8, b.y + 90, { steps: 4 });
  await page.mouse.up();
  await page.click("#rdApply");
  const out = await download(page, () => page.locator("#rdOut button").click());
  expect(out.bytes.toString("latin1")).not.toContain("SECRET");
});

test("crop image page gives the exact pixels under the KB limit", async ({ page }) => {
  await page.goto("/crop-image.html");
  await page.setInputFiles("#xFile", await imageFile(page, { w: 1200, h: 1600 }));
  await page.fill("#xW", "200"); await page.fill("#xH", "230"); await page.fill("#xKB", "50");
  await page.click("#xApply");
  const out = await download(page, () => page.locator("#xOut button").click());
  expect(imageSize(out.bytes)).toMatchObject({ w: 200, h: 230, type: "jpeg" });
  expect(out.bytes.length).toBeLessThanOrEqual(50 * 1024);
});

test("PNG to JPG page makes a real JPG of the same size", async ({ page }) => {
  await page.goto("/png-to-jpg.html");
  await page.setInputFiles("#vFile", await imageFile(page, { name: "shot.png", type: "image/png", w: 640, h: 480 }));
  const out = await download(page, () => page.locator("#vOut button").click());
  expect(imageSize(out.bytes)).toMatchObject({ w: 640, h: 480, type: "jpeg" });
});

test("SureAI opens the new pages", async ({ page }) => {
  await page.goto("/index.html");
  await page.waitForFunction(() => window.SureAI);
  expect(await page.evaluate(() => ["split pdf", "rotate pdf", "crop pdf", "sign pdf", "hide aadhaar number", "crop photo", "png to jpg", "watermark pdf"]
    .map((q) => window.SureAI.answer(q).cards[0].page)))
    .toEqual(["split-pdf.html", "rotate-pdf.html", "crop-pdf.html", "sign-pdf.html", "redact-pdf.html", "crop-image.html", "png-to-jpg.html", "watermark-pdf.html"]);
});

test("tool pages have no English line left in Hindi mode, short ones included", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("uploadsure-lang", "hi"));
  for (const p of PAGES) {
    await page.goto("/" + p.file);
    await expect(page.locator("html")).toHaveAttribute("lang", "hi");
    const left = await page.locator("main h1, main .sec-head p, .lp-body h2, .lp-body li, .lp-body p, .faq-list summary, .faq-list p").evaluateAll((els) =>
      els.map((e) => e.textContent.trim()).filter((x) => !/[\u0900-\u097F]/.test(x)));
    expect(left, p.file).toEqual([]);
  }
});
