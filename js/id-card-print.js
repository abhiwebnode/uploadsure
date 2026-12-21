/*
  id-card-print.js
  ----------------
  "Aadhaar / PAN / Voter ID print" (id-card-print.html).

  Input, either:
   - the e-Aadhaar, e-PAN or e-EPIC PDF (password asked for if needed;
     pdf.js opens it on the device), with a FRONT and a BACK box the user
     drags over the two sides of the card; the boxes keep the card's
     85.6 × 54 mm shape;
   - or phone photos of the card's front and back, straightened with the
     Document Scanner's edge finder (doc-tools.js) and draggable corners.

  Output, at 300 DPI (a card is 1011 × 638 px):
   - A4 PDF, front and back side by side at true size with a fold line
     (print, cut the outline, fold, laminate), or the two sides separately;
   - PVC card size: a 2-page PDF of 85.6 × 54 mm pages, or two JPGs.

  Nothing leaves the device. Depends on: utils.js (ensureLibs/loadLib,
  loadImageFromFile, canvasToBlob, setImageDpi, downloadAll,
  triggerDownload, readFileAsArrayBuffer, showToast, bindDropZone),
  doc-tools.js (detectDocumentQuad, warpQuad, CornerEditor, buildPdf,
  enhanceScan).
*/

const IC_DPI = 300;
const IC_CARD = { w: 1011, h: 638 };               // 85.6 × 54 mm at 300 DPI
const IC_RATIO = 85.6 / 54;
const IC_A4 = { w: 2480, h: 3508 };                 // 210 × 297 mm at 300 DPI
const IC_PT = (mm) => (mm / 25.4) * 72;

/* ---------- drag-and-resize boxes over a rendered PDF page ---------- */
function IcBoxEditor(canvas, onChange) {
  this.canvas = canvas;
  this.ctx = canvas.getContext("2d");
  this.src = null;
  this.boxes = [];   // { key, label, color, x, y, w }  (source pixels; h = w / IC_RATIO)
  this.scale = 1;
  this.drag = null;
  this.onChange = onChange || (() => {});
  const pos = (e) => {
    const r = canvas.getBoundingClientRect();
    return [(e.clientX - r.left) * (canvas.width / r.width) / this.scale, (e.clientY - r.top) * (canvas.height / r.height) / this.scale];
  };
  canvas.addEventListener("pointerdown", (e) => {
    if (!this.src) return;
    const [x, y] = pos(e);
    const grab = 22 / this.scale * (canvas.width / canvas.getBoundingClientRect().width);
    // Resize handles first (bottom-right corner), then inside a box to move.
    for (const b of this.boxes.slice().reverse()) {
      const h = b.w / IC_RATIO;
      if (Math.abs(x - (b.x + b.w)) < grab && Math.abs(y - (b.y + h)) < grab) {
        this.drag = { b, mode: "resize" }; break;
      }
    }
    if (!this.drag) {
      for (const b of this.boxes.slice().reverse()) {
        const h = b.w / IC_RATIO;
        if (x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + h) { this.drag = { b, mode: "move", dx: x - b.x, dy: y - b.y }; break; }
      }
    }
    if (this.drag) { canvas.setPointerCapture(e.pointerId); e.preventDefault(); }
  });
  canvas.addEventListener("pointermove", (e) => {
    if (!this.drag) return;
    const [x, y] = pos(e);
    const { b } = this.drag;
    if (this.drag.mode === "move") { b.x = x - this.drag.dx; b.y = y - this.drag.dy; }
    else b.w = Math.max(60, x - b.x);
    this.clamp(b);
    this.draw();
    e.preventDefault();
  });
  const end = () => { if (this.drag) { this.drag = null; this.onChange(); } };
  canvas.addEventListener("pointerup", end);
  canvas.addEventListener("pointercancel", end);
  canvas.style.touchAction = "none";
}
IcBoxEditor.prototype.clamp = function (b) {
  const W = this.src.width, H = this.src.height;
  b.w = Math.min(b.w, W, H * IC_RATIO);
  b.x = Math.max(0, Math.min(W - b.w, b.x));
  b.y = Math.max(0, Math.min(H - b.w / IC_RATIO, b.y));
};
IcBoxEditor.prototype.load = function (src, boxes) {
  this.src = src;
  this.scale = Math.min(1, 900 / src.width, 1100 / src.height);
  this.canvas.width = Math.round(src.width * this.scale);
  this.canvas.height = Math.round(src.height * this.scale);
  this.boxes = boxes;
  boxes.forEach((b) => this.clamp(b));
  this.draw();
};
IcBoxEditor.prototype.draw = function () {
  const { ctx, canvas, scale } = this;
  ctx.drawImage(this.src, 0, 0, canvas.width, canvas.height);
  ctx.save();
  ctx.fillStyle = "rgba(10,25,45,0.42)";
  ctx.beginPath();
  ctx.rect(0, 0, canvas.width, canvas.height);
  for (const b of this.boxes) ctx.rect(b.x * scale, b.y * scale, b.w * scale, (b.w / IC_RATIO) * scale);
  ctx.fill("evenodd");
  const fs = Math.max(11, Math.round(canvas.width / 55));
  for (const b of this.boxes) {
    const x = b.x * scale, y = b.y * scale, w = b.w * scale, h = (b.w / IC_RATIO) * scale;
    ctx.strokeStyle = b.color; ctx.lineWidth = 2.5;
    ctx.strokeRect(x, y, w, h);
    ctx.font = `700 ${fs}px system-ui, sans-serif`;
    const tw = ctx.measureText(b.label).width;
    ctx.fillStyle = b.color;
    ctx.fillRect(x, y - fs - 8 < 0 ? y : y - fs - 8, tw + 14, fs + 8);
    ctx.fillStyle = "#fff";
    ctx.fillText(b.label, x + 7, (y - fs - 8 < 0 ? y : y - fs - 8) + fs + 1);
    const r = Math.max(8, canvas.width / 90);
    ctx.fillStyle = "#fff"; ctx.strokeStyle = b.color; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.rect(x + w - r, y + h - r, r * 2, r * 2); ctx.fill(); ctx.stroke();
  }
  ctx.restore();
};

