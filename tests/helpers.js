// Shared test helpers. Test files are generated on the fly, so the repo
// carries no binary fixtures.
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { expect } from "@playwright/test";

const require = createRequire(import.meta.url);
// The site's own pinned copy, used to inspect PDFs the tools produce.
export const PDFLib = require("../vendor/pdf-lib.min.js");

export const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/(\w:)/, "$1")), "..");
export const PAGES = fs.readdirSync(ROOT).filter((f) => f.endsWith(".html")).sort();

/** A text-based PDF with `pages` pages; each page carries `text`. */
export function makePdf(pages = 2, text = "SECRET 1234 5678") {
  const objs = ["<< /Type /Catalog /Pages 2 0 R >>", null, "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>"];
  const kids = [];
  for (let i = 0; i < pages; i++) {
    const pid = objs.length + 1, cid = objs.length + 2;
    kids.push(`${pid} 0 R`);
    const stream = `BT /F1 24 Tf 72 720 Td (${text} page ${i + 1}) Tj ET BT /F1 18 Tf 72 400 Td (Keep this line) Tj ET`;
    objs.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> /Contents ${cid} 0 R >>`);
    objs.push(`<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`);
  }
  objs[1] = `<< /Type /Pages /Kids [${kids.join(" ")}] /Count ${pages} >>`;
  let out = "%PDF-1.4\n";
  const offs = [];
  objs.forEach((o, i) => { offs.push(out.length); out += `${i + 1} 0 obj\n${o}\nendobj\n`; });
  const xref = out.length;
  out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n` + offs.map((o) => String(o).padStart(10, "0") + " 00000 n \n").join("");
  out += `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
  return Buffer.from(out, "latin1");
}

export const pdfFile = (name = "doc.pdf", pages = 2, text) => ({ name, mimeType: "application/pdf", buffer: makePdf(pages, text) });

/** Draws a test image in the browser and returns it as a Playwright file payload. */
export async function imageFile(page, { name = "photo.jpg", w = 800, h = 600, type = "image/jpeg", face = true } = {}) {
  const b64 = await page.evaluate(async ({ w, h, type, face }) => {
    const c = document.createElement("canvas");
    c.width = w; c.height = h;
    const x = c.getContext("2d");
    const g = x.createLinearGradient(0, 0, w, h);
    g.addColorStop(0, "#f3f1ec"); g.addColorStop(1, "#dfe6ee");
    x.fillStyle = g; x.fillRect(0, 0, w, h);
    if (face) {
      x.fillStyle = "#c98f6b"; x.beginPath(); x.ellipse(w / 2, h * 0.42, w * 0.16, h * 0.24, 0, 0, 7); x.fill();
      x.fillStyle = "#2a3550"; x.fillRect(w * 0.25, h * 0.7, w * 0.5, h * 0.3);
    }
    x.fillStyle = "#c00"; x.fillRect(w * 0.1, h * 0.1, w * 0.08, h * 0.08);
    const blob = await new Promise((r) => c.toBlob(r, type, 0.92));
    const bytes = new Uint8Array(await blob.arrayBuffer());
    let s = ""; for (const v of bytes) s += String.fromCharCode(v);
    return btoa(s);
  }, { w, h, type, face });
  return { name, mimeType: type, buffer: Buffer.from(b64, "base64") };
}

/** Clicks `trigger` and returns the download's bytes and filename. */
export async function download(page, trigger) {
  const [dl] = await Promise.all([page.waitForEvent("download"), trigger()]);
  const file = await dl.path();
  return { name: dl.suggestedFilename(), bytes: fs.readFileSync(file) };
}

/** Pixel size of a JPEG or PNG buffer (header parse, no decoder). */
export function imageSize(buf) {
  if (buf[0] === 0x89 && buf[1] === 0x50) return { w: buf.readUInt32BE(16), h: buf.readUInt32BE(20), type: "png" };
  if (buf[0] === 0xff && buf[1] === 0xd8) {
    let i = 2;
    while (i < buf.length) {
      if (buf[i] !== 0xff) { i++; continue; }
      const m = buf[i + 1];
      if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) return { h: buf.readUInt16BE(i + 5), w: buf.readUInt16BE(i + 7), type: "jpeg" };
      i += 2 + buf.readUInt16BE(i + 2);
    }
  }
  return null;
}

/** Entry names of a ZIP buffer (reads the central directory). */
export function zipEntries(buf) {
  const eocd = buf.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
  expect(eocd).toBeGreaterThan(-1);
  const count = buf.readUInt16LE(eocd + 10);
  let p = buf.readUInt32LE(eocd + 16);
  const names = [];
  for (let i = 0; i < count; i++) {
    expect(buf.readUInt32LE(p)).toBe(0x02014b50);
    const n = buf.readUInt16LE(p + 28), e = buf.readUInt16LE(p + 30), c = buf.readUInt16LE(p + 32);
    names.push(buf.toString("utf8", p + 46, p + 46 + n));
    p += 46 + n + e + c;
  }
  return names;
}

/** Fails the test on page errors and same-origin requests that 404/500. */
export function watchErrors(page) {
  const errors = [];
  page.on("pageerror", (e) => errors.push("pageerror: " + e.message));
  page.on("console", (m) => { if (m.type() === "error" && !/onnxruntime|graph\.cc/.test(m.text())) errors.push("console: " + m.text()); });
  page.on("response", (r) => {
    const u = new URL(r.url());
    if (u.hostname === "127.0.0.1" && r.status() >= 400) errors.push(`HTTP ${r.status()} ${u.pathname}`);
  });
  return errors;
}

/** Decline analytics so the consent dialog never covers controls. */
export async function dismissConsent(page) {
  await page.addInitScript(() => {
    try { localStorage.setItem("uploadsure_cookie_consent", "declined"); localStorage.setItem("uploadsure-install-dismissed", String(Date.now())); localStorage.setItem("uploadsure-wizard-seen", "1"); } catch (e) {}
  });
}
