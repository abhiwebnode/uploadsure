/*
  print-sheet.js
  --------------
  "Passport photo print sheet": one photo, repeated at its true printed
  size (3.5×4.5 cm, 2×2 in, …) on a 4×6 in, 5×7 in or A4 page, ready to
  print at a photo shop or at home and cut out.

  Everything is in millimetres and rendered at 300 DPI, so a 3.5×4.5 cm
  photo is 413×531 pixels on a 1200×1800 (4×6 in) sheet. The JPG gets
  300 DPI written into it (setImageDpi) so photo labs print it at size;
  the PDF page is the exact paper size, so "Actual size / 100%" printing
  gives the right photo size on a home printer.

  Layout: the paper is tried upright and turned; whichever fits more
  photos wins (upright on a tie). Photos are never rotated. A 2 mm gap
  is left between photos for cutting, with optional thin grey cut lines.

  Depends on: utils.js (loadImageFromFile, bindDropZone, triggerDownload,
  setImageDpi, ensureLibs, showToast).
*/

const PS_DPI = 300;
const PS_GAP = 2; // mm between photos

const PS_PHOTOS = {
  india:  { label: "India passport, visa, forms — 3.5×4.5 cm", w: 35, h: 45, tag: "3.5x4.5cm" },
  us:     { label: "US passport & visa — 2×2 inch",           w: 50.8, h: 50.8, tag: "2x2in" },
  pan:    { label: "PAN card, ID cards — 2.5×3.5 cm",          w: 25, h: 35, tag: "2.5x3.5cm" },
  stamp:  { label: "Stamp size — 2×2.5 cm",                    w: 20, h: 25, tag: "2x2.5cm" },
  canada: { label: "Canada passport — 5×7 cm",                 w: 50, h: 70, tag: "5x7cm" },
  custom: { label: "Custom size", w: 35, h: 45, tag: "" },
};

const PS_PAPERS = {
  "4x6": { label: "4×6 inch photo paper", w: 101.6, h: 152.4, margin: 3, photo: true },
  "5x7": { label: "5×7 inch photo paper", w: 127, h: 177.8, margin: 3, photo: true },
  a4:    { label: "A4 paper",             w: 210, h: 297, margin: 6 },
};

const mmToPx = (mm) => Math.round((mm / 25.4) * PS_DPI);

/* How many w×h photos fit on the paper, and where.
   Normal layout: margin round the page and a 2 mm cutting gap. On photo
   paper (printed borderless by shops) an edge-to-edge layout is used
   instead when it fits far more (over 1.5×) — e.g. six 2×2 inch photos on a 4×6 print
   instead of two; neighbours then share one cut line. */
function psLayout(paper, w, h, wanted) {
  const fit = (pw, ph, margin, gap) => {
    const eps = 0.01;
    const cols = Math.max(0, Math.floor((pw - 2 * margin + gap + eps) / (w + gap)));
    const rows = Math.max(0, Math.floor((ph - 2 * margin + gap + eps) / (h + gap)));
    return { pw, ph, cols, rows, gap, max: cols * rows };
  };
  const best = (margin, gap) => {
    const upright = fit(paper.w, paper.h, margin, gap);
    const turned = fit(paper.h, paper.w, margin, gap);
    return turned.max > upright.max ? { ...turned, turned: true } : { ...upright, turned: false };
  };
  let L = best(paper.margin, PS_GAP);
  let edge = false;
  if (paper.photo) {
    const tight = best(0, 0);
    if (tight.max > L.max * 1.5) { L = tight; edge = true; }
  }
  const count = wanted ? Math.min(wanted, L.max) : L.max;
  // Centre the grid that is actually used (a partly filled last row
  // stays left-aligned so the cuts line up).
  const usedRows = L.cols ? Math.ceil(count / L.cols) : 0;
  const usedCols = Math.min(L.cols, count);
  const gridW = usedCols * w + Math.max(0, usedCols - 1) * L.gap;
  const gridH = usedRows * h + Math.max(0, usedRows - 1) * L.gap;
  const x0 = (L.pw - gridW) / 2, y0 = (L.ph - gridH) / 2;
  const slots = [];
  for (let i = 0; i < count; i++) {
    const c = i % L.cols, r = Math.floor(i / L.cols);
    slots.push({ x: x0 + c * (w + L.gap), y: y0 + r * (h + L.gap) });
  }
  return { pageW: L.pw, pageH: L.ph, max: L.max, count, slots, turned: L.turned, edge };
}

