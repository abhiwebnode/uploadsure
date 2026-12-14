/*
  pdf-unlock-worker.js
  --------------------
  Runs QPDF (vendor/qpdf, WebAssembly) in a worker to remove the password
  from a PDF the user can open. QPDF really decrypts the file: text stays
  selectable, images and quality are untouched, nothing is re-rendered.

  Kept in a worker because the Emscripten glue defines a global `Module`
  (OpenCV does too) and so a big PDF doesn't freeze the page.

  Message in:  { id, bytes: ArrayBuffer, password: string }
  Message out: { id, ok: true, bytes, state }     state: "user" | "owner"
               { id, ok: false, reason, detail }  reason: "not-encrypted" | "needs-password" |
                                                          "wrong-password" | "error"

  How it decides (this QPDF build's --is-encrypted / --requires-password
  exit codes are not usable, so only real decrypt runs are trusted):
    1. no /Encrypt entry in the file          -> not encrypted
    2. `qpdf --decrypt` with no password works -> it only had print/copy
                                                  restrictions ("owner")
    3. with the user's password works          -> "user"
    4. otherwise: "invalid password" -> wrong / needs password, else error.

  Each run gets a fresh QPDF instance (QPDF calls exit(), which ends an
  Emscripten runtime). The .wasm comes from the service worker / HTTP
  cache after the first run. The glue binds console.log/error when an
  instance is created, so they are swapped for a collector meanwhile:
  QPDF's messages are read here instead of filling the console.
*/
importScripts("/vendor/qpdf/qpdf.js");
const createQpdf = self.Module;
const WASM_URL = "/vendor/qpdf/qpdf.wasm";

async function run(args, input) {
  let log = "";
  const keep = { log: console.log, error: console.error };
  console.log = console.error = (...a) => { log += a.join(" ") + "\n"; };
  let q;
  try {
    q = await createQpdf({ noInitialRun: true, locateFile: () => WASM_URL });
  } finally {
    console.log = keep.log;
    console.error = keep.error;
  }
  q.FS.writeFile("/in.pdf", input);
  let code;
  try {
    code = q.callMain(args);
  } catch (e) {
    code = e && typeof e.status === "number" ? e.status : 2;
    if (!(e && typeof e.status === "number")) log += String((e && e.message) || e);
  }
  let out = null;
  try { out = q.FS.readFile("/out.pdf"); } catch (e) { /* no output */ }
  const ok = (code === 0 || code === 3) && out && out.length > 0;
  return { ok, code, log: log.trim(), out };
}

function hasEncryptEntry(bytes) {
  // Latin-1 keeps one char per byte; /Encrypt lives in the trailer or the
  // cross-reference stream dictionary, both near the end, but scan it all.
  const text = new TextDecoder("latin1").decode(bytes);
  return /\/Encrypt[\s<\/]|\/Encrypt\d/.test(text);
}

self.onmessage = async ({ data }) => {
  const { id, bytes, password } = data;
  const reply = (msg, transfer) => self.postMessage({ id, ...msg }, transfer || []);
  try {
    const input = new Uint8Array(bytes);
    if (!hasEncryptEntry(input)) { reply({ ok: false, reason: "not-encrypted" }); return; }

    const open = await run(["--decrypt", "/in.pdf", "/out.pdf"], input);
    if (open.ok) { reply({ ok: true, bytes: open.out.buffer, state: "owner" }, [open.out.buffer]); return; }
    if (!/password/i.test(open.log)) {
      reply({ ok: false, reason: "error", detail: lastLine(open.log) });
      return;
    }
    if (!password) { reply({ ok: false, reason: "needs-password" }); return; }

    const res = await run(["--password=" + password, "--decrypt", "/in.pdf", "/out.pdf"], input);
    if (res.ok) reply({ ok: true, bytes: res.out.buffer, state: "user" }, [res.out.buffer]);
    else if (/invalid password/i.test(res.log)) reply({ ok: false, reason: "wrong-password" });
    else reply({ ok: false, reason: "error", detail: lastLine(res.log) });
  } catch (e) {
    reply({ ok: false, reason: "error", detail: String((e && e.message) || e) });
  }
};

function lastLine(log) {
  return (log.split("\n").filter(Boolean).pop() || "").replace(/^this\.program:\s*/, "").slice(0, 200);
}