/**
 * Moves a box onto the card drawn near it: the bounding box of non-white
 * pixels within a margin around the box, accepted only if it is roughly
 * card-sized (so letter text or a blank page leaves the box where it is).
 */
function icSnap(src, b) {
  const h = b.w / IC_RATIO, m = b.w * 0.12;
  const x0 = Math.max(0, Math.floor(b.x - m)), y0 = Math.max(0, Math.floor(b.y - m));
  const x1 = Math.min(src.width, Math.ceil(b.x + b.w + m)), y1 = Math.min(src.height, Math.ceil(b.y + h + m));
  const W = x1 - x0, H = y1 - y0;
  if (W < 20 || H < 20) return;
  const d = src.getContext("2d", { willReadFrequently: true }).getImageData(x0, y0, W, H).data;
  // A row/column counts when enough of it is "ink" (anything not near-white).
  const rows = new Uint32Array(H), cols = new Uint32Array(W);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = (y * W + x) * 4;
    if (d[i] < 235 || d[i + 1] < 235 || d[i + 2] < 235) { rows[y]++; cols[x]++; }
  }
  const span = (arr, need) => { let a = -1, z = -1; arr.forEach((v, i) => { if (v >= need) { if (a < 0) a = i; z = i; } }); return [a, z]; };
  const [ry0, ry1] = span(rows, W * 0.04), [cx0, cx1] = span(cols, H * 0.04);
  if (ry0 < 0 || cx0 < 0) return;
  const bw = cx1 - cx0 + 1, bh = ry1 - ry0 + 1;
  if (bw < b.w * 0.75 || bw > b.w * 1.25 || bh < h * 0.7 || bh > h * 1.3) return;
  const w = Math.max(bw, bh * IC_RATIO);
  b.x = x0 + cx0 + (bw - w) / 2;
  b.y = y0 + ry0 + (bh - w / IC_RATIO) / 2;
  b.w = w;
}

/* ---------- output builders ---------- */
function icCrop(src, b) {
  const c = document.createElement("canvas");
  c.width = IC_CARD.w; c.height = IC_CARD.h;
  const ctx = c.getContext("2d");
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(src, b.x, b.y, b.w, b.w / IC_RATIO, 0, 0, c.width, c.height);
  return c;
}

