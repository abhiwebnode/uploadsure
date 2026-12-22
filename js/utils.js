/*
  utils.js
  ---------
  Small helpers shared across every tool. Nothing here is specific
  to one feature — if a function is only used by the crop tool, it
  lives in crop-tool.js instead.
*/

const FORMAT_EXTENSIONS = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "application/pdf": "pdf",
};

/** The image formats this app can actually re-encode to via canvas/OffscreenCanvas. */
const SUPPORTED_IMAGE_MIME_TYPES = ["image/jpeg", "image/png", "image/webp"];

/**
 * Figures out an uploaded image's real format, so a tool can output the
 * same format it was given instead of silently converting everything to
 * JPEG. Falls back to the file extension if the browser didn't set a
 * `type` (some sources omit it), and falls back to PNG — a lossless,
 * universally-supported format — if the source is something the canvas
 * pipeline can't re-encode to (e.g. GIF, BMP, TIFF).
 */
function detectImageMimeType(file) {
  if (file.type && SUPPORTED_IMAGE_MIME_TYPES.includes(file.type)) return file.type;

  const extension = (file.name.split(".").pop() || "").toLowerCase();
  const extensionMap = { jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", webp: "image/webp" };
  if (extensionMap[extension]) return extensionMap[extension];

  return "image/png"; // safest lossless fallback for a format we can't re-encode natively
}

/** Reads a File into an <img>, resolved once it's decoded and ready to draw.
    iPhone HEIC/HEIF photos work too: browsers that can't show HEIC (Chrome,
    Firefox, Edge) get it decoded on the device by the HEIC library, which is
    only downloaded the first time someone opens such a file. */
function loadImageFromFile(file) {
  const plain = () => new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = reject;
      image.src = reader.result;
    };
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
  return plain().catch(async (err) => {
    if (!(await isHeicFile(file))) throw err;
    const jpeg = await heicToJpeg(file);
    return blobToImage(jpeg);
  });
}

/** Decodes an image Blob into an <img>. */
function blobToImage(blob) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(blob);
    const image = new Image();
    image.onload = () => { URL.revokeObjectURL(url); resolve(image); };
    image.onerror = (e) => { URL.revokeObjectURL(url); reject(e); };
    image.src = url;
  });
}

/** True for HEIC/HEIF files, by type, name or the bytes themselves
    ("ftyp" box with a HEIF brand), since some phones send no type. */
async function isHeicFile(file) {
  if (/image\/hei[cf]/i.test(file.type || "") || /\.(heic|heif)$/i.test(file.name || "")) return true;
  try {
    const head = new Uint8Array(await file.slice(0, 12).arrayBuffer());
    const box = String.fromCharCode(...head.slice(4, 12));
    return /^ftyp(heic|heix|hevc|hevx|heim|heis|hevm|hevs|mif1|msf1)/.test(box);
  } catch (e) { return false; }
}

/** HEIC/HEIF → JPEG Blob, decoded on the device. */
async function heicToJpeg(file, quality = 0.95) {
  if (typeof showToast === "function") showToast("Converting iPhone photo (HEIC)…");
  await loadLib("heic");
  try {
    return await window.HeicTo({ blob: file, type: "image/jpeg", quality });
  } catch (e) {
    throw new Error("This HEIC photo could not be read. Try exporting it as JPG from your phone.");
  }
}

/** Reads a File as raw bytes (used for PDF files, not images). */
function readFileAsArrayBuffer(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = reject;
    reader.readAsArrayBuffer(file);
  });
}

function formatKilobytes(bytes) {
  return (bytes / 1024).toFixed(1);
}

function triggerDownload(blob, filename) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

/** Draws `image` onto a canvas of exactly width×height, cover-cropping
    so the frame fills without stretching. Used wherever the app needs
    an instant on-screen preview; the worker does the same operation
    off-thread for the real batch/export path. */
function coverCropToCanvas(image, width, height) {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, width, height);
  const scale = Math.max(width / image.width, height / image.height);
  const drawWidth = image.width * scale;
  const drawHeight = image.height * scale;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(image, (width - drawWidth) / 2, (height - drawHeight) / 2, drawWidth, drawHeight);
  return canvas;
}

