/*
  ocr.js
  ------
  "Image to text": reads the text in photos, scans and PDFs, in English,
  Hindi or both, with Tesseract (tesseract.js 7, WebAssembly) running in
  a worker on the device. Nothing is uploaded.

  Files (all self-hosted, nothing from a CDN):
    /vendor/tesseract/tesseract.min.js   loader (utils.js loadLib "tesseract")
    /js/ocr-worker.js                    web worker (wraps vendor/tesseract/worker.min.js)
    /vendor/tesseract/core/*.wasm.js     engine; the worker picks the
                                         relaxed-SIMD, SIMD or plain build
    /models/tesseract/{eng,hin}.traineddata.gz   language data
  The service worker keeps these in the AI cache after first use, and
  tesseract.js also stores the language data in IndexedDB, so OCR works
  offline from the second time on.

  PDFs: each page is rendered with PDF.js and read. A page that already
  carries real text (a typed PDF, not a scan) is copied exactly from its
  text layer instead — faster and without OCR mistakes.

  Depends on: utils.js (loadLib, bindDropZone, triggerDownload, showToast).
*/

const OCR_MAX_PDF_PAGES = 30;
const OCR_LANG_LABEL = { eng: "English", hin: "Hindi", "eng+hin": "English + Hindi" };

let ocrWorker = null, ocrWorkerLangs = "", ocrProgress = null;

async function getOcrWorker(langs) {
  if (ocrWorker && ocrWorkerLangs === langs) return ocrWorker;
  if (ocrWorker) { await ocrWorker.terminate(); ocrWorker = null; }
  await loadLib("tesseract");
  ocrWorker = await Tesseract.createWorker(langs.split("+"), 1, {
    workerPath: "/js/ocr-worker.js", // wraps /vendor/tesseract/worker.min.js
    corePath: "/vendor/tesseract/core",
    langPath: "/models/tesseract",
    workerBlobURL: false, // load the worker from its URL so the service worker can serve it offline
    gzip: true,
    logger: (m) => { if (ocrProgress) ocrProgress(m); },
    errorHandler: () => {},
  });
  ocrWorkerLangs = langs;
  return ocrWorker;
}

/* Scanned pages often come in sideways or very large; Tesseract works
   best around 300 DPI, i.e. ~2500 px on the long side for A4. */
function ocrPrepare(source, maxSide = 3000) {
  const w = source.width, h = source.height;
  const scale = Math.min(1, maxSide / Math.max(w, h));
  const c = document.createElement("canvas");
  c.width = Math.round(w * scale); c.height = Math.round(h * scale);
  const ctx = c.getContext("2d");
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, c.width, c.height);
  ctx.drawImage(source, 0, 0, c.width, c.height);
  return c;
}

/* Lines of a PDF.js text layer, in reading order (top to bottom). */
function ocrTextLayerToString(content) {
  const rows = [];
  for (const it of content.items) {
    if (!it.str) continue;
    const y = Math.round(it.transform[5]);
    let row = rows.find((r) => Math.abs(r.y - y) <= 2);
    if (!row) { row = { y, parts: [] }; rows.push(row); }
    row.parts.push({ x: it.transform[4], s: it.str });
  }
  rows.sort((a, b) => b.y - a.y);
  return rows.map((r) => r.parts.sort((a, b) => a.x - b.x).map((p) => p.s).join(" ").replace(/\s+/g, " ").trim())
    .filter(Boolean).join("\n");
}