function icFit(card) {
  if (card.width === IC_CARD.w && card.height === IC_CARD.h) return card;
  const c = document.createElement("canvas");
  c.width = IC_CARD.w; c.height = IC_CARD.h;
  const ctx = c.getContext("2d");
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(card, 0, 0, c.width, c.height);
  return c;
}

/** A4 page at 300 DPI with the card(s) at true size and cut / fold lines. */
function icA4(front, back, layout) {
  const c = document.createElement("canvas");
  c.width = IC_A4.w; c.height = IC_A4.h;
  const ctx = c.getContext("2d");
  ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, c.width, c.height);
  const { w, h } = IC_CARD;
  const top = 300;
  ctx.font = "34px system-ui, Arial, sans-serif";
  ctx.fillStyle = "#777";
  ctx.textAlign = "center";
  const dashed = (x, y, ww, hh) => {
    ctx.save(); ctx.setLineDash([18, 12]); ctx.strokeStyle = "#888"; ctx.lineWidth = 3;
    ctx.strokeRect(x - 6, y - 6, ww + 12, hh + 12); ctx.restore();
  };
  if (layout === "fold" && back) {
    const x0 = Math.round((c.width - w * 2) / 2);
    ctx.drawImage(front, x0, top);
    ctx.drawImage(back, x0 + w, top);
    dashed(x0, top, w * 2, h);
    ctx.save(); ctx.setLineDash([6, 10]); ctx.strokeStyle = "#aaa"; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(x0 + w, top - 40); ctx.lineTo(x0 + w, top + h + 40); ctx.stroke(); ctx.restore();
    ctx.fillText("Cut along the outer line · fold on the middle line · print at 100% (Actual size)", c.width / 2, top - 70);
  } else {
    const x0 = Math.round((c.width - w) / 2);
    ctx.drawImage(front, x0, top);
    dashed(x0, top, w, h);
    if (back) { ctx.drawImage(back, x0, top + h + 140); dashed(x0, top + h + 140, w, h); }
    ctx.fillText("Cut along the dashed lines · print at 100% (Actual size)", c.width / 2, top - 70);
  }
  return c;
}

let icAiPromise = null;
function icLoadEnhancer() {
  if (window.UploadSureAI) return Promise.resolve();
  if (!icAiPromise) icAiPromise = new Promise((resolve) => {
    const s = document.createElement("script");
    s.src = "js/upload-ai-checks.js";
    s.onload = resolve;
    s.onerror = () => { icAiPromise = null; resolve(); }; // enhanceScan falls back to no change
    document.head.appendChild(s);
  });
  return icAiPromise;
}