/* The photo cropped to w×h mm at `dpi`, with zoom and position. */
function psCropPhoto(image, w, h, zoom, offX, offY, dpi = PS_DPI) {
  const pxW = Math.max(1, Math.round((w / 25.4) * dpi));
  const pxH = Math.max(1, Math.round((h / 25.4) * dpi));
  const c = document.createElement("canvas");
  c.width = pxW; c.height = pxH;
  const ctx = c.getContext("2d");
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, pxW, pxH);
  const scale = Math.max(pxW / image.width, pxH / image.height) * zoom;
  const cw = pxW / scale, ch = pxH / scale;
  // offX/offY in −1…1: how far towards each edge the crop window moves.
  const sx = (image.width - cw) / 2 + offX * Math.abs(image.width - cw) / 2;
  const sy = (image.height - ch) / 2 + offY * Math.abs(image.height - ch) / 2;
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(image, sx, sy, cw, ch, 0, 0, pxW, pxH);
  return c;
}

/* The whole sheet at `dpi`. */
function psRenderSheet(photoCanvas, layout, w, h, cutLines, dpi = PS_DPI) {
  const px = (mm) => Math.round((mm / 25.4) * dpi);
  const c = document.createElement("canvas");
  c.width = px(layout.pageW); c.height = px(layout.pageH);
  const ctx = c.getContext("2d");
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, c.width, c.height);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  const pw = px(w), ph = px(h);
  for (const s of layout.slots) ctx.drawImage(photoCanvas, px(s.x), px(s.y), pw, ph);
  if (cutLines) {
    ctx.strokeStyle = "#b8b8b8";
    ctx.lineWidth = Math.max(1, Math.round(dpi / 300));
    const half = ctx.lineWidth / 2;
    const out = layout.edge ? -half : half + 1; // edge to edge: draw on the photo's own edge
    for (const s of layout.slots) ctx.strokeRect(px(s.x) - out, px(s.y) - out, pw + 2 * out, ph + 2 * out);
  }
  return c;
}

