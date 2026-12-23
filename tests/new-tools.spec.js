// HEIC to JPG, Change DPI, Signature Maker, Photo + Signature joiner,
// ID card print. Each tool is checked end to end on the file it produces.
import { test, expect } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";
import { ROOT, PDFLib, imageFile, download, imageSize, zipEntries, watchErrors, dismissConsent } from "./helpers.js";

const HEIC = path.join(ROOT, "tests/fixtures/iphone.heic");
const heicFile = () => ({ name: "iphone.heic", mimeType: "image/heic", buffer: fs.readFileSync(HEIC) });

let errors;
test.beforeEach(async ({ page }) => { await dismissConsent(page); errors = watchErrors(page); });
test.afterEach(() => expect(errors).toEqual([]));

/** DPI written in a JPEG: [JFIF density, EXIF XResolution or null]. */
function jpegDpi(buf) {
  const jfif = buf[2] === 0xff && buf[3] === 0xe0 && buf.toString("latin1", 6, 10) === "JFIF" && buf[13] === 1 ? buf.readUInt16BE(14) : null;
  let exif = null;
  let i = 2;
  while (i < buf.length && buf[i] === 0xff) {
    const m = buf[i + 1], len = buf.readUInt16BE(i + 2);
    if (m === 0xda) break;
    if (m === 0xe1 && buf.toString("latin1", i + 4, i + 8) === "Exif") {
      const t = i + 10, le = buf[t] === 0x49;
      const u16 = (o) => (le ? buf.readUInt16LE(o) : buf.readUInt16BE(o));
      const u32 = (o) => (le ? buf.readUInt32LE(o) : buf.readUInt32BE(o));
      const ifd = t + u32(t + 4);
      for (let k = 0, n = u16(ifd); k < n; k++) {
        const e = ifd + 2 + k * 12;
        if (u16(e) === 0x011a) { const at = t + u32(e + 8); exif = u32(at) / u32(at + 4); }
      }
    }
    i += 2 + len;
  }
  return [jfif, exif];
}

/** The JPEG's entropy-coded image data (from SOS to EOI): must not change when only DPI changes. */
const scanData = (buf) => { const sos = buf.indexOf(Buffer.from([0xff, 0xda])); return buf.subarray(sos); };

test("HEIC to JPG: iPhone photo becomes a JPG of the same size; ZIP for several", async ({ page }) => {
  await page.goto("/heic-to-jpg.html");
  await page.setInputFiles("#hcFile", HEIC);
  const row = page.locator("#hcList .hc-row").first();
  await expect(row).toContainText("iphone.jpg", { timeout: 30_000 });
  const out = await download(page, () => row.locator(".dl").click());
  expect(out.name).toBe("iphone.jpg");
  expect(imageSize(out.bytes)).toMatchObject({ w: 600, h: 800, type: "jpeg" });

  await page.setInputFiles("#hcFile", [heicFile(), await imageFile(page, { name: "other.png", type: "image/png" })]);
  await expect(page.locator("#hcList .hc-row")).toHaveCount(3, { timeout: 30_000 });
  const zip = await download(page, () => page.click("#hcAll"));
  expect(zipEntries(zip.bytes).sort()).toEqual(["iphone.jpg", "iphone_2.jpg", "other.jpg"]);
});

test("every tool accepts HEIC: the image resizer opens an iPhone photo", async ({ page }) => {
  await page.goto("/image-tools.html");
  await page.setInputFiles("#cFile", HEIC);
  await expect(page.locator("#cOut")).toContainText("Download", { timeout: 30_000 });
});

