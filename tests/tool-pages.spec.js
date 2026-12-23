// Single-tool pages built by tools/build-tool-pages.mjs: each one runs its real tool.
import { test, expect } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";
import { ROOT, PDFLib, pdfFile, imageFile, imageSize, zipEntries, download, watchErrors, dismissConsent } from "./helpers.js";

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
      els.map((e) => e.textContent.trim()).filter((x) => !/[\u0900-\u097F]/.test(x) && /[a-z]{3,}/.test(x)));
    expect(left, p.file).toEqual([]);
  }
});

/* ---------- batch 2 ---------- */
test("document scanner page saves a two-page PDF under the limit", async ({ page }) => {
  await page.goto("/document-scanner.html");
  const photo = await imageFile(page, { w: 1200, h: 1600, face: false });
  await page.setInputFiles("#scanFile", [photo, photo]);
  for (let i = 1; i <= 2; i++) {
    await expect(page.locator("#scanEditor")).toBeVisible();
    await page.click("#scanAdd");
    await expect(page.locator("#scanPages .scan-page")).toHaveCount(i);
  }
  await page.selectOption("#scanLimit", "200");
  const out = await download(page, () => page.click("#scanExport"));
  expect((await load(out.bytes)).getPageCount()).toBe(2);
  expect(out.bytes.length).toBeLessThanOrEqual(200 * 1024);
});

test("signature cleaner page makes the RRB size", async ({ page }) => {
  await page.goto("/signature-cleaner.html");
  await page.selectOption("#sigCleanPreset", "sig-280x120");
  const b64 = await page.evaluate(() => {
    const c = document.createElement("canvas"); c.width = 900; c.height = 450;
    const x = c.getContext("2d"); x.fillStyle = "#e6e3dc"; x.fillRect(0, 0, 900, 450);
    x.strokeStyle = "#1b1b22"; x.lineWidth = 8; x.beginPath(); x.moveTo(150, 250);
    for (let i = 1; i <= 120; i++) x.lineTo(150 + i * 5, 230 + Math.sin(i / 6) * 70);
    x.stroke(); return c.toDataURL("image/jpeg", 0.9).split(",")[1];
  });
  await page.setInputFiles("#sigCleanFile", { name: "s.jpg", mimeType: "image/jpeg", buffer: Buffer.from(b64, "base64") });
  const out = await download(page, () => page.locator("#sigCleanOut .act-row button").click());
  expect(imageSize(out.bytes)).toMatchObject({ w: 280, h: 120 });
  expect(out.bytes.length).toBeGreaterThanOrEqual(30 * 1024);
});

test("photo checker and face blur pages load their AI and say when there is no face", async ({ page }) => {
  const plain = await (await page.goto("/photo-rejection-checker.html"), imageFile(page, { w: 600, h: 800, face: false }));
  await page.setInputFiles("#photoCheckFile", plain);
  await expect(page.locator("#photoCheckOut")).toContainText("no face found", { timeout: 45_000 });
  await page.goto("/blur-face.html");
  await page.setInputFiles("#faceBlurAiFile", plain);
  await expect(page.locator("#faceBlurAiOut")).toContainText("No faces detected", { timeout: 45_000 });
});

test("passport photo page: India is 630 x 810", async ({ page }) => {
  await page.goto("/passport-photo-maker.html");
  await page.setInputFiles("#passportFile", await imageFile(page, { w: 900, h: 1200 }));
  const out = await download(page, () => page.locator("#passportOut button").click({ timeout: 45_000 }));
  expect(imageSize(out.bytes)).toMatchObject({ w: 630, h: 810, type: "jpeg" });
});