function canvasToBlob(canvas, mimeType, quality) {
  return new Promise((resolve) => canvas.toBlob(resolve, mimeType, quality));
}

/** Best-effort guess whether a photo's background is plain and light, used
    by the exam pages and the Application Pack. Looks only at the top strip
    and the upper part of both sides: lower down, shoulders and clothes reach
    the edge. Works on small blocks, so camera noise, soft shadows and uneven
    room light don't count against a plain wall, while objects, patterns and
    a second colour do. It is not real background segmentation. */
function sampleBorderForPlainBackground(canvas) {
  const { width, height } = canvas;
  const { data } = canvas.getContext("2d").getImageData(0, 0, width, height);
  const cell = Math.max(4, Math.round(width / 28));
  const blocks = [];
  for (let y = 0; y + cell <= height * 0.4; y += cell) {
    for (let x = 0; x + cell <= width; x += cell) {
      const inTop = y + cell <= Math.max(cell, height * 0.08);
      const inSides = x + cell <= width * 0.1 || x >= width * 0.9 - cell / 2;
      if (!inTop && !inSides) continue;
      const sum = [0, 0, 0];
      let sumSquares = 0;
      for (let py = y; py < y + cell; py++) {
        for (let px = x; px < x + cell; px++) {
          const i = (py * width + px) * 4;
          sum[0] += data[i]; sum[1] += data[i + 1]; sum[2] += data[i + 2];
          sumSquares += data[i + 1] * data[i + 1];
        }
      }
      const n = cell * cell;
      const mean = sum.map((v) => v / n);
      blocks.push({ mean, spread: Math.sqrt(Math.max(0, sumSquares / n - mean[1] * mean[1])) });
    }
  }
  const median = (values) => values.sort((a, b) => a - b)[values.length >> 1];
  const typical = [0, 1, 2].map((ch) => median(blocks.map((b) => b.mean[ch])));
  const odd = blocks.filter((b) =>
    b.spread > 14 || b.mean.some((v, ch) => Math.abs(v - typical[ch]) > 42));
  return { isPlain: odd.length / blocks.length < 0.2, isLight: typical[0] > 150 };
}

/* ---------- icons used inline in status messages ---------- */
function checkmarkIcon() {
  return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3.5"><path d="M20 6L9 17l-5-5"/></svg>';
}
function warningIcon() {
  return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3"><path d="M12 8v5m0 3h.01"/></svg>';
}

/* ---------- toast ---------- */
let toastTimeout;
function showToast(message) {
  const toastEl = document.getElementById("toast");
  toastEl.textContent = message;
  toastEl.classList.add("show");
  clearTimeout(toastTimeout);
  toastTimeout = setTimeout(() => toastEl.classList.remove("show"), 2600);
}

/* ---------- theme toggle (light / dark / follow system) ---------- */
function initThemeToggle() {
  const root = document.documentElement;
  const button = document.getElementById("themeBtn");
  const sunIcon = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M4.9 4.9l1.4 1.4m11.4 11.4l1.4 1.4M2 12h2m16 0h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>';
  const moonIcon = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 12.8A9 9 0 1111.2 3 7 7 0 0021 12.8z"/></svg>';

  function isDarkActive() {
    const mode = root.getAttribute("data-theme");
    return mode === "dark" || (mode === "auto" && matchMedia("(prefers-color-scheme: dark)").matches);
  }
  function syncIcon() {
    button.innerHTML = isDarkActive() ? sunIcon : moonIcon;
  }

  button.onclick = () => {
    const newTheme = isDarkActive() ? "light" : "dark";
    root.setAttribute("data-theme", newTheme);
    try { localStorage.setItem("uploadsure-theme", newTheme); } catch (e) { /* storage blocked — toggle still works for this page view */ }
    syncIcon();
  };
  document.addEventListener("keydown", (e) => {
    const typing = /input|select|textarea/i.test(e.target.tagName);
    if ((e.key === "d" || e.key === "D") && !typing) button.click();
  });
  matchMedia("(prefers-color-scheme: dark)").addEventListener("change", syncIcon);
  syncIcon();
}

