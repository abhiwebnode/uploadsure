/*
  pdf-unlock.js
  -------------
  "Remove PDF password": the user picks a PDF they can open and types its
  password; js/pdf-unlock-worker.js (QPDF in WebAssembly) writes a copy
  with the password and the print/copy restrictions removed. The file and
  the password never leave the device; the password is not stored.

  Depends on: utils.js (bindDropZone, triggerDownload, formatKilobytes, showToast).
*/

let unlockWorker = null;
let unlockSeq = 0;
const unlockPending = new Map();

function pdfUnlockWorker() {
  if (!unlockWorker) {
    unlockWorker = new Worker("/js/pdf-unlock-worker.js");
    unlockWorker.onmessage = ({ data }) => {
      const p = unlockPending.get(data.id);
      if (p) { unlockPending.delete(data.id); p(data); }
    };
    unlockWorker.onerror = (e) => {
      for (const [, p] of unlockPending) p({ ok: false, reason: "error", detail: e.message || "worker failed" });
      unlockPending.clear();
      unlockWorker = null;
    };
  }
  return unlockWorker;
}

/** Resolves { ok, bytes?, state?, reason?, detail? } — see pdf-unlock-worker.js. */
function unlockPdf(bytes, password) {
  return new Promise((resolve) => {
    const id = ++unlockSeq;
    unlockPending.set(id, resolve);
    pdfUnlockWorker().postMessage({ id, bytes, password }, [bytes]);
  });
}

function initPdfUnlockTool() {
  const $ = (id) => document.getElementById(id);
  const drop = $("ulDrop"), input = $("ulFile"), pw = $("ulPass"), go = $("ulMake"), out = $("ulOut");
  if (!drop || !input) return;
  let file = null;

  const say = (cls, html) => { out.className = "tool-out show " + cls; out.innerHTML = html; };

  bindDropZone(drop, input, (f) => {
    file = f;
    drop.firstChild.textContent = f.name.length > 40 ? f.name.slice(0, 37) + "…" : f.name;
    out.className = "tool-out";
    go.disabled = false;
    pw.focus();
  });

  $("ulShow").addEventListener("change", (e) => { pw.type = e.target.checked ? "text" : "password"; });
  pw.addEventListener("keydown", (e) => { if (e.key === "Enter" && !go.disabled) go.click(); });

  go.addEventListener("click", async () => {
    if (!file) { showToast("Choose a PDF first"); return; }
    go.disabled = true;
    go.textContent = "Unlocking…";
    say("", "Removing the password on your device…");
    try {
      const res = await unlockPdf(await file.arrayBuffer(), pw.value);
      if (res.ok) {
        const blob = new Blob([res.bytes], { type: "application/pdf" });
        const name = file.name.replace(/\.pdf$/i, "") + "_unlocked.pdf";
        say("ok", `<b>Password removed.</b> ${res.state === "owner"
          ? "This PDF opened without a password; its print and copy restrictions are removed."
          : "The new copy opens without a password."} ${formatKilobytes(blob.size)} KB, text and quality unchanged.
          <div class="act-row" style="margin-top:10px"><button class="btn primary">Download ${name.length > 34 ? "PDF" : name}</button></div>`);
        out.querySelector("button").onclick = () => {
          triggerDownload(blob, name);
          showToast("Downloaded — keep it safe, it has no password now");
          if (typeof gtag === "function") gtag("event", "pdf_unlock_download", { kind: res.state });
        };
      } else if (res.reason === "not-encrypted") {
        say("", "This PDF has no password or restrictions — there is nothing to remove. You can use it as it is.");
      } else if (res.reason === "needs-password") {
        say("err", "This PDF needs its password. Type it above and press Remove password.");
        pw.focus();
      } else if (res.reason === "wrong-password") {
        say("err", "That password is not right. Check capital letters and see the common passwords below.");
        pw.select();
      } else {
        say("err", "Could not read that PDF" + (res.detail ? ` (${res.detail.replace(/[<>&]/g, "")})` : "") + ". It may be damaged.");
      }
    } catch (e) {
      say("err", "Something went wrong: " + String(e.message || e).replace(/[<>&]/g, ""));
    } finally {
      go.disabled = false;
      go.textContent = "Remove password";
    }
  });
}
