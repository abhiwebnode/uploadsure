// Image to text (OCR): Tesseract runs on the device from self-hosted files.
import { test, expect } from "@playwright/test";
import path from "node:path";
import { createRequire } from "node:module";
import { PDFLib, ROOT, makePdf, download, watchErrors, dismissConsent } from "./helpers.js";

const createQpdf = createRequire(import.meta.url)("../vendor/qpdf/qpdf.js");

test.describe.configure({ timeout: 120000 });

/** A PNG with printed English text, drawn by the browser. */
async function englishPng(page) {
  const b64 = await page.evaluate(() => {
    const c = document.createElement("canvas"); c.width = 1100; c.height = 300;
    const x = c.getContext("2d"); x.fillStyle = "#fff"; x.fillRect(0, 0, c.width, c.height);
    x.fillStyle = "#111"; x.font = "bold 54px Arial, Helvetica, sans-serif";
    x.fillText("CERTIFICATE OF INCOME", 40, 110);
    x.font = "48px Arial, Helvetica, sans-serif";
    x.fillText("Roll Number 4821 7703", 40, 220);
    return c.toDataURL("image/png").split(",")[1];
  });
  return Buffer.from(b64, "base64");
}

async function open(page) {
  const errors = watchErrors(page);
  await page.goto("/image-to-text.html");
  await dismissConsent(page);
  return errors;
}

async function read(page, files, lang = "eng") {
  await page.setInputFiles("#ocrFile", files);
  await page.selectOption("#ocrLang", lang);
  await page.click("#ocrMake");
  await expect(page.locator("#ocrMake")).toHaveText("Read text", { timeout: 100000 });
}

test("ocr: reads English from a photo, all files self-hosted", async ({ page }) => {
  const outside = [];
  page.on("request", (r) => { if (new URL(r.url()).port !== "8123") outside.push(r.url()); });
  const errors = await open(page);
  await read(page, { name: "certificate.png", mimeType: "image/png", buffer: await englishPng(page) });
  await expect(page.locator("#ocrStatus")).toContainText("Done");
  const text = await page.locator("#ocrText").inputValue();
  expect(text).toContain("CERTIFICATE OF INCOME");
  expect(text).toMatch(/4821\s*7703/);
  expect(outside.filter((u) => /tesseract|traineddata|jsdelivr|unpkg/.test(u))).toEqual([]);

  const out = await download(page, () => page.click("#ocrSave"));
  expect(out.name).toBe("certificate_text.txt");
  expect(out.bytes.toString("utf8")).toContain("CERTIFICATE OF INCOME");
  expect(errors).toEqual([]);
});

test("ocr: reads Hindi (Devanagari)", async ({ page }) => {
  const errors = await open(page);
  await read(page, path.join(ROOT, "tests/fixtures/hindi-ocr.png"), "hin");
  const text = (await page.locator("#ocrText").inputValue()).replace(/\s+/g, " ");
  expect(text).toContain("भारत सरकार");
  expect(text).toContain("आधार");
  expect(errors).toEqual([]);
});

test("ocr: scanned PDF is read with OCR, typed PDF is copied exactly", async ({ page }) => {
  const errors = await open(page);
  const scan = await PDFLib.PDFDocument.create();
  const png = await scan.embedPng(await englishPng(page));
  const pg = scan.addPage([595, 842]);
  pg.drawImage(png, { x: 30, y: 600, width: 535, height: 146 });
  await read(page, [
    { name: "scan.pdf", mimeType: "application/pdf", buffer: Buffer.from(await scan.save()) },
    { name: "typed.pdf", mimeType: "application/pdf", buffer: makePdf(1, "MY STATEMENT") },
  ]);
  await expect(page.locator("#ocrStatus")).toContainText("1 read with OCR, 1 copied from the PDF's own text");
  const text = await page.locator("#ocrText").inputValue();
  expect(text).toContain("--- scan.pdf — page 1 ---");
  expect(text).toContain("CERTIFICATE OF INCOME");
  expect(text).toContain("MY STATEMENT page 1");
  expect(text).toContain("Keep this line");
  expect(errors).toEqual([]);
});

test("ocr: a password-protected PDF gets a clear message", async ({ page }) => {
  const q = await createQpdf({ locateFile: () => path.join(ROOT, "vendor/qpdf/qpdf.wasm"), noInitialRun: true, print: () => {}, printErr: () => {} });
  q.FS.writeFile("/in.pdf", makePdf(1));
  try { q.callMain(["--encrypt", "--user-password=pw", "--owner-password=o", "--bits=256", "--", "/in.pdf", "/out.pdf"]); } catch (e) { /* exit() */ }
  await open(page);
  await read(page, { name: "locked.pdf", mimeType: "application/pdf", buffer: Buffer.from(q.FS.readFile("/out.pdf")) });
  await expect(page.locator("#ocrStatus")).toContainText("has a password. Remove it first");
  await expect(page.locator("#ocrResult")).toBeHidden();
});

test("ocr: works offline after the first use", async ({ page, context }) => {
  await open(page);
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
    for (let i = 0; i < 100 && !navigator.serviceWorker.controller; i++) await new Promise((r) => setTimeout(r, 100));
    for (let i = 0; i < 100; i++) {
      const pre = (await caches.keys()).find((n) => n.startsWith("uploadsure-precache-"));
      if (pre && (await (await caches.open(pre)).match("/js/ocr-worker.js"))) return;
      await new Promise((r) => setTimeout(r, 150));
    }
    throw new Error("precache never filled");
  });
  const hindi = path.join(ROOT, "tests/fixtures/hindi-ocr.png");
  await read(page, hindi, "hin"); // online: engine + Hindi data saved on the device

  await context.setOffline(true);
  await page.reload();
  await read(page, hindi, "hin");
  await expect(page.locator("#ocrStatus")).toContainText("Done");
  expect(await page.locator("#ocrText").inputValue()).toContain("भारत सरकार");
});