test("Change DPI: JFIF and EXIF both say 300, image data byte-for-byte the same", async ({ page }) => {
  await page.goto("/change-photo-dpi.html");
  // A phone-style JPEG: EXIF with XResolution 72 and no JFIF header.
  const src = await page.evaluate(async () => {
    const c = document.createElement("canvas"); c.width = 400; c.height = 500;
    const x = c.getContext("2d"); x.fillStyle = "#c98f6b"; x.fillRect(0, 0, 400, 500);
    const jpg = new Uint8Array(await (await new Promise((r) => c.toBlob(r, "image/jpeg", 0.9))).arrayBuffer());
    // Minimal EXIF (big endian): IFD0 with XResolution, YResolution = 72/1, ResolutionUnit = 2.
    const tiff = [0x4d, 0x4d, 0, 42, 0, 0, 0, 8, 0, 3,
      0x01, 0x1a, 0, 5, 0, 0, 0, 1, 0, 0, 0, 50,
      0x01, 0x1b, 0, 5, 0, 0, 0, 1, 0, 0, 0, 58,
      0x01, 0x28, 0, 3, 0, 0, 0, 1, 0, 2, 0, 0,
      0, 0, 0, 0, 0, 0, 0, 72, 0, 0, 0, 1, 0, 0, 0, 72, 0, 0, 0, 1];
    const body = [0x45, 0x78, 0x69, 0x66, 0, 0, ...tiff];
    const app1 = [0xff, 0xe1, (body.length + 2) >> 8, (body.length + 2) & 255, ...body];
    // Drop the browser's JFIF APP0 so EXIF comes first, like a phone photo.
    const rest = jpg[2] === 0xff && jpg[3] === 0xe0 ? jpg.slice(4 + ((jpg[4] << 8) | jpg[5])) : jpg.slice(2);
    const out = new Uint8Array([0xff, 0xd8, ...app1, ...rest]);
    let s = ""; for (const v of out) s += String.fromCharCode(v);
    return btoa(s);
  });
  const original = Buffer.from(src, "base64");
  expect(jpegDpi(original)).toEqual([null, 72]);
  await page.setInputFiles("#dpiFile", { name: "phone.jpg", mimeType: "image/jpeg", buffer: original });
  const row = page.locator("#dpiList .hc-row").first();
  await expect(row).toContainText("72 DPI");
  await expect(row).toContainText("300 DPI");
  await expect(row).toContainText("3.39 × 4.23 cm");
  const out = await download(page, () => row.locator(".dl").click());
  expect(out.name).toBe("phone_300dpi.jpg");
  expect(jpegDpi(out.bytes)).toEqual([300, 300]);
  expect(Buffer.compare(scanData(out.bytes), scanData(original))).toBe(0);
  expect(imageSize(out.bytes)).toMatchObject({ w: 400, h: 500 });

  await page.selectOption("#dpiValue", "200");
  await expect(row.locator(".hc-size")).toContainText("200 DPI");
  const out2 = await download(page, () => page.locator("#dpiList .hc-row .dl").first().click());
  expect(jpegDpi(out2.bytes)).toEqual([200, 200]);
});

test("Change DPI: PNG gets a pHYs chunk, pixel data unchanged", async ({ page }) => {
  await page.goto("/change-photo-dpi.html");
  const png = await imageFile(page, { name: "scan.png", type: "image/png", w: 300, h: 200 });
  await page.setInputFiles("#dpiFile", png);
  const out = await download(page, () => page.locator("#dpiList .hc-row .dl").first().click());
  expect(out.name).toBe("scan_300dpi.png");
  const i = out.bytes.indexOf(Buffer.from("pHYs"));
  expect(i).toBeGreaterThan(0);
  expect(Math.round(out.bytes.readUInt32BE(i + 4) * 0.0254)).toBe(300);
  const idat = (b) => b.subarray(b.indexOf(Buffer.from("IDAT")));
  expect(Buffer.compare(idat(out.bytes), idat(png.buffer))).toBe(0);
});

/** Draws a squiggle on the signature pad with the mouse. */
async function sign(page) {
  await page.locator("#smPad").scrollIntoViewIfNeeded();
  const box = await page.locator("#smPad").boundingBox();
  await page.mouse.move(box.x + 40, box.y + 140);
  await page.mouse.down();
  for (let i = 0; i <= 40; i++) {
    await page.mouse.move(box.x + 40 + i * 8, box.y + 120 + Math.sin(i / 3) * 40, { steps: 2 });
  }
  await page.mouse.up();
}

