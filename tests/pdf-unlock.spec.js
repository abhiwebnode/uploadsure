// Remove PDF password: real decryption with QPDF (WebAssembly) in a worker.
// Encrypted test files are made on the fly with the same vendored QPDF,
// from a plain PDF whose text we can look for afterwards.
import { test, expect } from "@playwright/test";
import path from "node:path";
import zlib from "node:zlib";
import { createRequire } from "node:module";
import { PDFLib, ROOT, makePdf, download, watchErrors, dismissConsent } from "./helpers.js";

const require = createRequire(import.meta.url);
const createQpdf = require("../vendor/qpdf/qpdf.js");

/** Encrypt `plain` with QPDF (AES-256 for 256 bits, RC4 for 128). */
async function protect(plain, user, owner, bits, extra = []) {
  const q = await createQpdf({ locateFile: () => path.join(ROOT, "vendor/qpdf/qpdf.wasm"), noInitialRun: true, print: () => {}, printErr: () => {} });
  q.FS.writeFile("/in.pdf", plain);
  // RC4 (40/128-bit) is what many older bank PDFs use; QPDF only writes it with --allow-weak-crypto.
  const weak = bits < 256 ? ["--allow-weak-crypto"] : [];
  try { q.callMain([...weak, "--encrypt", `--user-password=${user}`, `--owner-password=${owner}`, `--bits=${bits}`, ...extra, "--", "/in.pdf", "/out.pdf"]); } catch (e) { /* exit() */ }
  return Buffer.from(q.FS.readFile("/out.pdf"));
}

/** Text operators of page 1, inflated if QPDF compressed the stream. */
async function firstPageContent(bytes) {
  const doc = await PDFLib.PDFDocument.load(bytes);
  const ref = doc.getPage(0).node.get(PDFLib.PDFName.of("Contents"));
  const stream = doc.context.lookup(ref);
  const raw = Buffer.from(stream.getContents());
  const filter = stream.dict.get(PDFLib.PDFName.of("Filter"));
  return (filter && String(filter).includes("FlateDecode") ? zlib.inflateSync(raw) : raw).toString("latin1");
}

const asFile = (name, buffer) => ({ name, mimeType: "application/pdf", buffer });
const isEncrypted = async (bytes) => {
  try { await PDFLib.PDFDocument.load(bytes); return false; } catch (e) { return /encrypt/i.test(e.message); }
};

let errors;
test.beforeEach(async ({ page }) => {
  await dismissConsent(page);
  errors = watchErrors(page);
  await page.goto("/pdf-tools.html");
});
test.afterEach(() => expect(errors).toEqual([]));

async function unlock(page, file, password) {
  await page.setInputFiles("#ulFile", file);
  await page.fill("#ulPass", password);
  await page.click("#ulMake");
  await expect(page.locator("#ulMake")).toHaveText("Remove password", { timeout: 20000 });
}

for (const bits of [256, 128]) {
  test(`unlock: ${bits === 256 ? "AES" : "RC4"} ${bits}-bit with the right password keeps the text`, async ({ page }) => {
    const plain = makePdf(3, "MY STATEMENT");
    const locked = await protect(plain, "Rahu1995", "ownerpw", bits);
    expect(await isEncrypted(locked)).toBe(true);
    expect(locked.includes("Keep this line")).toBe(false); // really encrypted

    await unlock(page, asFile("statement.pdf", locked), "Rahu1995");
    await expect(page.locator("#ulOut")).toContainText("Password removed");
    const out = await download(page, () => page.locator("#ulOut button").click());
    expect(out.name).toBe("statement_unlocked.pdf");
    expect(await isEncrypted(out.bytes)).toBe(false);
    const doc = await PDFLib.PDFDocument.load(out.bytes);
    expect(doc.getPageCount()).toBe(3);
    const content = await firstPageContent(out.bytes);
    expect(content).toContain("(MY STATEMENT page 1) Tj"); // real text, not a picture of it
    expect(content).toContain("(Keep this line) Tj");
  });
}

test("unlock: wrong or missing password is explained, nothing to download", async ({ page }) => {
  const locked = await protect(makePdf(1), "right", "owner", 256);
  await unlock(page, asFile("a.pdf", locked), "wrong");
  await expect(page.locator("#ulOut")).toContainText("password is not right");
  await expect(page.locator("#ulOut button")).toHaveCount(0);
  await unlock(page, asFile("a.pdf", locked), "");
  await expect(page.locator("#ulOut")).toContainText("needs its password");
});

test("unlock: print/copy restrictions without an open password", async ({ page }) => {
  const restricted = await protect(makePdf(2), "", "owner", 256, ["--print=none", "--extract=n"]);
  expect(await isEncrypted(restricted)).toBe(true);
  await unlock(page, asFile("r.pdf", restricted), "");
  await expect(page.locator("#ulOut")).toContainText("print and copy restrictions are removed");
  const out = await download(page, () => page.locator("#ulOut button").click());
  expect(await isEncrypted(out.bytes)).toBe(false);
});

test("unlock: a PDF without a password is left alone", async ({ page }) => {
  await unlock(page, asFile("plain.pdf", makePdf(1)), "");
  await expect(page.locator("#ulOut")).toContainText("nothing to remove");
});