/* ---------- drag-and-drop file input binding ---------- */
/** Wires a drop zone + its hidden <input type=file> together.
    `handler` receives a single File, or a FileList if the input allows multiple. */
function bindDropZone(dropZoneEl, inputEl, handler) {
  dropZoneEl.addEventListener("click", () => inputEl.click());
  inputEl.addEventListener("change", () => {
    if (inputEl.files && inputEl.files.length) {
      handler(inputEl.multiple ? inputEl.files : inputEl.files[0]);
    }
    inputEl.value = "";
  });
  ["dragover", "dragenter"].forEach((eventName) =>
    dropZoneEl.addEventListener(eventName, (e) => { e.preventDefault(); dropZoneEl.classList.add("over"); })
  );
  ["dragleave", "drop"].forEach((eventName) =>
    dropZoneEl.addEventListener(eventName, (e) => { e.preventDefault(); dropZoneEl.classList.remove("over"); })
  );
  dropZoneEl.addEventListener("drop", (e) => {
    const files = e.dataTransfer.files;
    if (files && files.length) handler(inputEl.multiple ? files : files[0]);
  });
}

/* ---------- progress bar ---------- */
function setProgress(progressEl, percent) {
  progressEl.classList.add("show");
  progressEl.querySelector(".bar").style.width = percent + "%";
  if (percent >= 100) setTimeout(() => progressEl.classList.remove("show"), 500);
}

/* ---------- batch processing over a FileList with per-item progress ---------- */
/**
 * Runs `processOneFile` over every file, updating a progress bar and a
 * list of filename rows as it goes. `processOneFile` should return
 * { blob, name, label } for a successful file.
 */
async function processFilesInBatch(files, progressEl, listEl, processOneFile, onAllDone) {
  const fileArray = Array.from(files);
  listEl.innerHTML = "";

  const rows = fileArray.map((file) => {
    const row = document.createElement("li");
    row.className = "filerow";
    row.innerHTML = `<span class="nm">${file.name}</span><span class="mono" style="color:var(--text-faint)">…</span>`;
    listEl.appendChild(row);
    return row;
  });

  const results = [];
  for (let i = 0; i < fileArray.length; i++) {
    setProgress(progressEl, Math.round((i / fileArray.length) * 100));
    const statusSpan = rows[i].querySelector("span.mono");
    try {
      const result = await processOneFile(fileArray[i]);
      results.push(result);
      statusSpan.textContent = result.label;
      statusSpan.style.color = "var(--pass-text)";
    } catch (error) {
      // Log the real cause — without this, a failure surfaces only as the
      // generic "Could not process those images" message, which is very hard
      // to diagnose (e.g. a stale image-worker.js missing a task type).
      console.error("Batch processing failed for", fileArray[i].name, error);
      statusSpan.textContent = "failed";
      statusSpan.style.color = "var(--fail-text)";
    }
  }
  setProgress(progressEl, 100);
  onAllDone(results, fileArray);
}

/* ---------- drag-to-reorder list rows (used by Merge PDF and Images→PDF) ---------- */
function createReorderableRow(displayName, onRemove) {
  const row = document.createElement("li");
  row.className = "filerow";
  row.draggable = true;
  row.innerHTML = `<span class="gr">⠿</span><span class="nm">${displayName}</span><button class="rm" title="remove">×</button>`;
  row.querySelector(".rm").onclick = onRemove;
  return row;
}

/** Lets the user drag rows within `listEl` to reorder the backing array.
    `getArray`/`setArray` read and write that array; `rerender` redraws the DOM. */