test("change background page puts the photo on the new scene", async ({ page }) => {
  await page.goto("/change-photo-background.html");
  await page.setInputFiles("#compositeFile1", await imageFile(page, { w: 600, h: 800 }));
  await expect(page.locator("#compositeOut1")).toHaveClass(/ok/, { timeout: 45_000 });
  await page.setInputFiles("#compositeFile2", await imageFile(page, { name: "bg.jpg", w: 1600, h: 900, face: false }));
  const out = await download(page, () => page.click("#compositeExport"));
  expect(imageSize(out.bytes)).toMatchObject({ w: 1200, h: 675, type: "jpeg" });
});

test("remove object page fills a brushed area", async ({ page }) => {
  await page.goto("/remove-object-from-photo.html");
  await page.setInputFiles("#objRemoveFile", await imageFile(page, { w: 600, h: 400, face: false }));
  const c = page.locator("#objRemoveCanvas");
  await expect(c).toBeVisible();
  await c.scrollIntoViewIfNeeded();
  const b = await c.boundingBox();
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
  await page.mouse.down();
  await page.mouse.move(b.x + b.width / 2 + 30, b.y + b.height / 2, { steps: 5 });
  await page.mouse.up();
  await page.click("#objRemoveFill");
  const out = await download(page, () => page.locator("#objRemoveOut button").click({ timeout: 45_000 }));
  expect(imageSize(out.bytes)).toMatchObject({ w: 600, h: 400 });
});

test("rotate, watermark and enlarge image pages", async ({ page }) => {
  await page.goto("/rotate-image.html");
  const photo = await imageFile(page, { w: 640, h: 480 });
  await page.setInputFiles("#oFile", photo);
  await page.click('#rotSeg [data-a="90"]');
  await expect(page.locator("#oOut")).toContainText("Rotated 90");
  let out = await download(page, () => page.locator("#oOut button").click());
  expect(imageSize(out.bytes)).toMatchObject({ w: 480, h: 640 });

  await page.goto("/watermark-photo.html");
  await page.fill("#wmText", "शर्मा स्टूडियो");
  await page.click('#wmSeg [data-p="tile"]');
  await page.setInputFiles("#wFile", photo);
  out = await download(page, () => page.locator("#wOut button").click());
  expect(imageSize(out.bytes)).toMatchObject({ w: 640, h: 480 });

  await page.goto("/upscale-image.html");
  await page.setInputFiles("#uFile", photo);
  out = await download(page, () => page.locator("#uOut button").click());
  expect(imageSize(out.bytes)).toMatchObject({ w: 1280, h: 960 });
});