test("Signature maker: drawn signature at SSC size inside 10–20 KB; undo works", async ({ page }) => {
  await page.goto("/signature-maker.html");
  await expect(page.locator("#smMake")).toBeDisabled();
  await sign(page);
  await expect(page.locator("#smMake")).toBeEnabled();
  await page.click("#smUndo");
  await expect(page.locator("#smMake")).toBeDisabled();
  await sign(page);
  await page.selectOption("#smPreset", "ssc");
  await expect(page.locator("#smSpec")).toHaveText("472×157px · 10–20 KB · JPG");
  await page.click("#smMake");
  await expect(page.locator("#smOut .checklist")).toContainText("within");
  const out = await download(page, () => page.locator("#smOut .dl").click());
  expect(out.name).toBe("signature_472x157.jpg");
  expect(imageSize(out.bytes)).toMatchObject({ w: 472, h: 157, type: "jpeg" });
  expect(out.bytes.length).toBeGreaterThanOrEqual(10 * 1024);
  expect(out.bytes.length).toBeLessThanOrEqual(20 * 1000);
  // Trimmed and centred: ink present, edges white.
  const stats = await page.evaluate(async () => {
    const img = document.querySelector("#smOut img");
    await img.decode();
    const c = document.createElement("canvas"); c.width = img.naturalWidth; c.height = img.naturalHeight;
    const x = c.getContext("2d"); x.drawImage(img, 0, 0);
    const d = x.getImageData(0, 0, c.width, c.height).data;
    let dark = 0, edgeDark = 0;
    for (let y = 0; y < c.height; y++) for (let X = 0; X < c.width; X++) {
      const i = (y * c.width + X) * 4, v = d[i] + d[i + 1] + d[i + 2];
      if (v < 300) { dark++; if (X < 4 || X > c.width - 5 || y < 4 || y > c.height - 5) edgeDark++; }
    }
    return { dark, edgeDark };
  });
  expect(stats.dark).toBeGreaterThan(200);
  expect(stats.edgeDark).toBe(0);
  const png = await download(page, () => page.click("#smPng"));
  expect(imageSize(png.bytes).type).toBe("png");
});

test("Signature maker: typed Hindi signature, IBPS size, custom size guard", async ({ page }) => {
  await page.goto("/signature-maker.html");
  await page.click('#smTabs button[data-mode="type"]');
  await page.fill("#smText", "राहुल कुमार");
  await page.locator(".sm-font", { hasText: "राहुल" }).last().click(); // Kalam
  await page.selectOption("#smPreset", "ibps");
  await page.click("#smMake");
  const out = await download(page, () => page.locator("#smOut .dl").click());
  expect(imageSize(out.bytes)).toMatchObject({ w: 140, h: 60 });
  expect(out.bytes.length).toBeGreaterThanOrEqual(10 * 1024);
  expect(out.bytes.length).toBeLessThanOrEqual(20 * 1000);
  await page.selectOption("#smPreset", "custom");
  await page.fill("#smW", "500"); await page.fill("#smH", "200");
  await page.fill("#smMinKB", "30"); await page.fill("#smMaxKB", "20");
  await page.click("#smMake");
  await expect(page.locator("#toast")).toContainText("Min KB must be lower");
});

test("Photo + signature joiner: one JPG of the set size, signature below the photo", async ({ page }) => {
  await page.goto("/photo-signature-joiner.html");
  await page.locator("#pjClean").uncheck(); // the test signature has no paper to clean
  await page.setInputFiles("#pjPhotoFile", await imageFile(page, { w: 900, h: 1200 }));
  await expect(page.locator("#pjHint")).toHaveText("Add your signature.");
  // A dark scribble on white as the "signature"
  const sig = await page.evaluate(async () => {
    const c = document.createElement("canvas"); c.width = 600; c.height = 250;
    const x = c.getContext("2d"); x.fillStyle = "#fff"; x.fillRect(0, 0, 600, 250);
    x.strokeStyle = "#111"; x.lineWidth = 6; x.beginPath(); x.moveTo(60, 150);
    for (let i = 0; i < 40; i++) x.lineTo(60 + i * 12, 125 + Math.sin(i / 2) * 50); x.stroke();
    const b = new Uint8Array(await (await new Promise((r) => c.toBlob(r, "image/png"))).arrayBuffer());
    let s = ""; for (const v of b) s += String.fromCharCode(v); return btoa(s);
  });
  await page.setInputFiles("#pjSignFile", { name: "sign.png", mimeType: "image/png", buffer: Buffer.from(sig, "base64") });
  await page.fill("#pjW", "350"); await page.fill("#pjH", "500");
  await page.fill("#pjMinKB", "20"); await page.fill("#pjMaxKB", "60");
  await page.click("#pjMake");
  const out = await download(page, () => page.locator("#pjOut .dl").click());
  expect(out.name).toBe("photo_signature_350x500.jpg");
  expect(imageSize(out.bytes)).toMatchObject({ w: 350, h: 500, type: "jpeg" });
  expect(out.bytes.length).toBeGreaterThanOrEqual(20 * 1024);
  expect(out.bytes.length).toBeLessThanOrEqual(60 * 1000);
  // Top is the photo (skin colour in the middle), bottom holds dark ink on white.
  const look = await page.evaluate(async () => {
    const img = document.querySelector("#pjOut img"); await img.decode();
    const c = document.createElement("canvas"); c.width = img.naturalWidth; c.height = img.naturalHeight;
    const x = c.getContext("2d"); x.drawImage(img, 0, 0);
    const px = (X, Y) => Array.from(x.getImageData(X, Y, 1, 1).data.slice(0, 3));
    const bottom = x.getImageData(20, 400, 310, 85).data; let ink = 0;
    for (let i = 0; i < bottom.length; i += 4) if (bottom[i] + bottom[i + 1] + bottom[i + 2] < 200) ink++;
    return { face: px(175, 140), ink };
  });
  expect(look.face[0]).toBeGreaterThan(look.face[2] + 30); // warm skin tone, not white
  expect(look.ink).toBeGreaterThan(300);
});