function enableDragReorder(listEl, getArray, setArray, rerender) {
  let draggedIndex = null;

  listEl.addEventListener("dragstart", (e) => {
    const row = e.target.closest(".filerow");
    if (!row) return;
    draggedIndex = [...listEl.children].indexOf(row);
    row.classList.add("drag");
  });

  listEl.addEventListener("dragend", (e) => {
    const row = e.target.closest(".filerow");
    if (row) row.classList.remove("drag");
  });

  listEl.addEventListener("dragover", (e) => {
    e.preventDefault();
    const row = e.target.closest(".filerow");
    if (!row || draggedIndex === null) return;
    const overIndex = [...listEl.children].indexOf(row);
    if (overIndex === draggedIndex) return;

    const array = getArray();
    const [movedItem] = array.splice(draggedIndex, 1);
    array.splice(overIndex, 0, movedItem);
    setArray(array);
    draggedIndex = overIndex;
    rerender();
  });
}

/* ── Scroll to top button ──
   Creates one button, appended to body, shown after the user
   scrolls down 400px. Works on every page automatically. */
function initScrollToTop() {
  const btn = document.createElement("button");
  btn.id = "scrollTopBtn";
  btn.setAttribute("aria-label", "Back to top");
  btn.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" width="20" height="20"><path d="M18 15l-6-6-6 6"/></svg>`;
  btn.onclick = () => window.scrollTo({ top: 0, behavior: "smooth" });
  document.body.appendChild(btn);

  window.addEventListener("scroll", () => {
    btn.classList.toggle("visible", window.scrollY > 400);
  }, { passive: true });
}

/* ---------- On-demand libraries ----------
   The PDF and canvas libraries are big (pdf-lib 513 KB, PDF.js 313 KB,
   jsPDF 356 KB, html2canvas 194 KB). Loading them in <head> blocked the
   first paint of every tool page, though each one only matters once
   you press a button. loadLib() fetches them the first time a tool
   needs them; the service worker serves them from cache, so this
   also works offline. Calls for the same library share one load. */
const LIBS = {
  "pdf-lib": { src: "/vendor/pdf-lib.min.js", ready: () => window.PDFLib },
  "pdfjs": {
    src: "/vendor/pdfjs/pdf.min.js",
    ready: () => window.pdfjsLib,
    init: () => { window.pdfjsLib.GlobalWorkerOptions.workerSrc = "/vendor/pdfjs/pdf.worker.min.js"; },
  },
  "jspdf": { src: "/vendor/jspdf.umd.min.js", ready: () => window.jspdf && window.jspdf.jsPDF },
  "html2canvas": { src: "/vendor/html2canvas.min.js", ready: () => window.html2canvas },
  "tesseract": { src: "/vendor/tesseract/tesseract.min.js", ready: () => window.Tesseract },
  "heic": { src: "/vendor/heic/heic-to.js", ready: () => typeof window.HeicTo === "function" }, // window.HeicTo is heicTo()
};
const libPromises = {};

function loadLib(...names) {
  return Promise.all(names.map((name) => {
    const lib = LIBS[name];
    if (lib.ready()) return Promise.resolve();
    if (!libPromises[name]) {
      libPromises[name] = new Promise((resolve, reject) => {
        const s = document.createElement("script");
        s.src = lib.src;
        s.onload = () => {
          if (!lib.ready()) { reject(new Error(name + " did not initialise")); return; }
          if (lib.init) lib.init();
          resolve();
        };
        s.onerror = () => reject(new Error("Could not load " + name));
        document.head.appendChild(s);
      }).catch((err) => { delete libPromises[name]; throw err; });
    }
    return libPromises[name];
  }));
}

/** loadLib() for tool handlers: shows a readable error in outputEl (or a
    toast) and resolves false if a library can't be loaded. */
async function ensureLibs(names, outputEl) {
  try {
    await loadLib(...names);
    return true;
  } catch (e) {
    const msg = "Could not load the PDF engine. Reload the page and try again.";
    if (outputEl) { outputEl.className = "tool-out err"; outputEl.textContent = msg; }
    else showToast(msg);
    return false;
  }
}

/* ---------- ZIP download ----------
   "Download all" used to fire one download per file; phones block or
   prompt for that and many files get lost. makeZip() writes a standard
   ZIP (store method: JPG/PNG/PDF are already compressed, so deflate
   would save almost nothing). No library, works offline. Names may
   contain "/" to create folders inside the ZIP. */