function initOcrTool() {
  const $ = (id) => document.getElementById(id);
  const drop = $("ocrDrop"), input = $("ocrFile"), out = $("ocrText"), status = $("ocrStatus"), bar = $("ocrBar");
  if (!drop || !input) return;
  let files = [];
  let busy = false;

  const setStatus = (text, pct) => {
    status.textContent = text;
    if (pct == null) { bar.hidden = true; return; }
    bar.hidden = false;
    bar.querySelector("span").style.width = Math.max(2, Math.min(100, pct)) + "%";
  };

  bindDropZone(drop, input, (picked) => {
    files = Array.from(picked.length !== undefined ? picked : [picked]);
    const names = files.map((f) => f.name).join(", ");
    drop.querySelector(".t").textContent = files.length === 1 ? files[0].name : `${files.length} files`;
    drop.querySelector(".h").textContent = files.length === 1 ? "Click to choose another" : names.slice(0, 80);
    $("ocrMake").disabled = false;
    setStatus("Ready. Choose the language and press Read text.");
  });

  $("ocrCopy").addEventListener("click", async () => {
    try { await navigator.clipboard.writeText(out.value); showToast("Text copied"); }
    catch (e) { out.select(); document.execCommand("copy"); showToast("Text copied"); }
  });
  $("ocrSave").addEventListener("click", () => {
    const base = files.length === 1 ? files[0].name.replace(/\.[^.]+$/, "") : "text";
    triggerDownload(new Blob([out.value], { type: "text/plain;charset=utf-8" }), base + "_text.txt");
  });

  $("ocrMake").addEventListener("click", async () => {
    if (!files.length || busy) return;
    busy = true;
    const btn = $("ocrMake");
    btn.disabled = true;
    btn.textContent = "Reading…";
    $("ocrResult").hidden = true;
    const langs = $("ocrLang").value;
    const parts = [];
    let pagesOcr = 0, pagesText = 0;
    try {
      // Work list: one entry per image or PDF page.
      const jobs = [];
      for (const f of files) {
        if (f.type === "application/pdf" || /\.pdf$/i.test(f.name)) {
          setStatus(`Opening ${f.name}…`, 1);
          await loadLib("pdfjs");
          let pdf;
          try {
            pdf = await pdfjsLib.getDocument({ data: new Uint8Array(await f.arrayBuffer()) }).promise;
          } catch (e) {
            if (e && e.name === "PasswordException") throw new Error(`${f.name} has a password. Remove it first with Remove PDF password on the PDF tools page.`);
            throw new Error(`Could not open ${f.name}.`);
          }
          const n = Math.min(pdf.numPages, OCR_MAX_PDF_PAGES);
          for (let p = 1; p <= n; p++) jobs.push({ label: files.length > 1 || n > 1 ? `${f.name} — page ${p}` : "", pdf, page: p });
          if (pdf.numPages > n) showToast(`Reading the first ${n} of ${pdf.numPages} pages`);
        } else {
          jobs.push({ label: files.length > 1 ? f.name : "", file: f });
        }
      }

      let worker = null;
      for (let i = 0; i < jobs.length; i++) {
        const job = jobs[i];
        const base = (i / jobs.length) * 100, span = 100 / jobs.length;
        let text = "";
        let source = null;
        if (job.pdf) {
          const page = await job.pdf.getPage(job.page);
          const layer = ocrTextLayerToString(await page.getTextContent());
          if (layer.replace(/\s/g, "").length >= 20) {
            text = layer; pagesText++;
          } else {
            const vp1 = page.getViewport({ scale: 1 });
            const vp = page.getViewport({ scale: Math.min(4, 2500 / Math.max(vp1.width, vp1.height)) });
            const c = document.createElement("canvas");
            c.width = Math.round(vp.width); c.height = Math.round(vp.height);
            await page.render({ canvasContext: c.getContext("2d"), viewport: vp, background: "#ffffff" }).promise;
            source = c;
          }
        } else {
          const img = await createImageBitmap(job.file).catch(() => null);
          if (!img) throw new Error(`Could not read ${job.file.name} — use a JPG, PNG or WebP image.`);
          source = ocrPrepare(img);
          img.close && img.close();
        }
        if (source) {
          if (!worker) {
            setStatus(`Loading the ${OCR_LANG_LABEL[langs]} reader (first time only, then offline)…`, base + 1);
            ocrProgress = (m) => {
              if (m.status && /loading|initializ/i.test(m.status)) setStatus(`Loading the ${OCR_LANG_LABEL[langs]} reader (first time only, then offline)… ${Math.round((m.progress || 0) * 100)}%`, base + 1);
            };
            worker = await getOcrWorker(langs);
          }
          ocrProgress = (m) => {
            if (m.status === "recognizing text") setStatus(`Reading ${jobs.length > 1 ? `${i + 1} of ${jobs.length}` : "text"}… ${Math.round(m.progress * 100)}%`, base + span * m.progress);
          };
          setStatus(`Reading ${jobs.length > 1 ? `${i + 1} of ${jobs.length}` : "text"}…`, base);
          const { data } = await worker.recognize(source);
          text = (data.text || "").replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
          pagesOcr++;
        }
        parts.push((job.label ? `--- ${job.label} ---\n` : "") + text);
      }
      ocrProgress = null;
      const all = parts.join("\n\n").trim();
      out.value = all;
      $("ocrResult").hidden = false;
      const words = all ? all.split(/\s+/).length : 0;
      const how = [pagesOcr && `${pagesOcr} read with OCR`, pagesText && `${pagesText} copied from the PDF's own text`].filter(Boolean).join(", ");
      setStatus(words
        ? `Done — ${words} words (${how}). Check names and numbers before using them.`
        : "No text found. Try a sharper, straighter photo, or the other language.");
      if (typeof gtag === "function") gtag("event", "ocr_done", { lang: langs, pages: jobs.length });
    } catch (e) {
      ocrProgress = null;
      setStatus(String((e && e.message) || e));
    } finally {
      busy = false;
      btn.disabled = false;
      btn.textContent = "Read text";
    }
  });
}