/* ---------------- Aadhaar / PAN / Voter ID print ---------------- */
import { createRequire } from "node:module";
const requireCjs = createRequire(import.meta.url);

/** A4 "e-Aadhaar": red front and blue back, each 85.6 × 54 mm, where the e-Aadhaar has them. */
async function fakeAadhaar(password) {
  const doc = await PDFLib.PDFDocument.create();
  const W = 595.28, H = 841.89, mm = 72 / 25.4, cw = 85.6 * mm, ch = 54 * mm;
  const pg = doc.addPage([W, H]);
  const top = H - 0.66 * H - ch - 4;
  pg.drawRectangle({ x: 0.06 * W, y: top, width: cw, height: ch, color: PDFLib.rgb(0.85, 0.1, 0.1) });
  pg.drawRectangle({ x: 0.95 * W - cw, y: top, width: cw, height: ch, color: PDFLib.rgb(0.1, 0.2, 0.85) });
  pg.drawText("Aadhaar letter text", { x: 60, y: 760, size: 20 });
  let bytes = Buffer.from(await doc.save());
  if (password) {
    const createQpdf = requireCjs("../vendor/qpdf/qpdf.js");
    const q = await createQpdf({ locateFile: () => path.join(ROOT, "vendor/qpdf/qpdf.wasm"), noInitialRun: true, print: () => {}, printErr: () => {} });
    q.FS.writeFile("/in.pdf", bytes);
    try { q.callMain(["--encrypt", `--user-password=${password}`, `--owner-password=o${password}`, "--bits=256", "--", "/in.pdf", "/out.pdf"]); } catch (e) { /* exit() */ }
    bytes = Buffer.from(q.FS.readFile("/out.pdf"));
  }
  return { name: "eaadhaar.pdf", mimeType: "application/pdf", buffer: bytes };
}

/** name → bytes of a stored (uncompressed) ZIP, as utils.js makeZip writes. */
function storedZip(buf) {
  const out = {};
  for (let p = 0; buf.readUInt32LE(p) === 0x04034b50;) {
    const size = buf.readUInt32LE(p + 18), n = buf.readUInt16LE(p + 26), e = buf.readUInt16LE(p + 28);
    out[buf.toString("utf8", p + 30, p + 30 + n)] = buf.subarray(p + 30 + n + e, p + 30 + n + e + size);
    p += 30 + n + e + size;
  }
  return out;
}

/** Mean colour of the middle 60% of a JPEG, decoded in the page. */
const centreColour = (page, buf, r = 0.2) => page.evaluate(async ([b64, r]) => {
  const blob = await (await fetch("data:image/jpeg;base64," + b64)).blob();
  const bmp = await createImageBitmap(blob);
  const c = new OffscreenCanvas(bmp.width, bmp.height);
  const x = c.getContext("2d"); x.drawImage(bmp, 0, 0);
  const d = r < 0.2 ? x.getImageData(bmp.width * r, bmp.height * r, bmp.width * 0.05, bmp.height * 0.05).data
                    : x.getImageData(bmp.width * 0.2, bmp.height * 0.2, bmp.width * 0.6, bmp.height * 0.6).data;
  const s = [0, 0, 0]; for (let i = 0; i < d.length; i += 4) { s[0] += d[i]; s[1] += d[i + 1]; s[2] += d[i + 2]; }
  return s.map((v) => Math.round(v / (d.length / 4)));
}, [buf.toString("base64"), r]);