const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

function crc32(bytes) {
  let c = 0xFFFFFFFF;
  for (let i = 0; i < bytes.length; i++) c = CRC_TABLE[(c ^ bytes[i]) & 0xFF] ^ (c >>> 8);
  return (c ^ 0xFFFFFFFF) >>> 0;
}

async function makeZip(files) {
  const enc = new TextEncoder();
  const now = new Date();
  const dosTime = (now.getHours() << 11) | (now.getMinutes() << 5) | (now.getSeconds() >> 1);
  const dosDate = ((now.getFullYear() - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate();
  const parts = [];
  const central = [];
  const used = new Set();
  let offset = 0;

  for (const f of files) {
    // Keep names unique so nothing is silently overwritten on extract.
    let name = f.name;
    for (let i = 2; used.has(name); i++) name = f.name.replace(/(\.\w+)?$/, (ext) => `-${i}${ext || ""}`);
    used.add(name);

    const data = new Uint8Array(await f.blob.arrayBuffer());
    const nameBytes = enc.encode(name);
    const crc = crc32(data);

    const local = new DataView(new ArrayBuffer(30));
    local.setUint32(0, 0x04034b50, true);
    local.setUint16(4, 20, true);
    local.setUint16(6, 0x0800, true); // UTF-8 names
    local.setUint16(8, 0, true);      // stored
    local.setUint16(10, dosTime, true);
    local.setUint16(12, dosDate, true);
    local.setUint32(14, crc, true);
    local.setUint32(18, data.length, true);
    local.setUint32(22, data.length, true);
    local.setUint16(26, nameBytes.length, true);
    local.setUint16(28, 0, true);
    parts.push(local, nameBytes, data);

    const cd = new DataView(new ArrayBuffer(46));
    cd.setUint32(0, 0x02014b50, true);
    cd.setUint16(4, 20, true);
    cd.setUint16(6, 20, true);
    cd.setUint16(8, 0x0800, true);
    cd.setUint16(10, 0, true);
    cd.setUint16(12, dosTime, true);
    cd.setUint16(14, dosDate, true);
    cd.setUint32(16, crc, true);
    cd.setUint32(20, data.length, true);
    cd.setUint32(24, data.length, true);
    cd.setUint16(28, nameBytes.length, true);
    cd.setUint32(42, offset, true);
    central.push(cd, nameBytes);

    offset += 30 + nameBytes.length + data.length;
  }

  const cdSize = central.reduce((s, p) => s + p.byteLength, 0);
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true);
  end.setUint16(8, files.length, true);
  end.setUint16(10, files.length, true);
  end.setUint32(12, cdSize, true);
  end.setUint32(16, offset, true);
  return new Blob([...parts, ...central, end], { type: "application/zip" });
}

/** One file: download it directly. Several: one ZIP named zipName. */
async function downloadAll(files, zipName) {
  if (!files.length) return;
  if (files.length === 1) { triggerDownload(files[0].blob, files[0].name); return; }
  const zip = await makeZip(files);
  triggerDownload(zip, zipName);
  showToast(`Downloading ${files.length} files as ${zipName}`);
}

/* Insert COM segments right after SOI (FFD8) until the file reaches
   targetBytes. Each COM segment holds max 65533 bytes of payload. */
async function padJpegToSize(blob, targetBytes) {
  const src = new Uint8Array(await blob.arrayBuffer());
  let need = targetBytes - src.length;
  if (need <= 0 || src[0] !== 0xff || src[1] !== 0xd8) return blob;

  const segments = [];
  while (need > 4) {
    const payload = Math.min(need - 4, 65533);
    const seg = new Uint8Array(payload + 4);
    seg[0] = 0xff; seg[1] = 0xfe;               // COM marker
    seg[2] = ((payload + 2) >> 8) & 0xff;       // length incl. itself
    seg[3] = (payload + 2) & 0xff;
    seg.fill(0x20, 4);                          // spaces
    segments.push(seg);
    need -= seg.length;
  }
  // Keep a JFIF APP0 header first (some readers expect it right after SOI).
  let at = 2;
  if (src[2] === 0xff && src[3] === 0xe0) at = 4 + ((src[4] << 8) | src[5]);
  return new Blob([src.slice(0, at), ...segments, src.slice(at)], { type: "image/jpeg" });
}

/* JPEG at the canvas's exact pixel size inside [minKB, maxKB]: quality is
   lowered until it is under max (counted as 1000-byte KB, which passes
   portals that count either way), and the file is padded with JPEG comment
   bytes if it is under min (pixels untouched). Same approach as the exam
   pages. Needs worker-client.js. */
async function encodeJpegInBand(canvas, minKB, maxKB) {
  const KB = 1024;
  const bitmap = await createImageBitmap(canvas);
  const capKB = maxKB * 0.95;
  let { blob } = await workerCompressFixedDimensions(bitmap, "image/jpeg", capKB);
  if (minKB && blob.size < minKB * KB * 1.03) {
    const target = Math.min(((minKB + maxKB) / 2) * KB, capKB * KB);
    blob = await padJpegToSize(blob, Math.max(target, minKB * KB * 1.05));
  }
  return blob;
}

/* Smallest box around everything that isn't (near) white or transparent,
   or null if the canvas is blank. Used to trim signatures. */
function inkBounds(canvas, threshold = 235) {
  const { width: w, height: h } = canvas;
  const d = canvas.getContext("2d", { willReadFrequently: true }).getImageData(0, 0, w, h).data;
  let minX = w, minY = h, maxX = -1, maxY = -1;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      if (d[i + 3] < 40) continue;
      if (d[i] > threshold && d[i + 1] > threshold && d[i + 2] > threshold) continue;
      if (x < minX) minX = x; if (x > maxX) maxX = x;
      if (y < minY) minY = y; if (y > maxY) maxY = y;
    }
  }
  return maxX < 0 ? null : { x: minX, y: minY, w: maxX - minX + 1, h: maxY - minY + 1 };
}