/* ---------- batch 3 ---------- */
const svgLogo = { name: "logo.svg", mimeType: "image/svg+xml", buffer: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="100" height="60"><circle cx="50" cy="30" r="20" fill="#313CA0"/></svg>') };

test("SVG to PNG page renders at 3x", async ({ page }) => {
  await page.goto("/svg-to-png.html");
  await page.click('#svgScaleSeg [data-scale="3"]');
  await page.setInputFiles("#svgConvFile", svgLogo);
  const out = await download(page, () => page.locator("#svgConvOut button").click());
  expect(imageSize(out.bytes)).toMatchObject({ w: 300, h: 180, type: "png" });
});

test("WebP to JPG and JPG to PNG pages start on the right format", async ({ page }) => {
  await page.goto("/webp-to-jpg.html");
  await page.setInputFiles("#vFile", await imageFile(page, { name: "a.webp", type: "image/webp", w: 320, h: 240 }));
  let out = await download(page, () => page.locator("#vOut button").click());
  expect(out.name).toBe("a.jpg");
  expect(imageSize(out.bytes)).toMatchObject({ w: 320, h: 240, type: "jpeg" });
  await page.goto("/jpg-to-png.html");
  await page.setInputFiles("#vFile", await imageFile(page, { name: "a.jpg", w: 320, h: 240 }));
  out = await download(page, () => page.locator("#vOut button").click());
  expect(out.name).toBe("a.png");
  expect(imageSize(out.bytes)).toMatchObject({ w: 320, h: 240, type: "png" });
});

test("HTML to image page renders the sample", async ({ page }) => {
  await page.goto("/html-to-image.html");
  await expect(page.locator("#htmlSrc")).not.toHaveValue(/FormFit/);
  await page.click("#htmlRender");
  const out = await download(page, () => page.locator("#htmlOut button").click());
  expect(imageSize(out.bytes).type).toBe("png");
});

test("social resizer page gives only the ticked size", async ({ page }) => {
  await page.goto("/social-media-image-resizer.html");
  await page.click("#smrSelectNone");
  await page.locator("#smrList label", { hasText: "Thumbnail" }).click();
  await page.setInputFiles("#smrFile", await imageFile(page, { w: 900, h: 1200 }));
  await page.click("#smrExport");
  const out = await download(page, () => page.locator("#smrOut button").click());
  expect(imageSize(out.bytes)).toMatchObject({ w: 1280, h: 720 });
});

test("meme, favicon and app icon pages", async ({ page }) => {
  await page.goto("/meme-generator.html");
  await page.setInputFiles("#memeFile", await imageFile(page, { w: 640, h: 480 }));
  await page.fill("#memeTop", "जब फ़ॉर्म की लास्ट डेट आज हो");
  let out = await download(page, () => page.locator("#memeOut button").click());
  expect(imageSize(out.bytes)).toMatchObject({ w: 640, h: 480 });
  const logo = await imageFile(page, { name: "l.png", type: "image/png", w: 512, h: 512 });
  await page.goto("/favicon-generator.html");
  await page.setInputFiles("#faviconFile", logo);
  out = await download(page, () => page.locator("#faviconOut button").first().click());
  expect([...out.bytes.subarray(0, 6)]).toEqual([0, 0, 1, 0, 3, 0]);
  await page.goto("/app-icon-generator.html");
  await page.setInputFiles("#appIconFile", logo);
  out = await download(page, () => page.locator("#appIconOut button").click());
  expect(zipEntries(out.bytes).length).toBe(27);
});

test("screenshot page exports many screenshots as one ZIP", async ({ page }) => {
  await page.goto("/screenshot-mockup-generator.html");
  const shots = [await imageFile(page, { name: "a.jpg", w: 360, h: 720 }), await imageFile(page, { name: "b.jpg", w: 360, h: 720 })];
  await page.setInputFiles("#deviceBulkFile", shots);
  await expect(page.locator("#deviceOut img")).toBeVisible({ timeout: 30_000 });
  const out = await download(page, () => page.click("#deviceBulkExport"));
  expect(zipEntries(out.bytes)).toEqual(["screenshot-1-iphone.png", "screenshot-2-iphone.png"]);
});

test("OG image page: preview survives typing, alignment works, export is 1200 x 630", async ({ page }) => {
  await page.goto("/og-image-generator.html");
  const pic = () => page.evaluate(() => { const c = document.getElementById("ogCanvas"); return c.width > 0 && c.height > 0 ? c.toDataURL() : null; });
  await page.fill("#ogTitle", "Hello");
  const left = await pic();
  expect(left).not.toBeNull();
  await page.click('#ogAlign button[value="center"]');
  expect(await pic()).not.toBe(left);
  const out = await download(page, () => page.click("#ogDownload"));
  expect(imageSize(out.bytes)).toMatchObject({ w: 1200, h: 630, type: "png" });
});

test("SureAI tells the converters apart", async ({ page }) => {
  await page.goto("/index.html");
  await page.waitForFunction(() => window.SureAI);
  expect(await page.evaluate(() => ["png to jpg", "jpg to png", "webp to jpg", "convert jpeg to png", "favicon", "meme"].map((q) => window.SureAI.answer(q).cards[0].page)))
    .toEqual(["png-to-jpg.html", "jpg-to-png.html", "webp-to-jpg.html", "jpg-to-png.html", "favicon-generator.html", "meme-generator.html"]);
});
