// Each PDF tool, driven through its own UI, produces a valid PDF.
import { test, expect } from "@playwright/test";
import { PDFLib, pdfFile, imageFile, download, zipEntries, watchErrors, dismissConsent } from "./helpers.js";

let errors;
test.beforeEach(async ({ page }) => {
  await dismissConsent(page);
  errors = watchErrors(page);
  await page.goto("/pdf-tools.html");
});
test.afterEach(() => expect(errors).toEqual([]));

const pageCount = async (bytes) => (await PDFLib.PDFDocument.load(bytes, { ignoreEncryption: true })).getPageCount();

/** A detailed "scan" that lossless compression can't shrink. */
async function noisyJpeg(page, w, h, seed) {
  const b64 = await page.evaluate(({ w, h, seed }) => {
    const c = document.createElement("canvas");
    c.width = w; c.height = h;
    const x = c.getContext("2d");
    x.fillStyle = "#fff"; x.fillRect(0, 0, w, h);
    let n = 7 + seed;
    const rnd = () => (n = (n * 16807) % 2147483647) / 2147483647;
    for (let i = 0; i < 9000; i++) {
      x.fillStyle = `hsl(${rnd() * 360} 40% ${30 + rnd() * 60}%)`;
      x.fillRect(rnd() * w, rnd() * h, 4 + rnd() * 30, 2 + rnd() * 8);
    }
    return c.toDataURL("image/jpeg", 0.92).split(",")[1];
  }, { w, h, seed });
  return Buffer.from(b64, "base64");
}

test("merge", async ({ page }) => {
  await page.setInputFiles("#mFile", [pdfFile("a.pdf", 2), pdfFile("b.pdf", 3)]);
  await page.click("#mMake");
  const out = await download(page, () => page.locator("#mOut button").click());
  expect(await pageCount(out.bytes)).toBe(5);
});

test("split extracts a range", async ({ page }) => {
  await page.setInputFiles("#sFile", pdfFile("a.pdf", 4));
  await expect(page.locator("#sEditor")).toBeVisible();
  await page.fill("#sRange", "2-3");
  await page.click("#sMake");
  const out = await download(page, () => page.locator("#sOut button").click());
  expect(await pageCount(out.bytes)).toBe(2);
});

test("compress (low) keeps every page", async ({ page }) => {
  await page.setInputFiles("#pcFile", pdfFile("a.pdf", 3));
  const out = await download(page, () => page.locator("#pcOut button").click());
  expect(await pageCount(out.bytes)).toBe(3);
});

test("compress never returns a bigger file", async ({ page }) => {
  await page.click('#pcSeg [data-lvl="medium"]');
  const input = pdfFile("tiny.pdf", 2);
  await page.setInputFiles("#pcFile", input);
  await expect(page.locator("#pcOut")).toContainText("already compact", { timeout: 30_000 });
  const out = await download(page, () => page.locator("#pcOut button").click());
  expect(out.bytes.length).toBe(input.buffer.length);
});

// The target search rebuilds the PDF several times from the same bytes.
test("compress to a custom size works on a PDF that needs several tries", async ({ page }) => {
  const doc = await PDFLib.PDFDocument.create();
  for (let i = 0; i < 2; i++) {
    const photo = await noisyJpeg(page, 1400, 1900, i);
    doc.addPage([595, 842]).drawImage(await doc.embedJpg(photo), { x: 0, y: 0, width: 595, height: 842 });
  }
  const buffer = Buffer.from(await doc.save());
  expect(buffer.length).toBeGreaterThan(600 * 1024);
  await page.click('#pcSeg [data-lvl="target"]');
  await page.fill("#pcTargetKB", "300");
  await page.setInputFiles("#pcFile", { name: "scan.pdf", mimeType: "application/pdf", buffer });
  await expect(page.locator("#pcOut")).toContainText("Hit your target", { timeout: 45_000 });
  const out = await download(page, () => page.locator("#pcOut button").click());
  expect(out.bytes.length).toBeLessThanOrEqual(300 * 1024);
  expect(await pageCount(out.bytes)).toBe(2);
});

test("rotate", async ({ page }) => {
  await page.setInputFiles("#rpFile", pdfFile("a.pdf", 2));
  await page.click("#rpApply");
  const out = await download(page, () => page.locator("#rpOut button").click());
  const doc = await PDFLib.PDFDocument.load(out.bytes);
  expect(doc.getPages().map((p) => p.getRotation().angle)).toEqual([90, 90]);
});

test("organize rebuilds the document", async ({ page }) => {
  await page.setInputFiles("#orgFile", pdfFile("a.pdf", 3));
  await expect(page.locator("#orgEditor")).toBeVisible();
  await page.click("#orgMake");
  const out = await download(page, () => page.locator("#orgOut button").click());
  expect(await pageCount(out.bytes)).toBe(3);
});

test("PDF to JPG gives a ZIP of pages", async ({ page }) => {
  await page.setInputFiles("#p2jFile", pdfFile("report.pdf", 3));
  const out = await download(page, () => page.locator("#p2jOut button").click());
  expect(out.name).toBe("report-pages.zip");
  expect(zipEntries(out.bytes)).toEqual(["page-01.jpg", "page-02.jpg", "page-03.jpg"]);
});

for (const [name, input, apply, outSel] of [
  ["page numbers", "#pnFile", "#pnApply", "#pnOut"],
  ["watermark", "#wpFile", "#wpApply", "#wpOut"],
  ["crop margins", "#cpFile", "#cpApply", "#cpOut"],
]) {
  test(name, async ({ page }) => {
    await page.setInputFiles(input, pdfFile("a.pdf", 2));
    await page.click(apply);
    const out = await download(page, () => page.locator(`${outSel} button`).click());
    expect(await pageCount(out.bytes)).toBe(2);
  });
}

test("sign places an image", async ({ page }) => {
  await page.setInputFiles("#spPdfFile", pdfFile("a.pdf", 2));
  await page.setInputFiles("#spSigFile", await imageFile(page, { name: "sig.png", type: "image/png", w: 300, h: 100, face: false }));
  await page.click("#spApply");
  await expect(page.locator("#spOut")).toContainText("Signature placed");
});

test("redact removes the text for real", async ({ page }) => {
  await page.setInputFiles("#rdFile", pdfFile("aadhaar.pdf", 2));
  await expect(page.locator("#rdPageLabel")).toHaveText("Page 1 of 2");
  const canvas = page.locator("#rdCanvas");
  const drag = async () => {
    // Measure each time: changing page can scroll the canvas.
    await canvas.scrollIntoViewIfNeeded();
    const box = await canvas.boundingBox();
    const k = box.width / 1224; // canvas is 612pt x 2
    await page.mouse.move(box.x + 130 * k, box.y + 95 * k);
    await page.mouse.down();
    await page.mouse.move(box.x + 760 * k, box.y + 160 * k, { steps: 5 });
    await page.mouse.up();
  };
  await drag();
  await page.click("#rdNext");
  await expect(page.locator("#rdPageLabel")).toHaveText("Page 2 of 2");
  await drag();
  await expect(page.locator("#rdCount")).toHaveText("2 area(s) hidden");
  await page.click("#rdApply");
  const out = await download(page, () => page.locator("#rdOut button").click());
  expect(out.name).toBe("aadhaar-redacted.pdf");
  expect(out.bytes.toString("latin1")).not.toContain("SECRET");
  const doc = await PDFLib.PDFDocument.load(out.bytes);
  expect(doc.getPageCount()).toBe(2);
  const { width, height } = doc.getPage(0).getSize();
  expect([Math.round(width), Math.round(height)]).toEqual([612, 792]);
});