/* Draws `src` (or the part `box` of it) centred inside a width × height
   white canvas with `pad` share of margin, never cropping. */
function containOnWhite(src, width, height, box, pad = 0.08) {
  const b = box || { x: 0, y: 0, w: src.width, h: src.height };
  const c = document.createElement("canvas");
  c.width = width; c.height = height;
  const ctx = c.getContext("2d");
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, width, height);
  const k = Math.min((width * (1 - 2 * pad)) / b.w, (height * (1 - 2 * pad)) / b.h);
  const dw = b.w * k, dh = b.h * k;
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(src, b.x, b.y, b.w, b.h, (width - dw) / 2, (height - dh) / 2, dw, dh);
  return c;
}

/* Records the print resolution (DPI) in the file, so 413×531 px at 300 DPI
   opens/prints as 3.5×4.5 cm. JPEG: JFIF APP0 density (added if missing).
   PNG: pHYs chunk (pixels per metre). Other formats are returned as is.
   Pixels are never touched. */
async function setImageDpi(blob, dpi) {
  dpi = Math.max(1, Math.min(65535, Math.round(dpi)));
  const src = new Uint8Array(await blob.arrayBuffer());
  if (src[0] === 0xff && src[1] === 0xd8) {
    const isJfif = src[2] === 0xff && src[3] === 0xe0 && String.fromCharCode(...src.slice(6, 11)) === "JFIF\0";
    const out = src.slice();
    patchExifDpi(out, dpi); // phone photos also carry a resolution (usually 72) in EXIF
    if (isJfif) {
      out[13] = 1; // units: dots per inch
      out[14] = dpi >> 8; out[15] = dpi & 0xff;
      out[16] = dpi >> 8; out[17] = dpi & 0xff;
      return new Blob([out], { type: "image/jpeg" });
    }
    const app0 = new Uint8Array([0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01, 0x01, 0x01,
      dpi >> 8, dpi & 0xff, dpi >> 8, dpi & 0xff, 0x00, 0x00]);
    return new Blob([out.slice(0, 2), app0, out.slice(2)], { type: "image/jpeg" });
  }
  const PNG_SIG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  if (PNG_SIG.every((b, i) => src[i] === b)) {
    const ppm = Math.round(dpi / 0.0254);
    const chunk = new Uint8Array(21);
    const dv = new DataView(chunk.buffer);
    dv.setUint32(0, 9);
    chunk.set([0x70, 0x48, 0x59, 0x73], 4); // "pHYs"
    dv.setUint32(8, ppm); dv.setUint32(12, ppm); chunk[16] = 1; // unit: metre
    dv.setUint32(17, crc32(chunk.subarray(4, 17)) >>> 0);
    // Drop any existing pHYs, insert ours right after IHDR (8 + 25 bytes).
    const parts = [src.slice(0, 33), chunk];
    let pos = 33;
    while (pos + 8 <= src.length) {
      const len = new DataView(src.buffer, src.byteOffset + pos).getUint32(0);
      const type = String.fromCharCode(...src.slice(pos + 4, pos + 8));
      const end = pos + 12 + len;
      if (type !== "pHYs") parts.push(src.slice(pos, end));
      pos = end;
    }
    return new Blob(parts, { type: "image/png" });
  }
  return blob;
}