function initIdCardPrint() {
  const $ = (id) => document.getElementById(id);
  if (!$("icPdfDrop")) return;
  const D = window.UploadSureDocs;
  let source = "pdf";
  let pdfBytes = null, pdfDoc = null, pageCanvas = null;
  const boxEditor = new IcBoxEditor($("icCanvas"), () => updateReady());
  const photo = { front: null, back: null };          // { src, editor }

  /* ---------- tabs ---------- */
  function setSource(s) {
    source = s;
    document.querySelectorAll("#icTabs button").forEach((b) => {
      const on = b.dataset.src === s;
      b.classList.toggle("on", on);
      b.setAttribute("aria-selected", on ? "true" : "false");
    });
    $("icPdfWrap").hidden = s !== "pdf";
    $("icPhotoWrap").hidden = s !== "photo";
    $("icEditor").hidden = s !== "pdf" || !pageCanvas;
    $("icEmpty").hidden = s === "pdf" && !!pageCanvas;
    updateReady();
  }
  document.querySelectorAll("#icTabs button").forEach((b) => b.addEventListener("click", () => setSource(b.dataset.src)));

  /* ---------- PDF ---------- */
  function defaultBoxes(type, cardW) {
    const W = pageCanvas.width, H = pageCanvas.height, h = cardW / IC_RATIO;
    const front = { key: "front", label: "FRONT", color: "#16a3c9" };
    const back = { key: "back", label: "BACK", color: "#d9822b" };
    if (type === "aadhaar") {
      // e-Aadhaar: the two sides sit next to each other in the lower part of the page.
      Object.assign(front, { x: W * 0.05, y: H * 0.64, w: cardW });
      Object.assign(back, { x: W * 0.95 - cardW, y: H * 0.64, w: cardW });
    } else {
      Object.assign(front, { x: (W - cardW) / 2, y: H * 0.1, w: cardW });
      Object.assign(back, { x: (W - cardW) / 2, y: H * 0.1 + h * 1.25, w: cardW });
    }
    return [front, back];
  }

  async function renderPage(n) {
    const page = await pdfDoc.getPage(n);
    const vp1 = page.getViewport({ scale: 1 });
    const scale = Math.min(IC_DPI / 72, 3600 / Math.max(vp1.width, vp1.height));
    const vp = page.getViewport({ scale });
    pageCanvas = document.createElement("canvas");
    pageCanvas.width = Math.round(vp.width); pageCanvas.height = Math.round(vp.height);
    const ctx = pageCanvas.getContext("2d");
    ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, pageCanvas.width, pageCanvas.height);
    await page.render({ canvasContext: ctx, viewport: vp }).promise;
    // A card's true width on this page (85.6 mm), whatever the page size.
    const cardW = pageCanvas.width * (85.6 / (vp1.width / 72 * 25.4));
    const boxes = defaultBoxes($("icType").value, cardW);
    boxes.forEach((b) => icSnap(pageCanvas, b));
    boxEditor.load(pageCanvas, boxes);
    $("icEditor").hidden = false;
    $("icEmpty").hidden = true;
    updateReady();
  }

  async function openPdf(password) {
    const status = $("icPdfStatus");
    if (!(await ensureLibs(["pdfjs"], status))) return;
    try {
      pdfDoc = await pdfjsLib.getDocument({ data: pdfBytes.slice(0), password: password || undefined }).promise;
    } catch (err) {
      if (err && err.name === "PasswordException") {
        $("icPwdRow").hidden = false;
        status.textContent = err.code === 2 ? "That password didn't work. Check the capital letters and the year." : "This PDF is password-protected. Enter its password below.";
        $("icPwd").focus();
        return;
      }
      status.textContent = "Couldn't open this PDF. Is it the e-Aadhaar, e-PAN or e-EPIC file?";
      return;
    }
    $("icPwdRow").hidden = true;
    status.textContent = "";
    const sel = $("icPage");
    sel.innerHTML = Array.from({ length: pdfDoc.numPages }, (_, i) => `<option value="${i + 1}">Page ${i + 1}</option>`).join("");
    $("icPageField").hidden = pdfDoc.numPages < 2;
    await renderPage(1);
  }

  bindDropZone($("icPdfDrop"), $("icPdfFile"), async (file) => {
    pdfBytes = new Uint8Array(await readFileAsArrayBuffer(file));
    $("icPwd").value = "";
    $("icPdfDrop").querySelector(".t").textContent = file.name;
    await openPdf();
  });
  $("icPwdGo").addEventListener("click", () => openPdf($("icPwd").value.trim()));
  $("icPwd").addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); openPdf($("icPwd").value.trim()); } });
  $("icPage").addEventListener("change", () => renderPage(+$("icPage").value));
  $("icType").addEventListener("change", () => { if (pageCanvas) renderPage(+$("icPage").value || 1); });

  /* ---------- photos ---------- */
  async function loadPhoto(side, file) {
    const img = await loadImageFromFile(file);
    const k = Math.min(1, 2400 / Math.max(img.naturalWidth, img.naturalHeight));
    const src = document.createElement("canvas");
    src.width = Math.round(img.naturalWidth * k); src.height = Math.round(img.naturalHeight * k);
    src.getContext("2d").drawImage(img, 0, 0, src.width, src.height);
    const inset = Math.min(src.width, src.height) * 0.03;
    const quad = D.detectDocumentQuad(src) ||
      [[inset, inset], [src.width - inset, inset], [src.width - inset, src.height - inset], [inset, src.height - inset]];
    const canvas = $(side === "front" ? "icFrontEdit" : "icBackEdit");
    const editor = photo[side] ? photo[side].editor : new D.CornerEditor(canvas);
    editor.load(src, quad);
    canvas.hidden = false;
    photo[side] = { src, editor };
    $(side === "front" ? "icFrontDrop" : "icBackDrop").querySelector(".t").textContent = side === "front" ? "Replace front" : "Replace back";
    updateReady();
  }
  bindDropZone($("icFrontDrop"), $("icFrontFile"), (f) => loadPhoto("front", f).catch(() => showToast("Could not read that photo")));
  bindDropZone($("icBackDrop"), $("icBackFile"), (f) => loadPhoto("back", f).catch(() => showToast("Could not read that photo")));

  /* ---------- output ---------- */
  async function cards() {
    if (source === "pdf") {
      if (!pageCanvas) return null;
      const [f, b] = boxEditor.boxes;
      return { front: icCrop(pageCanvas, f), back: icCrop(pageCanvas, b) };
    }
    if (!photo.front) return null;
    const scan = $("icEnhance").checked;
    if (scan) await icLoadEnhancer();
    const side = (p) => {
      if (!p) return null;
      let c = icFit(D.warpQuad(p.src, p.editor.quad, 1400, "id"));
      if (scan) c = icFit(D.enhanceScan(c, "color"));
      return c;
    };
    return { front: side(photo.front), back: side(photo.back) };
  }

  function updateReady() {
    const ready = source === "pdf" ? !!pageCanvas : !!photo.front;
    $("icMake").disabled = !ready;
    $("icHint").textContent = ready ? "" : source === "pdf" ? "Add your e-Aadhaar, e-PAN or e-EPIC PDF." : "Add a photo of the front (the back is optional).";
    $("icOut").classList.remove("show");
  }

  $("icMake").addEventListener("click", async () => {
    const btn = $("icMake");
    btn.disabled = true;
    btn.textContent = "Making…";
    try {
      const c = await cards();
      if (!c) return;
      const mode = $("icOutput").value;
      const base = ($("icType").value || "card");
      let files = [];
      if (mode === "a4-fold" || mode === "a4-cut") {
        const page = icA4(c.front, c.back, mode === "a4-fold" ? "fold" : "cut");
        const jpg = await canvasToBlob(page, "image/jpeg", 0.92);
        const pdf = await D.buildPdf([{ jpeg: jpg, width: page.width, height: page.height }], "fit");
        files = [{ name: `${base}_print_A4.pdf`, blob: pdf }];
      } else if (mode === "pvc-pdf") {
        const pages = [];
        for (const side of [c.front, c.back].filter(Boolean)) {
          pages.push({ jpeg: await canvasToBlob(side, "image/jpeg", 0.95), width: side.width, height: side.height });
        }
        files = [{ name: `${base}_PVC_85.6x54mm.pdf`, blob: await D.buildPdf(pages, { w: IC_PT(85.6), h: IC_PT(54) }) }];
      } else {
        for (const [side, cv] of [["front", c.front], ["back", c.back]]) {
          if (cv) files.push({ name: `${base}_${side}_PVC.jpg`, blob: await setImageDpi(await canvasToBlob(cv, "image/jpeg", 0.95), IC_DPI) });
        }
      }
      const out = $("icOut");
      const thumbs = [c.front, c.back].filter(Boolean).map((cv) => `<img src="${cv.toDataURL("image/jpeg", 0.8)}" alt="">`).join("");
      out.innerHTML = `
        <div class="ic-thumbs">${thumbs}</div>
        <p class="ic-note">${mode.startsWith("a4") ? "Print on A4 at <b>100% / Actual size</b> (not “Fit to page”) so the card comes out at its true size, 85.6 × 54 mm." : "Card size 85.6 × 54 mm at 300 DPI — the size PVC card printers and print shops use."}</p>
        <div class="act-row">
          <button class="btn primary dl">${files.length > 1 ? "Download both (ZIP)" : "Download"}</button>
          <span class="note-inline">${files.map((f) => f.name).join(", ")}</span>
        </div>`;
      out.classList.add("show");
      out.querySelector(".dl").onclick = () => {
        downloadAll(files, `${base}_PVC.zip`);
        if (typeof gtag === "function") gtag("event", "id_card_print", { type: base, output: mode, source });
      };
    } catch (e) {
      showToast("Something went wrong: " + e.message);
    } finally {
      btn.disabled = false;
      btn.textContent = "Make print file";
    }
  });

  setSource("pdf");
}