test("ID card print: password e-Aadhaar → PVC JPGs 1011×638 at 300 DPI, front red, back blue", async ({ page }) => {
  await page.goto("/id-card-print.html");
  await page.setInputFiles("#icPdfFile", await fakeAadhaar("RAHU1995"));
  await expect(page.locator("#icPwdRow")).toBeVisible({ timeout: 20000 });
  await page.fill("#icPwd", "WRONG1995");
  await page.click("#icPwdGo");
  await expect(page.locator("#icPdfStatus")).toContainText("didn't work");
  await page.fill("#icPwd", "RAHU1995");
  await page.press("#icPwd", "Enter");
  await expect(page.locator("#icEditor")).toBeVisible({ timeout: 20000 });
  await page.selectOption("#icOutput", "pvc-jpg");
  await page.click("#icMake");
  await expect(page.locator("#icOut .dl")).toBeVisible();
  const zip = await download(page, () => page.click("#icOut .dl"));
  const entries = storedZip(zip.bytes);
  const names = Object.keys(entries).sort();
  expect(names).toEqual(["aadhaar_back_PVC.jpg", "aadhaar_front_PVC.jpg"]);
  for (const n of names) {
    const buf = Buffer.from(entries[n]);
    expect(imageSize(buf)).toMatchObject({ w: 1011, h: 638 });
    expect(jpegDpi(buf)[0]).toBe(300);
  }
  const [fr, fg, fb] = await centreColour(page, Buffer.from(entries["aadhaar_front_PVC.jpg"]));
  const [br, bg, bb] = await centreColour(page, Buffer.from(entries["aadhaar_back_PVC.jpg"]));
  expect(fr).toBeGreaterThan(180); expect(fb).toBeLessThan(80);
  expect(bb).toBeGreaterThan(180); expect(br).toBeLessThan(80);
  // The boxes snapped onto the cards: the top-left corner is card, not page.
  const [cr, , cb] = await centreColour(page, Buffer.from(entries["aadhaar_front_PVC.jpg"]), 0.02);
  expect(cr).toBeGreaterThan(180); expect(cb).toBeLessThan(80);
});

test("ID card print: A4 fold PDF is one A4 page; PVC PDF is two 85.6 × 54 mm pages", async ({ page }) => {
  await page.goto("/id-card-print.html");
  await page.setInputFiles("#icPdfFile", await fakeAadhaar());
  await expect(page.locator("#icEditor")).toBeVisible({ timeout: 20000 });
  await page.click("#icMake");
  let f = await download(page, () => page.click("#icOut .dl"));
  expect(f.name).toBe("aadhaar_print_A4.pdf");
  let doc = await PDFLib.PDFDocument.load(f.bytes);
  expect(doc.getPageCount()).toBe(1);
  const a4 = doc.getPage(0).getSize();
  expect(Math.round(a4.width)).toBe(595); expect(Math.round(a4.height)).toBe(842);

  await page.selectOption("#icOutput", "pvc-pdf");
  await page.evaluate(() => document.getElementById("icOut").replaceChildren()); // don't click the A4 button again
  await page.click("#icMake");
  f = await download(page, () => page.click("#icOut .dl"));
  doc = await PDFLib.PDFDocument.load(f.bytes);
  expect(doc.getPageCount()).toBe(2);
  const s = doc.getPage(0).getSize();
  expect(s.width).toBeCloseTo((85.6 / 25.4) * 72, 0);
  expect(s.height).toBeCloseTo((54 / 25.4) * 72, 0);
});

test("ID card print: from a photo of the front only", async ({ page }) => {
  await page.goto("/id-card-print.html");
  await page.click('#icTabs button[data-src="photo"]');
  await expect(page.locator("#icMake")).toBeDisabled();
  await page.setInputFiles("#icFrontFile", await imageFile(page, { name: "front.jpg", w: 1200, h: 900, face: false }));
  await expect(page.locator("#icFrontEdit")).toBeVisible();
  await page.selectOption("#icOutput", "pvc-jpg");
  await page.click("#icMake");
  const f = await download(page, () => page.click("#icOut .dl"));
  expect(f.name).toBe("aadhaar_front_PVC.jpg");
  expect(imageSize(f.bytes)).toMatchObject({ w: 1011, h: 638 });
});