/* Finds the EXIF block (APP1 "Exif") of a JPEG and returns the TIFF header
   offset, byte order and IFD0 entries, or null. */
function exifIfd0(bytes) {
  let i = 2;
  while (i + 4 < bytes.length && bytes[i] === 0xff) {
    const marker = bytes[i + 1];
    if (marker === 0xda || marker === 0xd9) break;          // image data starts
    const len = (bytes[i + 2] << 8) | bytes[i + 3];
    if (marker === 0xe1 && String.fromCharCode(...bytes.slice(i + 4, i + 10)) === "Exif\0\0") {
      const tiff = i + 10, end = i + 2 + len;
      const le = bytes[tiff] === 0x49;                        // "II" little endian
      const dv = new DataView(bytes.buffer, bytes.byteOffset);
      const u16 = (o) => dv.getUint16(o, le), u32 = (o) => dv.getUint32(o, le);
      const ifd = tiff + u32(tiff + 4);
      if (ifd + 2 > end) return null;
      const entries = [];
      for (let k = 0, n = u16(ifd); k < n; k++) {
        const e = ifd + 2 + k * 12;
        if (e + 12 > end) break;
        entries.push({ tag: u16(e), type: u16(e + 2), at: e, valueAt: e + 8 });
      }
      return { tiff, le, dv, u16, u32, entries };
    }
    i += 2 + len;
  }
  return null;
}

/** Overwrites XResolution / YResolution / ResolutionUnit in a JPEG's EXIF
    in place, if they are there. Nothing is added or moved. */
function patchExifDpi(bytes, dpi) {
  const x = exifIfd0(bytes);
  if (!x) return;
  for (const e of x.entries) {
    if ((e.tag === 0x011a || e.tag === 0x011b) && e.type === 5) {   // RATIONAL
      const at = x.tiff + x.u32(e.valueAt);
      if (at + 8 > bytes.length) continue;
      x.dv.setUint32(at, dpi, x.le);
      x.dv.setUint32(at + 4, 1, x.le);
    } else if (e.tag === 0x0128 && e.type === 3) {                  // SHORT: 2 = inches
      x.dv.setUint16(e.valueAt, 2, x.le);
    }
  }
}

/** Reads the DPI recorded in a JPEG (JFIF, else EXIF) or PNG (pHYs).
    Returns { dpi, source } or { dpi: null } when none is recorded. */
