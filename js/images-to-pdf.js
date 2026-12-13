/*
  images-to-pdf.js
  ------------------
  Merges selected images into one PDF via jsPDF. Reuses the shared
  drag-reorder helper from utils.js.

  Optional "Max PDF size": portals often cap a document PDF at 100–500 KB.
  With a limit set, every page image is re-encoded as JPEG and we search
  for the best result that fits:
    - try image sizes from large to small (longest side in px),
    - at each size, binary-search one JPEG quality for all pages,
    - prefer the largest size that still allows decent quality (>= 0.55),
    - build the real PDF and check its actual size (jsPDF adds a little
      per page); if it is over, tighten the budget and try again.
  Page layout (A4, margins) never changes; only the embedded images do.
*/

const I2P_SIDES = [2400, 2000, 1700, 1400, 1200, 1000, 850, 700, 600, 500, 420, 350, 300];
const I2P_MIN_GOOD_QUALITY = 0.55;
const I2P_MIN_QUALITY = 0.3;

/* Draws `image` with its longest side at most maxSide, on white (JPEG has
   no transparency; without the fill, transparent PNG areas turn black). */
function i2pScaledCanvas(image, maxSide) {
  const k = Math.min(1, maxSide / Math.max(image.width, image.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(image.width * k));
  canvas.height = Math.max(1, Math.round(image.height * k));
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
  return canvas;
}

async function i2pEncodeAll(canvases, quality) {
  const blobs = await Promise.all(canvases.map((c) => canvasToBlob(c, "image/jpeg", quality)));
  const bytes = await Promise.all(blobs.map(async (b) => new Uint8Array(await b.arrayBuffer())));
  return { bytes, total: bytes.reduce((s, b) => s + b.length, 0) };
}

/* Finds JPEG pages whose total size fits `budget` bytes.
   Returns { pages: [{bytes, width, height}], side, quality, fits }. */
async function i2pFitPages(images, budget, onStep) {
  const largest = Math.max(...images.map((im) => Math.max(im.width, im.height)));
  const sides = [largest, ...I2P_SIDES.filter((s) => s < largest)];
  let fallback = null;

  for (let si = 0; si < sides.length; si++) {
    let side = sides[si];
    onStep && onStep(si / sides.length);
    let canvases = images.map((im) => i2pScaledCanvas(im, side));
    const isLast = si === sides.length - 1;
    const floor = isLast ? I2P_MIN_QUALITY : I2P_MIN_GOOD_QUALITY;

    let atFloor = await i2pEncodeAll(canvases, floor);
    if (atFloor.total > budget) {
      fallback = { canvases, enc: atFloor, side, quality: floor };
      continue; // too big even at the lowest quality we accept here: go smaller
    }
    // The step from the previous (too big) size may be coarse: bisect for
    // the largest size that still fits at the floor quality.
    if (si > 0) {
      let lo = side, hi = sides[si - 1];
      for (let i = 0; i < 4 && hi - lo > 40; i++) {
        const mid = Math.round((lo + hi) / 2);
        const midCanvases = images.map((im) => i2pScaledCanvas(im, mid));
        const enc = await i2pEncodeAll(midCanvases, floor);
        if (enc.total <= budget) { lo = mid; side = mid; canvases = midCanvases; atFloor = enc; } else hi = mid;
      }
    }
    // Then the highest quality that still fits at that size.
    let lo = floor, hi = 0.92, best = { enc: atFloor, quality: floor };
    const top = await i2pEncodeAll(canvases, hi);
    if (top.total <= budget) best = { enc: top, quality: hi };
    else {
      for (let i = 0; i < 6; i++) {
        const q = (lo + hi) / 2;
        const enc = await i2pEncodeAll(canvases, q);
        if (enc.total <= budget) { best = { enc, quality: q }; lo = q; } else hi = q;
      }
    }
    return { pages: i2pPages(canvases, best.enc, images), side, quality: best.quality, fits: true };
  }
  // Nothing fits: return the smallest we made.
  return { pages: i2pPages(fallback.canvases, fallback.enc, images), side: fallback.side, quality: fallback.quality, fits: false };
}

// `natural`: points per pixel that keep the ORIGINAL image's size (1 px = 1 pt)
// even after it was downscaled for a KB limit.
function i2pPages(canvases, enc, images) {
  return canvases.map((c, i) => ({ bytes: enc.bytes[i], width: c.width, height: c.height, natural: images[i].width / c.width }));
}

function i2pBuildPdf(pages, pageFit) {
  const { jsPDF } = window.jspdf;
  const pdfDoc = new jsPDF({ unit: "pt", format: "a4", compress: true });
  const pageWidth = pdfDoc.internal.pageSize.getWidth();
  const pageHeight = pdfDoc.internal.pageSize.getHeight();
  const margin = 24;

  pages.forEach((p, i) => {
    let drawWidth, drawHeight;
    if (pageFit === "fit") {
      const scale = Math.min((pageWidth - 2 * margin) / p.width, (pageHeight - 2 * margin) / p.height);
      drawWidth = p.width * scale;
      drawHeight = p.height * scale;
    } else {
      // "Tight": natural size (1 px = 1 pt), only shrunk to fit the page.
      const scale = Math.min((pageWidth - 2 * margin) / p.width, (pageHeight - 2 * margin) / p.height, p.natural);
      drawWidth = p.width * scale;
      drawHeight = p.height * scale;
    }
    if (i > 0) pdfDoc.addPage();
    pdfDoc.addImage(p.bytes, "JPEG", (pageWidth - drawWidth) / 2, (pageHeight - drawHeight) / 2, drawWidth, drawHeight, undefined, "NONE");
  });
  return pdfDoc.output("blob");
}

function initImagesToPdfTool() {
  let pageFit = "fit";
  let selectedFiles = [];

  document.querySelectorAll("#pdfSeg button").forEach((button) => {
    button.onclick = () => {
      document.querySelectorAll("#pdfSeg button").forEach((b) => b.classList.remove("on"));
      button.classList.add("on");
      pageFit = button.dataset.fit;
    };
  });

  const listEl = document.getElementById("pList");
  function renderList() {
    listEl.innerHTML = "";
    selectedFiles.forEach((file) => {
      const row = createReorderableRow(file.name, () => {
        selectedFiles = selectedFiles.filter((f) => f !== file);
        renderList();
      });
      listEl.appendChild(row);
    });
  }
  enableDragReorder(listEl, () => selectedFiles, (arr) => selectedFiles = arr, renderList);

  bindDropZone(document.getElementById("pDrop"), document.getElementById("pFile"), (files) => {
    selectedFiles = selectedFiles.concat(Array.from(files));
    renderList();
  });

  document.getElementById("pMake").onclick = async () => {
    const outputEl = document.getElementById("pOut");
    const progressEl = document.getElementById("pProg");
    const makeBtn = document.getElementById("pMake");
    const maxKB = +document.getElementById("pMaxKB").value || 0;

    if (!selectedFiles.length) {
      outputEl.className = "tool-out err";
      outputEl.textContent = "Choose one or more images first.";
      return;
    }
    if (!(await ensureLibs(["jspdf"], outputEl))) return;

    outputEl.className = "tool-out";
    outputEl.textContent = maxKB ? `Fitting the PDF under ${maxKB} KB…` : "Building PDF…";
    makeBtn.disabled = true;
    try {
      const images = [];
      for (let i = 0; i < selectedFiles.length; i++) {
        setProgress(progressEl, Math.round((i / selectedFiles.length) * (maxKB ? 30 : 90)));
        images.push(await loadImageFromFile(selectedFiles[i]));
      }

      let blob, note = "", fits = true;
      if (!maxKB) {
        const canvases = images.map((im) => i2pScaledCanvas(im, Math.max(im.width, im.height)));
        const enc = await i2pEncodeAll(canvases, 0.9);
        blob = i2pBuildPdf(i2pPages(canvases, enc, images), pageFit);
      } else {
        // Portals may count 1 KB as 1000 bytes: aim a little under maxKB * 1000.
        const limit = maxKB * 1000 * 0.97;
        let overhead = 1500 + 700 * images.length;
        let result;
        for (let attempt = 0; attempt < 3; attempt++) {
          result = await i2pFitPages(images, Math.max(1000, limit - overhead),
            (f) => setProgress(progressEl, 30 + Math.round(f * 60)));
          blob = i2pBuildPdf(result.pages, pageFit);
          if (blob.size <= limit || !result.fits) break;
          overhead += blob.size - limit + 500; // jsPDF used more than estimated
        }
        fits = result.fits && blob.size <= maxKB * 1000;
        note = ` · images up to ${result.side}px, quality ${Math.round(result.quality * 100)}%`;
      }

      setProgress(progressEl, 100);
      const sizeKB = formatKilobytes(blob.size);
      outputEl.className = fits ? "tool-out ok" : "tool-out err";
      outputEl.innerHTML = fits
        ? `PDF ready — ${selectedFiles.length} page(s), ${sizeKB} KB${maxKB ? ` (limit ${maxKB} KB)` : ""}${note}. `
        : `Smallest possible is ${sizeKB} KB, still over ${maxKB} KB. Try fewer pages, crop the images, or a higher limit.${note}. `;
      const downloadBtn = document.createElement("button");
      downloadBtn.className = "btn sm";
      downloadBtn.textContent = "Download PDF";
      downloadBtn.onclick = () => triggerDownload(blob, maxKB ? `documents_${maxKB}kb.pdf` : "documents.pdf");
      outputEl.appendChild(document.createElement("br"));
      outputEl.appendChild(downloadBtn);
    } catch (error) {
      outputEl.className = "tool-out err";
      outputEl.textContent = "Could not build the PDF.";
    } finally {
      makeBtn.disabled = false;
    }
  };
}