function initPrintSheet() {
  const $ = (id) => document.getElementById(id);
  const drop = $("psDrop"), input = $("psFile"), preview = $("psPreview"), out = $("psOut");
  if (!drop || !input) return;

  let image = null, fileBase = "photo";

  const read = () => {
    const key = $("psSize").value;
    const p = PS_PHOTOS[key] || PS_PHOTOS.india;
    const custom = key === "custom";
    const cw = Math.min(150, Math.max(10, +$("psW").value || 35));
    const ch = Math.min(150, Math.max(10, +$("psH").value || 45));
    const paper = PS_PAPERS[$("psPaper").value] || PS_PAPERS["4x6"];
    const wanted = Math.max(0, Math.round(+$("psCount").value || 0));
    return {
      w: custom ? cw : p.w, h: custom ? ch : p.h,
      tag: custom ? `${+(cw / 10).toFixed(2)}x${+(ch / 10).toFixed(2)}cm` : p.tag,
      paperKey: $("psPaper").value, paper, wanted,
      zoom: 1 + (+$("psZoom").value || 0) / 100,
      // Slider right = face moves right / up (the crop window moves the other way).
      offX: -(+$("psX").value || 0) / 100,
      offY: (+$("psY").value || 0) / 100,
      cut: $("psCut").checked,
    };
  };

  const render = () => {
    const o = read();
    $("psCustom").hidden = $("psSize").value !== "custom";
    out.classList.remove("show");
    const layout = psLayout(o.paper, o.w, o.h, o.wanted);
    $("psCount").max = String(layout.max || 1);
    $("psCount").placeholder = `All (${layout.max})`;
    $("psSummary").textContent = layout.max
      ? `${layout.count} photo${layout.count === 1 ? "" : "s"} of ${+(o.w / 10).toFixed(2)}×${+(o.h / 10).toFixed(2)} cm on ${o.paper.label}${layout.turned ? " (turned sideways)" : ""}${layout.edge ? ", edge to edge" : ""} · ${mmToPx(o.w)}×${mmToPx(o.h)} px each at 300 DPI`
      : "This photo is too big for that paper — pick a bigger paper.";
    $("psMake").disabled = !image || !layout.count;
    if (!image) return;
    const previewDpi = 60;
    const photo = psCropPhoto(image, o.w, o.h, o.zoom, o.offX, o.offY, previewDpi * 2);
    const sheet = psRenderSheet(photo, layout, o.w, o.h, o.cut, previewDpi);
    preview.width = sheet.width; preview.height = sheet.height;
    preview.getContext("2d").drawImage(sheet, 0, 0);
    preview.hidden = false;
    $("psEmpty").hidden = true;
  };

  const handle = async (file) => {
    drop.querySelector(".t").textContent = "Loading…";
    try {
      image = await loadImageFromFile(file);
      fileBase = (file.name || "photo").replace(/\.[^.]+$/, "").replace(/[^\w-]+/g, "_").slice(0, 40) || "photo";
      drop.querySelector(".t").textContent = "Replace photo";
      $("psAdjust").hidden = false;
      render();
    } catch (e) {
      drop.querySelector(".t").textContent = "Drop your photo here";
      showToast("Could not read that file — try a JPG or PNG");
    }
  };
  bindDropZone(drop, input, handle);

  ["psSize", "psPaper", "psCount", "psW", "psH", "psZoom", "psX", "psY", "psCut"].forEach((id) => {
    $(id).addEventListener("input", render);
    $(id).addEventListener("change", render);
  });
  $("psReset").addEventListener("click", () => {
    $("psZoom").value = 0; $("psX").value = 0; $("psY").value = 0;
    render();
  });

  $("psMake").addEventListener("click", async () => {
    if (!image) return;
    const o = read();
    const layout = psLayout(o.paper, o.w, o.h, o.wanted);
    if (!layout.count) return;
    const btn = $("psMake");
    btn.disabled = true;
    btn.textContent = "Making…";
    try {
      const photo = psCropPhoto(image, o.w, o.h, o.zoom, o.offX, o.offY);
      const sheet = psRenderSheet(photo, layout, o.w, o.h, o.cut);
      const raw = await new Promise((res) => sheet.toBlob(res, "image/jpeg", 0.95));
      const jpg = await setImageDpi(raw, PS_DPI);
      const name = `${fileBase}_${layout.count}x_${o.tag}_on_${o.paperKey}`;
      out.innerHTML = `
        <p class="ps-ready"><b>Sheet ready</b> — ${layout.count} photos, ${sheet.width}×${sheet.height} px at 300 DPI (${(jpg.size / 1024).toFixed(0)} KB).</p>
        <div class="act-row">
          <button class="btn primary ps-dl-jpg">Download JPG</button>
          <button class="btn ps-dl-pdf">Download PDF</button>
        </div>
        <p class="note-inline">JPG for a photo shop or phone printing app (order a ${o.paper.label.replace(" photo paper", "").replace(" paper", "")} print). PDF for printing at home: choose <b>Actual size</b> or <b>100%</b>, not "Fit to page".${layout.edge ? " The photos go right to the edge, so ask the shop to print <b>without cropping or borders</b>." : ""}</p>`;
      out.classList.add("show");
      out.querySelector(".ps-dl-jpg").onclick = () => {
        triggerDownload(jpg, name + ".jpg");
        showToast("Downloaded — print at actual size");
        if (typeof gtag === "function") gtag("event", "print_sheet_download", { format: "jpg", size: o.tag, paper: o.paperKey });
      };
      out.querySelector(".ps-dl-pdf").onclick = async (ev) => {
        const b = ev.currentTarget;
        if (!(await ensureLibs(["jspdf"]))) return;
        b.disabled = true;
        try {
          const { jsPDF } = window.jspdf;
          const pdf = new jsPDF({ unit: "mm", format: [layout.pageW, layout.pageH],
            orientation: layout.pageW > layout.pageH ? "landscape" : "portrait", compress: true });
          pdf.addImage(new Uint8Array(await jpg.arrayBuffer()), "JPEG", 0, 0, layout.pageW, layout.pageH, undefined, "NONE");
          triggerDownload(pdf.output("blob"), name + ".pdf");
          showToast("Downloaded — print at Actual size / 100%");
          if (typeof gtag === "function") gtag("event", "print_sheet_download", { format: "pdf", size: o.tag, paper: o.paperKey });
        } finally {
          b.disabled = false;
        }
      };
    } catch (e) {
      showToast("Something went wrong: " + e.message);
    } finally {
      btn.disabled = false;
      btn.textContent = "Make print sheet";
    }
  });

  render();
}