async function readImageDpi(blob) {
  const b = new Uint8Array(await blob.arrayBuffer());
  if (b[0] === 0xff && b[1] === 0xd8) {
    if (b[2] === 0xff && b[3] === 0xe0 && String.fromCharCode(...b.slice(6, 11)) === "JFIF\0") {
      const unit = b[13], xd = (b[14] << 8) | b[15];
      if (unit === 1 && xd) return { dpi: xd, source: "JFIF" };
      if (unit === 2 && xd) return { dpi: Math.round(xd * 2.54), source: "JFIF" };
    }
    const x = exifIfd0(b);
    if (x) {
      let res = null, unit = 2;
      for (const e of x.entries) {
        if (e.tag === 0x011a && e.type === 5) {
          const at = x.tiff + x.u32(e.valueAt);
          const den = x.u32(at + 4);
          if (den) res = x.u32(at) / den;
        } else if (e.tag === 0x0128 && e.type === 3) unit = x.u16(e.valueAt);
      }
      if (res) return { dpi: Math.round(unit === 3 ? res * 2.54 : res), source: "EXIF" };
    }
    return { dpi: null };
  }
  if (b[0] === 0x89 && b[1] === 0x50) {
    const dv = new DataView(b.buffer, b.byteOffset);
    let pos = 8;
    while (pos + 8 <= b.length) {
      const len = dv.getUint32(pos);
      const type = String.fromCharCode(...b.slice(pos + 4, pos + 8));
      if (type === "pHYs" && b[pos + 16] === 1) return { dpi: Math.round(dv.getUint32(pos + 8) * 0.0254), source: "pHYs" };
      if (type === "IDAT") break;
      pos += 12 + len;
    }
  }
  return { dpi: null };
}

/* ---------- "Take a photo" button on phones ----------
   On a touch device, every drop zone that takes images gets a "Take a
   photo" button under it that opens the camera (capture="environment"),
   instead of only the gallery. The photo is handed to the tool's own file
   input as if it had been chosen there, so every tool works unchanged.
   Skipped where a tool already has its own camera button. */
(function () {
  if (typeof window === "undefined" || !window.matchMedia || !window.matchMedia("(pointer: coarse)").matches) return;
  const ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" width="18" height="18" aria-hidden="true"><path d="M23 19a2 2 0 01-2 2H3a2 2 0 01-2-2V8a2 2 0 012-2h4l2-3h6l2 3h4a2 2 0 012 2z"/><circle cx="12" cy="13" r="4"/></svg>';

  function addCamera(input) {
    if (input.dataset.camera || input.hasAttribute("capture")) return;
    input.dataset.camera = "1";
    const accept = (input.getAttribute("accept") || "").toLowerCase();
    if (!/image/.test(accept)) return;
    const zone = input.closest("label") || input.parentElement;
    if (!zone) return;
    const box = zone.closest(".tool, .pack-item, .card") || zone.parentElement;
    if (box && box.querySelector("input[capture]:not(.cam-input)")) return;   // has its own camera button

    const btn = document.createElement("label");
    btn.className = "btn cam-btn";
    btn.innerHTML = ICON + "<span>Take a photo</span>";
    const cam = document.createElement("input");
    cam.type = "file";
    cam.accept = "image/*";
    cam.setAttribute("capture", "environment");
    cam.hidden = true;
    cam.className = "cam-input";
    btn.appendChild(cam);
    btn.addEventListener("click", (e) => e.stopPropagation());
    cam.addEventListener("change", () => {
      const file = cam.files && cam.files[0];
      if (!file) return;
      try {
        const dt = new DataTransfer();
        dt.items.add(file);
        input.files = dt.files;
        input.dispatchEvent(new Event("change", { bubbles: true }));
      } catch (e) {
        if (typeof showToast === "function") showToast("Could not use the camera here — choose the photo from your gallery");
      }
      cam.value = "";
    });
    zone.insertAdjacentElement("afterend", btn);
  }

  function scan(root) {
    (root.querySelectorAll ? root : document).querySelectorAll('input[type="file"]').forEach(addCamera);
  }
  function start() {
    scan(document);
    let queued = false;
    new MutationObserver(() => {
      if (queued) return;
      queued = true;
      requestAnimationFrame(() => { queued = false; scan(document); });
    }).observe(document.body, { childList: true, subtree: true });
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start);
  else start();
})();
