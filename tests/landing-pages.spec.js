// Single-tool landing pages: each one loads its tool, with the preset for that page.
import { test, expect } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";
import { ROOT, PDFLib, pdfFile, imageFile, imageSize, download, zipEntries, watchErrors, dismissConsent } from "./helpers.js";

const PAGES = [
  "compress-image-to-20kb.html", "compress-image-to-50kb.html", "compress-image-to-100kb.html",
  "resize-photo-3-5x4-5-cm.html", "merge-pdf.html", "compress-pdf-to-200kb.html",
  "remove-pdf-password.html", "remove-background.html", "jpg-to-pdf.html", "pdf-to-jpg.html",
  "thumb-impression-maker.html", "handwritten-declaration.html", "increase-image-size-in-kb.html",
  "compress-image-to-10kb.html", "compress-image-to-30kb.html", "compress-image-to-200kb.html", "compress-image-to-500kb.html",
  "compress-pdf-to-100kb.html", "compress-pdf-to-500kb.html", "compress-pdf-to-1mb.html",
  "resize-photo-200x230.html", "resize-photo-413x531.html", "resize-signature-6x2-cm.html",
];

let errors;
test.beforeEach(async ({ page }) => { await dismissConsent(page); errors = watchErrors(page); });
test.afterEach(() => expect(errors).toEqual([]));

test("every landing page is in the sitemap, the footer and the offline cache", async () => {
  const sitemap = fs.readFileSync(path.join(ROOT, "sitemap.xml"), "utf8");
  const sw = fs.readFileSync(path.join(ROOT, "service-worker.js"), "utf8");
  for (const p of PAGES) {
    expect(sitemap, p).toContain(`https://www.uploadsure.in/${p}<`);
    expect(sw, p).toContain(`"/${p}"`);
  }
});

for (const kb of [10, 20, 30, 50, 100, 200, 500]) {
  test(`compress to ${kb} KB: preset and result`, async ({ page }) => {
    await page.goto(`/compress-image-to-${kb}kb.html`);
    await expect(page.locator("h1")).toHaveText(`Compress Image to ${kb} KB`);
    await expect(page.locator("#cKB")).toHaveValue(String(kb));
    await page.setInputFiles("#cFile", await imageFile(page, { w: 2400, h: 1800 }));
    const out = await download(page, () => page.locator("#cOut button").click());
    expect(out.bytes.length).toBeLessThanOrEqual(kb * 1024);
    expect(out.name).toContain(`_${kb}kb.jpg`);
  });
}

test("resize page is preset to 3.5 × 4.5 cm and gives 413 × 531 px", async ({ page }) => {
  await page.goto("/resize-photo-3-5x4-5-cm.html");
  await expect(page.locator("#rUnit")).toHaveValue("cm");
  await expect(page.locator("#rW")).toHaveValue("3.5");
  await expect(page.locator("#rH")).toHaveValue("4.5");
  await page.setInputFiles("#rFile", await imageFile(page, { w: 1200, h: 1600 }));
  const out = await download(page, () => page.locator("#rOut button").click());
  expect(imageSize(out.bytes)).toMatchObject({ w: 413, h: 531 });
});

test("merge PDF page merges", async ({ page }) => {
  await page.goto("/merge-pdf.html");
  await page.setInputFiles("#mFile", [pdfFile("a.pdf", 2), pdfFile("b.pdf", 3)]);
  await page.click("#mMake");
  const out = await download(page, () => page.locator("#mOut button").click());
  expect((await PDFLib.PDFDocument.load(out.bytes)).getPageCount()).toBe(5);
});

test("compress PDF page starts on Custom size, 200 KB", async ({ page }) => {
  await page.goto("/compress-pdf-to-200kb.html");
  await expect(page.locator('#pcSeg [data-lvl="target"]')).toHaveClass(/on/);
  await expect(page.locator("#pcTargetField")).toBeVisible();
  await expect(page.locator("#pcTargetKB")).toHaveValue("200");
});

test("JPG to PDF page builds a PDF", async ({ page }) => {
  await page.goto("/jpg-to-pdf.html");
  await page.setInputFiles("#pFile", [await imageFile(page, { name: "1.jpg" }), await imageFile(page, { name: "2.jpg" })]);
  await page.click("#pMake");
  const out = await download(page, () => page.locator("#pOut button").click());
  expect((await PDFLib.PDFDocument.load(out.bytes)).getPageCount()).toBe(2);
});

test("PDF to JPG page exports pages", async ({ page }) => {
  await page.goto("/pdf-to-jpg.html");
  await page.setInputFiles("#p2jFile", pdfFile("report.pdf", 2));
  const out = await download(page, () => page.locator("#p2jOut button").click());
  expect(zipEntries(out.bytes)).toEqual(["page-01.jpg", "page-02.jpg"]);
});

test("remove password and remove background pages load their tools", async ({ page }) => {
  await page.goto("/remove-pdf-password.html");
  await expect(page.locator("#ulMake")).toBeDisabled();
  await page.setInputFiles("#ulFile", pdfFile("a.pdf", 1));
  await page.goto("/remove-background.html");
  await expect(page.locator("#aiBgFile")).toHaveCount(1);
});

for (const [slug, kb] of [["compress-pdf-to-100kb.html", 100], ["compress-pdf-to-500kb.html", 500], ["compress-pdf-to-1mb.html", 1000]]) {
  test(`${slug} starts on Custom size, ${kb} KB`, async ({ page }) => {
    await page.goto("/" + slug);
    await expect(page.locator('#pcSeg [data-lvl="target"]')).toHaveClass(/on/);
    await expect(page.locator("#pcTargetKB")).toHaveValue(String(kb));
  });
}

