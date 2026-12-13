/*
  redact-tool.js
  ---------------
  "Hide details" tool (pdf-tools.html #t-redact): black or white boxes
  over parts of a photo or PDF, e.g. the first 8 digits of an Aadhaar
  number, a phone number or an address.

  Real redaction, not a cover-up: every page is flattened into a new
  image with the boxes burned in, so the hidden text cannot be
  selected, copied or recovered from the output file. The trade-off
  is that text in a redacted PDF is no longer selectable.

  Images keep their format (JPG stays JPG, everything else -> PNG).
  PDFs are rebuilt page by page at their original page size.
  Depends on: utils.js (loadLib, ensureLibs, triggerDownload...).
*/

function initRedactTool() {
  const card = document.getElementById("t-redact");
  if (!card) return;

  const canvas = document.getElementById("rdCanvas");
  const ctx = canvas.getContext("2d");
  const editor = document.getElementById("rdEditor");
  const pageLabel = document.getElementById("rdPageLabel");
  const prevBtn = document.getElementById("rdPrev");
  const nextBtn = document.getElementById("rdNext");
  const outputEl = document.getElementById("rdOut");
  const progressEl = document.getElementById("rdProg");

  const RENDER_SCALE = 2; // PDF render scale for editing and export (~144 dpi)

  let source = null;      // { kind: "image"|"pdf", file, image?, pdf?, pageCount }
  let pageIndex = 0;
  let pageCanvas = null;  // the current page, full resolution, without boxes
  let boxes = [];         // per page: [{x,y,w,h}] in page-canvas pixels
  let fillColor = "#000000";
  let drag = null;        // box being drawn

  card.querySelectorAll("#rdColorSeg button").forEach((b) => {
    b.onclick = () => {
      card.querySelectorAll("#rdColorSeg button").forEach((x) => x.classList.remove("on"));
      b.classList.add("on");
      fillColor = b.dataset.color;
      draw();
    };
  });

  /* ---------- loading ---------- */
  bindDropZone(document.getElementById("rdDrop"), document.getElementById("rdFile"), async (file) => {
    outputEl.className = "tool-out";
    outputEl.textContent = "";
    try {
      const isPdf = file.type === "application/pdf" || /\.pdf$/i.test(file.name);
      if (isPdf) {
        if (!(await ensureLibs(["pdfjs"], outputEl))) return;
        outputEl.textContent = "Opening PDF…";
        const pdf = await pdfjsLib.getDocument({ data: await readFileAsArrayBuffer(file) }).promise;
        source = { kind: "pdf", file, pdf, pageCount: pdf.numPages };
      } else {
        const image = await loadImageFromFile(file);
        source = { kind: "image", file, image, pageCount: 1 };
      }
      boxes = Array.from({ length: source.pageCount }, () => []);
      editor.style.display = "block";
      await showPage(0);
      outputEl.textContent = "Drag over anything you want to hide.";
    } catch (e) {
      console.error("Redact: could not open file", e);
      outputEl.className = "tool-out err";
      outputEl.textContent = "Could not open that file. If it's a PDF, it may be password-protected.";
    }
  });

  async function renderPage(i) {
    if (source.kind === "image") {
      const c = document.createElement("canvas");
      c.width = source.image.naturalWidth || source.image.width;
      c.height = source.image.naturalHeight || source.image.height;
      c.getContext("2d").drawImage(source.image, 0, 0);
      return c;
    }
    const page = await source.pdf.getPage(i + 1);
    const viewport = page.getViewport({ scale: RENDER_SCALE });
    const c = document.createElement("canvas");
    c.width = Math.round(viewport.width);
    c.height = Math.round(viewport.height);
    const cctx = c.getContext("2d");
    cctx.fillStyle = "#fff";
    cctx.fillRect(0, 0, c.width, c.height);
    await page.render({ canvasContext: cctx, viewport }).promise;
    return c;
  }

  async function showPage(i) {
    pageIndex = i;
    pageCanvas = await renderPage(i);
    canvas.width = pageCanvas.width;
    canvas.height = pageCanvas.height;
    pageLabel.textContent = source.pageCount > 1 ? `Page ${i + 1} of ${source.pageCount}` : "";
    prevBtn.style.display = nextBtn.style.display = source.pageCount > 1 ? "" : "none";
    prevBtn.disabled = i === 0;
    nextBtn.disabled = i === source.pageCount - 1;
    draw();
  }

  prevBtn.onclick = () => { if (source && pageIndex > 0) showPage(pageIndex - 1); };
  nextBtn.onclick = () => { if (source && pageIndex < source.pageCount - 1) showPage(pageIndex + 1); };

  function paintBoxes(targetCtx, list, color) {
    targetCtx.fillStyle = color;
    list.forEach((b) => targetCtx.fillRect(b.x, b.y, b.w, b.h));
  }

  function draw() {
    if (!pageCanvas) return;
    ctx.drawImage(pageCanvas, 0, 0);
    paintBoxes(ctx, boxes[pageIndex], fillColor);
    if (drag) {
      ctx.save();
      ctx.fillStyle = fillColor === "#000000" ? "rgba(0,0,0,.55)" : "rgba(255,255,255,.75)";
      ctx.strokeStyle = "#E5484D";
      ctx.lineWidth = Math.max(2, canvas.width / 400);
      const r = normalise(drag);
      ctx.fillRect(r.x, r.y, r.w, r.h);
      ctx.strokeRect(r.x, r.y, r.w, r.h);
      ctx.restore();
    }
    const total = boxes.reduce((s, b) => s + b.length, 0);
    document.getElementById("rdCount").textContent = total ? `${total} area(s) hidden` : "";
  }

  /* ---------- drawing boxes (mouse, pen and touch) ---------- */
  function toCanvas(e) {
    const r = canvas.getBoundingClientRect();
    return {
      x: Math.max(0, Math.min(canvas.width, (e.clientX - r.left) * (canvas.width / r.width))),
      y: Math.max(0, Math.min(canvas.height, (e.clientY - r.top) * (canvas.height / r.height))),
    };
  }
  function normalise(d) {
    return { x: Math.min(d.x0, d.x1), y: Math.min(d.y0, d.y1), w: Math.abs(d.x1 - d.x0), h: Math.abs(d.y1 - d.y0) };
  }

  canvas.addEventListener("pointerdown", (e) => {
    if (!pageCanvas) return;
    e.preventDefault();
    try { canvas.setPointerCapture(e.pointerId); } catch (err) { /* keep drawing without capture */ }
    const p = toCanvas(e);
    drag = { x0: p.x, y0: p.y, x1: p.x, y1: p.y };
  });
  canvas.addEventListener("pointermove", (e) => {
    if (!drag) return;
    const p = toCanvas(e);
    drag.x1 = p.x; drag.y1 = p.y;
    draw();
  });
  const finish = () => {
    if (!drag) return;
    const r = normalise(drag);
    drag = null;
    // Ignore taps and accidental slivers.
    if (r.w >= 4 && r.h >= 4) boxes[pageIndex].push(r);
    draw();
  };
  canvas.addEventListener("pointerup", finish);
  canvas.addEventListener("pointercancel", () => { drag = null; draw(); });

  document.getElementById("rdUndo").onclick = () => { if (boxes[pageIndex]) { boxes[pageIndex].pop(); draw(); } };
  document.getElementById("rdClear").onclick = () => { if (boxes[pageIndex]) { boxes[pageIndex] = []; draw(); } };

  /* ---------- export ---------- */
  document.getElementById("rdApply").onclick = async () => {
    if (!source) { outputEl.className = "tool-out err"; outputEl.textContent = "Choose a photo or PDF first."; return; }
    const total = boxes.reduce((s, b) => s + b.length, 0);
    if (!total) { outputEl.className = "tool-out err"; outputEl.textContent = "Drag over at least one area to hide first."; return; }

    outputEl.className = "tool-out";
    outputEl.textContent = "Flattening…";
    try {
      const base = source.file.name.replace(/\.\w+$/, "") || "document";
      if (source.kind === "image") {
        const out = await renderPage(0);
        paintBoxes(out.getContext("2d"), boxes[0], fillColor);
        const isJpeg = /jpe?g/i.test(source.file.type) || /\.jpe?g$/i.test(source.file.name);
        const type = isJpeg ? "image/jpeg" : "image/png";
        const blob = await canvasToBlob(out, type, 0.92);
        showResult(blob, `${base}-redacted.${isJpeg ? "jpg" : "png"}`);
        return;
      }

      if (!(await ensureLibs(["jspdf"], outputEl))) return;
      const { jsPDF } = window.jspdf;
      let doc = null;
      for (let i = 0; i < source.pageCount; i++) {
        setProgress(progressEl, Math.round((i / source.pageCount) * 100));
        outputEl.textContent = `Flattening page ${i + 1} of ${source.pageCount}…`;
        const page = await source.pdf.getPage(i + 1);
        const vp = page.getViewport({ scale: 1 }); // PDF points
        const c = await renderPage(i);
        paintBoxes(c.getContext("2d"), boxes[i], fillColor);
        const dataUrl = c.toDataURL("image/jpeg", 0.9);
        const orientation = vp.width > vp.height ? "l" : "p";
        if (!doc) doc = new jsPDF({ unit: "pt", format: [vp.width, vp.height], orientation, compress: true });
        else doc.addPage([vp.width, vp.height], orientation);
        doc.addImage(dataUrl, "JPEG", 0, 0, vp.width, vp.height);
      }
      setProgress(progressEl, 100);
      showResult(doc.output("blob"), `${base}-redacted.pdf`);
    } catch (e) {
      console.error("Redact: export failed", e);
      outputEl.className = "tool-out err";
      outputEl.textContent = "Could not save the redacted file.";
    }
  };

  function showResult(blob, name) {
    outputEl.className = "tool-out ok";
    outputEl.innerHTML = `Done: ${boxes.reduce((s, b) => s + b.length, 0)} area(s) permanently hidden, ${formatKilobytes(blob.size)} KB. `;
    const btn = document.createElement("button");
    btn.className = "btn primary sm";
    btn.textContent = "Download";
    btn.onclick = () => triggerDownload(blob, name);
    outputEl.appendChild(document.createElement("br"));
    outputEl.appendChild(btn);
  }
}