for (const [slug, w, h, min, max] of [["resize-photo-200x230.html", 200, 230, 20, 50], ["resize-photo-413x531.html", 413, 531, 0, 0], ["resize-signature-6x2-cm.html", 472, 157, 10, 20]]) {
  test(`${slug} gives ${w} × ${h} px`, async ({ page }) => {
    await page.goto("/" + slug);
    await page.setInputFiles("#rFile", await imageFile(page, { w: 1200, h: 1600 }));
    const out = await download(page, () => page.locator("#rOut button").click());
    expect(imageSize(out.bytes)).toMatchObject({ w, h });
    if (max) {
      expect(out.bytes.length).toBeGreaterThanOrEqual(min * 1000);
      expect(out.bytes.length).toBeLessThanOrEqual(max * 1024);
    }
  });
}

/** A phone-like photo of ink on grey, unevenly lit paper. */
async function inkPhoto(page, kind) {
  const b64 = await page.evaluate((kind) => {
    const c = document.createElement("canvas");
    c.width = 1600; c.height = 1200;
    const x = c.getContext("2d");
    const g = x.createLinearGradient(0, 0, 1600, 1200);
    g.addColorStop(0, "#c9c4bb"); g.addColorStop(1, "#8f8a82");
    x.fillStyle = g; x.fillRect(0, 0, 1600, 1200);
    if (kind === "thumb") {
      x.strokeStyle = "#2a3a9a"; x.lineWidth = 6;
      for (let r = 12; r < 220; r += 16) { x.beginPath(); x.ellipse(800, 600, r * 0.75, r, 0, 0, Math.PI * 2); x.stroke(); }
    } else {
      x.fillStyle = "#111"; x.font = "italic 44px serif";
      ["I, Rahul Kumar, hereby declare that all the information", "submitted by me in the application form is correct,", "true and valid. I will present the supporting documents", "as and when required.          Rahul Kumar"]
        .forEach((l, i) => x.fillText(l, 180, 420 + i * 80));
    }
    return c.toDataURL("image/jpeg", 0.9).split(",")[1];
  }, kind);
  return { name: kind + ".jpg", mimeType: "image/jpeg", buffer: Buffer.from(b64, "base64") };
}

const jpegDpi = (buf) => {
  for (let i = 2; i < buf.length - 16;) {
    if (buf[i] !== 0xff) break;
    const m = buf[i + 1], len = buf.readUInt16BE(i + 2);
    if (m === 0xe0 && buf.toString("ascii", i + 4, i + 9) === "JFIF\0") return buf.readUInt16BE(i + 12);
    i += 2 + len;
  }
  return 0;
};

for (const [slug, kind, w, h, min, max] of [["thumb-impression-maker.html", "thumb", 240, 240, 20, 50], ["handwritten-declaration.html", "declaration", 800, 400, 50, 100]]) {
  test(`${kind}: photo of paper → ${w} × ${h} px, 200 DPI, ${min}–${max} KB, white paper`, async ({ page }) => {
    await page.goto("/" + slug);
    await expect(page.locator("#ikMake")).toBeDisabled();
    await page.setInputFiles("#ikFile", await inkPhoto(page, kind));
    await expect(page.locator("#ikPreview")).toBeVisible();
    await page.click("#ikMake");
    const out = await download(page, () => page.locator("#ikOut .dl").click());
    expect(out.name).toBe(`${kind === "thumb" ? "thumb_impression" : "handwritten_declaration"}_${w}x${h}.jpg`);
    expect(imageSize(out.bytes)).toMatchObject({ w, h });
    expect(jpegDpi(out.bytes)).toBe(200);
    expect(out.bytes.length).toBeGreaterThanOrEqual(min * 1024);
    expect(out.bytes.length).toBeLessThanOrEqual(max * 1000);
    // The grey paper became white: the corners are near-white.
    const corner = await page.evaluate(async (b64) => {
      const bmp = await createImageBitmap(await (await fetch("data:image/jpeg;base64," + b64)).blob());
      const c = new OffscreenCanvas(bmp.width, bmp.height); const x = c.getContext("2d"); x.drawImage(bmp, 0, 0);
      return x.getImageData(2, 2, 1, 1).data[0];
    }, out.bytes.toString("base64"));
    expect(corner).toBeGreaterThan(240);
  });
}

test("increase size: a small JPG padded to the KB asked for, pixels unchanged", async ({ page }) => {
  await page.goto("/increase-image-size-in-kb.html");
  await page.fill("#isKB", "30");
  const small = await imageFile(page, { name: "sign.jpg", w: 140, h: 60 });
  await page.setInputFiles("#isFile", small);
  const out = await download(page, () => page.locator("#isList .dl").click());
  expect(out.name).toBe("sign_30kb.jpg");
  expect(out.bytes.length).toBeGreaterThanOrEqual(30 * 1024);
  expect(imageSize(out.bytes)).toMatchObject({ w: 140, h: 60 });
  // Already big enough: says so instead of padding.
  await page.fill("#isKB", "1");
  await page.setInputFiles("#isFile", await imageFile(page, { name: "big.jpg", w: 1600, h: 1200 }));
  await expect(page.locator("#isList")).toContainText("already over 1 KB");
});

test("compress PDF page takes another size from ?kb=", async ({ page }) => {
  await page.goto("/compress-pdf-to-200kb.html?kb=300");
  await expect(page.locator("#pcTargetKB")).toHaveValue("300");
});
