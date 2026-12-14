/*
  image-basic-tools.js
  ----------------------
  Compress, Resize, and Convert. All three are batch-capable and
  hand the actual pixel work to the worker (js/image-worker.js) via
  worker-client.js, so a batch of many images doesn't freeze the tab
  on a low-end phone. The main thread here just orchestrates:
  decode the file, hand a bitmap to the worker, wire up the result.
*/

function initCompressTool() {
  const dropZone = document.getElementById("cDrop");
  const fileInput = document.getElementById("cFile");
  const progressEl = document.getElementById("cProg");
  const listEl = document.getElementById("cList");
  const outputEl = document.getElementById("cOut");

  // ?kb=50 (from SureAI: "photo under 50 KB") fills in the limit.
  const askedKB = +new URLSearchParams(location.search).get("kb");
  if (askedKB >= 5 && askedKB <= 5000) document.getElementById("cKB").value = Math.round(askedKB);

  bindDropZone(dropZone, fileInput, (files) => {
    outputEl.className = "tool-out";
    outputEl.textContent = "";
    const maxKilobytes = +document.getElementById("cKB").value || 50;

    processFilesInBatch(files, progressEl, listEl, async (file) => {
      const image = await loadImageFromFile(file);
      const bitmap = await createImageBitmap(image);
      const { blob } = await workerCompressUnderSize(bitmap, "image/jpeg", maxKilobytes);
      return {
        blob,
        name: file.name.replace(/\.\w+$/, "") + `_${maxKilobytes}kb.jpg`,
        label: `${formatKilobytes(blob.size)} KB`,
      };
    }, (results) => {
      if (!results.length) {
        outputEl.className = "tool-out err";
        outputEl.textContent = "Could not process those images.";
        return;
      }
      outputEl.className = "tool-out ok";
      outputEl.innerHTML = `${results.length} image(s) compressed. `;
      const downloadAllBtn = document.createElement("button");
      downloadAllBtn.className = "btn sm";
      downloadAllBtn.style.marginLeft = "6px";
      downloadAllBtn.textContent = results.length > 1 ? "Download all (ZIP)" : "Download";
      downloadAllBtn.onclick = () => {
        downloadAll(results, "uploadsure-images.zip");
      };
      outputEl.appendChild(downloadAllBtn);
    });
  });
}

/* Units → pixels. cm/mm/inch sizes need a DPI (dots per inch). */
const RESIZE_UNITS = { px: null, cm: 2.54, mm: 25.4, in: 1 };

function resizeToPixels(value, unit, dpi) {
  const perInch = RESIZE_UNITS[unit];
  return perInch ? Math.max(1, Math.round((value / perInch) * dpi)) : Math.max(1, Math.round(value));
}

function initResizeTool() {
  const dropZone = document.getElementById("rDrop");
  const fileInput = document.getElementById("rFile");
  const progressEl = document.getElementById("rProg");
  const listEl = document.getElementById("rList");
  const outputEl = document.getElementById("rOut");
  const $ = (id) => document.getElementById(id);
  const unitEl = $("rUnit"), wEl = $("rW"), hEl = $("rH"), dpiEl = $("rDpi");
  let lastUnit = unitEl.value;

  const read = () => {
    const unit = unitEl.value;
    const dpi = Math.min(1200, Math.max(50, Math.round(+dpiEl.value || 300)));
    const minKB = +$("rMinKB").value || 0;
    const maxKB = +$("rMaxKB").value || 0;
    return {
      unit, dpi, minKB, maxKB,
      w: +wEl.value, h: +hEl.value,
      pxW: Math.min(10000, resizeToPixels(+wEl.value || 0, unit, dpi)),
      pxH: Math.min(10000, resizeToPixels(+hEl.value || 0, unit, dpi)),
    };
  };

  const summarize = () => {
    const o = read();
    const physical = o.unit !== "px";
    $("rDpiField").hidden = !physical;
    document.querySelectorAll("#t-resize .rs-u").forEach((el) => { el.textContent = `(${o.unit === "in" ? "inches" : o.unit})`; });
    wEl.step = hEl.step = o.unit === "cm" || o.unit === "in" ? "0.01" : "1";
    let text = physical
      ? `= ${o.pxW} × ${o.pxH} px at ${o.dpi} DPI`
      : `= ${(o.pxW / 300 * 2.54).toFixed(2)} × ${(o.pxH / 300 * 2.54).toFixed(2)} cm when printed at 300 DPI`;
    if (o.maxKB || o.minKB) {
      const band = o.minKB && o.maxKB ? `${o.minKB}–${o.maxKB} KB` : o.maxKB ? `up to ${o.maxKB} KB` : `at least ${o.minKB} KB`;
      text += ` · ${band}, saved as JPG`;
    }
    $("rSummary").textContent = text;
  };

  // Changing unit converts the current numbers instead of reinterpreting them.
  unitEl.addEventListener("change", () => {
    const dpi = +dpiEl.value || 300;
    const toUnit = (px) => {
      const perInch = RESIZE_UNITS[unitEl.value];
      if (!perInch) return Math.round(px);
      return +((px / dpi) * perInch).toFixed(unitEl.value === "mm" ? 1 : 2);
    };
    const pxW = resizeToPixels(+wEl.value || 0, lastUnit, dpi);
    const pxH = resizeToPixels(+hEl.value || 0, lastUnit, dpi);
    wEl.value = toUnit(pxW);
    hEl.value = toUnit(pxH);
    lastUnit = unitEl.value;
    summarize();
  });

  $("rPreset").addEventListener("change", (e) => {
    if (!e.target.value) return;
    const [unit, w, h, dpi] = e.target.value.split(",");
    unitEl.value = unit; lastUnit = unit;
    wEl.value = w; hEl.value = h; dpiEl.value = dpi;
    summarize();
  });
  ["rW", "rH", "rDpi", "rMinKB", "rMaxKB"].forEach((id) => $(id).addEventListener("input", summarize));
  summarize();

  bindDropZone(dropZone, fileInput, (files) => {
    outputEl.className = "tool-out";
    outputEl.textContent = "";
    const o = read();
    if (!(o.w > 0 && o.h > 0)) {
      outputEl.className = "tool-out err";
      outputEl.textContent = "Enter a width and height first.";
      return;
    }
    if (o.maxKB && o.minKB >= o.maxKB) {
      outputEl.className = "tool-out err";
      outputEl.textContent = "Min KB must be lower than max KB.";
      return;
    }
    const physical = o.unit !== "px";
    const sizeTag = physical ? `${o.w}x${o.h}${o.unit}` : `${o.pxW}x${o.pxH}`;

    processFilesInBatch(files, progressEl, listEl, async (file) => {
      // A KB limit means JPEG (the only format we can tune by quality).
      const limitKB = o.maxKB || o.minKB;
      const mimeType = limitKB ? "image/jpeg" : detectImageMimeType(file);
      const image = await loadImageFromFile(file);
      let { blob } = await workerResizeExact(await createImageBitmap(image), mimeType, o.pxW, o.pxH);
      if (o.maxKB) {
        const sized = await createImageBitmap(blob);
        ({ blob } = await workerCompressFixedDimensions(sized, "image/jpeg", o.maxKB * 0.95));
      }
      if (o.minKB && blob.size < o.minKB * 1024 * 1.03) {
        const target = o.maxKB ? Math.min((o.minKB + o.maxKB) / 2, o.maxKB * 0.95) : o.minKB * 1.1;
        blob = await padJpegToSize(blob, Math.max(target, o.minKB * 1.05) * 1024);
      }
      // Record the DPI so the file prints / is read at the right physical size.
      blob = await setImageDpi(blob, physical ? o.dpi : 300);
      const kb = formatKilobytes(blob.size);
      return {
        blob,
        name: file.name.replace(/\.\w+$/, "") + `_${sizeTag}.` + FORMAT_EXTENSIONS[mimeType],
        label: `${o.pxW}×${o.pxH}px${physical ? ` · ${o.w}×${o.h} ${o.unit} @ ${o.dpi} DPI` : ""} · ${kb} KB`,
      };
    }, (results) => {
      if (!results.length) {
        outputEl.className = "tool-out err";
        outputEl.textContent = "Could not process those images.";
        return;
      }
      outputEl.className = "tool-out ok";
      outputEl.innerHTML = `${results.length} image(s) resized. `;
      const downloadAllBtn = document.createElement("button");
      downloadAllBtn.className = "btn sm";
      downloadAllBtn.style.marginLeft = "6px";
      downloadAllBtn.textContent = results.length > 1 ? "Download all (ZIP)" : "Download";
      downloadAllBtn.onclick = () => {
        downloadAll(results, "uploadsure-images.zip");
      };
      outputEl.appendChild(downloadAllBtn);
    });
  });
}

function initConvertTool() {
  const dropZone = document.getElementById("vDrop");
  const fileInput = document.getElementById("vFile");
  const progressEl = document.getElementById("vProg");
  const listEl = document.getElementById("vList");
  const outputEl = document.getElementById("vOut");

  // Format definitions — mime: what canvas.toBlob uses, ext: file extension,
  // note: shown if browser support is not universal
  const FORMATS = [
    { id: "jpeg",  label: "JPG",  mime: "image/jpeg",  ext: "jpg" },
    { id: "png",   label: "PNG",  mime: "image/png",   ext: "png" },
    { id: "webp",  label: "WebP", mime: "image/webp",  ext: "webp" },
    { id: "avif",  label: "AVIF", mime: "image/avif",  ext: "avif", note: "Chrome/Firefox only" },
    { id: "bmp",   label: "BMP",  mime: "image/bmp",   ext: "bmp",  note: "Chrome only" },
    { id: "ico",   label: "ICO",  mime: "__ico__",     ext: "ico",  note: "Favicon format" },
    { id: "svg",   label: "SVG",  mime: "__svg__",     ext: "svg",  note: "Embeds image in SVG" },
  ];

  let selectedFormat = FORMATS[0];

  // Populate seg buttons dynamically
  const seg = document.getElementById("convSeg");
  seg.innerHTML = "";
  FORMATS.forEach((f, i) => {
    const btn = document.createElement("button");
    btn.textContent = f.label;
    btn.title = f.note || "";
    if (i === 0) btn.classList.add("on");
    btn.onclick = () => {
      seg.querySelectorAll("button").forEach(b => b.classList.remove("on"));
      btn.classList.add("on");
      selectedFormat = f;
      // Show note if any
      const noteEl = document.getElementById("vConvNote");
      if (noteEl) noteEl.textContent = f.note ? `Note: ${f.note}` : "";
    };
    seg.appendChild(btn);
  });

  bindDropZone(dropZone, fileInput, (files) => {
    outputEl.className = "tool-out";
    outputEl.textContent = "";

    processFilesInBatch(files, progressEl, listEl, async (file) => {
      const image = await loadImageFromFile(file);

      // ICO: reuse our existing buildIco function
      if (selectedFormat.mime === "__ico__") {
        const sizes = [16, 32, 48];
        const pngBuffers = [];
        for (const size of sizes) {
          const c = document.createElement("canvas");
          c.width = c.height = size;
          c.getContext("2d").drawImage(image, 0, 0, size, size);
          const dataUrl = c.toDataURL("image/png");
          const binary = atob(dataUrl.split(",")[1]);
          const buf = new Uint8Array(binary.length);
          for (let j = 0; j < binary.length; j++) buf[j] = binary.charCodeAt(j);
          pngBuffers.push({ size, buffer: buf });
        }
        const blob = buildIco(pngBuffers);
        return {
          blob,
          name: file.name.replace(/\.\w+$/, "") + ".ico",
          label: "ICO (16/32/48px)",
        };
      }

      // SVG embed
      if (selectedFormat.mime === "__svg__") {
        const canvas = document.createElement("canvas");
        canvas.width = image.width; canvas.height = image.height;
        canvas.getContext("2d").drawImage(image, 0, 0);
        const dataUrl = canvas.toDataURL("image/png");
        const svg = `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${image.width}" height="${image.height}" viewBox="0 0 ${image.width} ${image.height}"><image href="${dataUrl}" width="${image.width}" height="${image.height}"/></svg>`;
        const blob = new Blob([svg], { type: "image/svg+xml" });
        return {
          blob,
          name: file.name.replace(/\.\w+$/, "") + ".svg",
          label: "SVG (embedded)",
        };
      }

      // All other formats: canvas toBlob
      const bitmap = await createImageBitmap(image);
      // For JPEG output, white-fill needed (no alpha); others keep transparency
      const canvas = document.createElement("canvas");
      canvas.width = bitmap.width; canvas.height = bitmap.height;
      const ctx = canvas.getContext("2d");
      if (selectedFormat.mime === "image/jpeg" || selectedFormat.mime === "image/bmp") {
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(0, 0, canvas.width, canvas.height);
      }
      ctx.drawImage(bitmap, 0, 0);

      const blob = await new Promise((resolve, reject) => {
        canvas.toBlob(b => b ? resolve(b) : reject(new Error(`Browser does not support ${selectedFormat.label} output`)),
          selectedFormat.mime, 0.95);
      });

      return {
        blob,
        name: file.name.replace(/\.\w+$/, "") + "." + selectedFormat.ext,
        label: selectedFormat.label,
      };
    }, (results) => {
      if (!results.length) {
        outputEl.className = "tool-out err";
        outputEl.textContent = "Could not convert those images. If you chose AVIF or BMP, try a different browser.";
        return;
      }
      outputEl.className = "tool-out ok";
      outputEl.innerHTML = `${results.length} image(s) converted. `;
      const downloadAllBtn = document.createElement("button");
      downloadAllBtn.className = "btn sm";
      downloadAllBtn.style.marginLeft = "6px";
      downloadAllBtn.textContent = results.length > 1 ? "Download all (ZIP)" : "Download";
      downloadAllBtn.onclick = () => {
        downloadAll(results, "uploadsure-images.zip");
      };
      outputEl.appendChild(downloadAllBtn);
    });
  });
}

/*
  Rotate and Watermark stay on the main thread on purpose: they run on
  one image at a time and need to redraw instantly as the user moves a
  slider, which is exactly the case where handing off to a worker would
  add latency (a postMessage round-trip) without solving a real freeze
  risk. The worker is reserved for batches and large re-encodes.
*/

function initRotateTool() {
  let quickAngle = 0;
  let flipHorizontal = false;
  let selectedFile = null;

  document.querySelectorAll("#rotSeg button").forEach((button) => {
    button.onclick = () => {
      document.querySelectorAll("#rotSeg button").forEach((b) => b.classList.remove("on"));
      button.classList.add("on");
      quickAngle = +button.dataset.a;
      document.getElementById("rotFine").value = 0;
      if (selectedFile) applyRotation();
    };
  });

  document.getElementById("rotFlip").onclick = (e) => {
    e.preventDefault();
    flipHorizontal = !flipHorizontal;
    document.getElementById("rotFlip").style.color = flipHorizontal ? "var(--ink)" : "";
    showToast(flipHorizontal ? "Flip enabled" : "Flip disabled");
    if (selectedFile) applyRotation();
  };

  bindDropZone(document.getElementById("oDrop"), document.getElementById("oFile"), (file) => {
    selectedFile = file;
    applyRotation();
  });
  document.getElementById("rotFine").addEventListener("input", () => { if (selectedFile) applyRotation(); });

  async function applyRotation() {
    const outputEl = document.getElementById("oOut");
    outputEl.className = "tool-out";
    outputEl.textContent = "Rotating…";
    try {
      const image = await loadImageFromFile(selectedFile);
      const fineAngle = +document.getElementById("rotFine").value;
      const totalRadians = (quickAngle + fineAngle) * Math.PI / 180;
      const cos = Math.abs(Math.cos(totalRadians));
      const sin = Math.abs(Math.sin(totalRadians));
      const outWidth = Math.round(image.width * cos + image.height * sin);
      const outHeight = Math.round(image.width * sin + image.height * cos);

      const canvas = document.createElement("canvas");
      canvas.width = outWidth;
      canvas.height = outHeight;
      const ctx = canvas.getContext("2d");
      ctx.fillStyle = "#fff";
      ctx.fillRect(0, 0, outWidth, outHeight);
      ctx.translate(outWidth / 2, outHeight / 2);
      ctx.rotate(totalRadians);
      if (flipHorizontal) ctx.scale(-1, 1);
      ctx.drawImage(image, -image.width / 2, -image.height / 2);

      const blob = await canvasToBlob(canvas, "image/jpeg", 0.92);
      const objectUrl = URL.createObjectURL(blob);
      outputEl.className = "tool-out ok";
      outputEl.innerHTML = `Rotated ${quickAngle + fineAngle}°${flipHorizontal ? " + flipped" : ""}. `;
      const previewImg = document.createElement("img");
      previewImg.src = objectUrl;
      previewImg.style.cssText = "width:56px;height:56px;object-fit:contain;border-radius:6px;border:1px solid var(--border);vertical-align:middle;margin:6px 8px 0 0;background:var(--surface-2)";
      const downloadBtn = document.createElement("button");
      downloadBtn.className = "btn sm";
      downloadBtn.textContent = "Download";
      downloadBtn.onclick = () => triggerDownload(blob, "rotated.jpg");
      outputEl.appendChild(document.createElement("br"));
      outputEl.appendChild(previewImg);
      outputEl.appendChild(downloadBtn);
    } catch (error) {
      outputEl.className = "tool-out err";
      outputEl.textContent = "Could not rotate that image.";
    }
  }
}

function initWatermarkTool() {
  let selectedPosition = "center";
  document.querySelectorAll("#wmSeg button").forEach((button) => {
    button.onclick = () => {
      document.querySelectorAll("#wmSeg button").forEach((b) => b.classList.remove("on"));
      button.classList.add("on");
      selectedPosition = button.dataset.p;
    };
  });

  bindDropZone(document.getElementById("wDrop"), document.getElementById("wFile"), async (file) => {
    const outputEl = document.getElementById("wOut");
    outputEl.className = "tool-out";
    outputEl.textContent = "Stamping…";
    try {
      const image = await loadImageFromFile(file);
      const canvas = document.createElement("canvas");
      canvas.width = image.width;
      canvas.height = image.height;
      const ctx = canvas.getContext("2d");
      ctx.drawImage(image, 0, 0);

      const text = document.getElementById("wmText").value || "SAMPLE";
      const opacity = (+document.getElementById("wmOpacity").value) / 100;
      const fontSize = Math.max(16, Math.round(image.width / 14));
      ctx.globalAlpha = opacity;
      ctx.fillStyle = "#808080";
      ctx.textBaseline = "middle";
      ctx.font = `700 ${fontSize}px sans-serif`;
      ctx.textAlign = "center";

      if (selectedPosition === "center") {
        ctx.save();
        ctx.translate(image.width / 2, image.height / 2);
        ctx.rotate(-Math.PI / 12);
        ctx.fillText(text, 0, 0);
        ctx.restore();
      } else if (selectedPosition === "corner") {
        ctx.font = `700 ${Math.round(fontSize * 0.5)}px sans-serif`;
        ctx.textAlign = "right";
        ctx.fillText(text, image.width - 14, image.height - 14);
      } else {
        ctx.save();
        ctx.rotate(-Math.PI / 12);
        const stepX = fontSize * text.length * 0.62 + 40;
        const stepY = fontSize * 2.4;
        for (let y = -image.height; y < image.height * 2; y += stepY) {
          for (let x = -image.width; x < image.width * 2; x += stepX) {
            ctx.fillText(text, x, y);
          }
        }
        ctx.restore();
      }
      ctx.globalAlpha = 1;

      const blob = await canvasToBlob(canvas, "image/jpeg", 0.92);
      const objectUrl = URL.createObjectURL(blob);
      outputEl.className = "tool-out ok";
      outputEl.innerHTML = "Watermark applied. ";
      const previewImg = document.createElement("img");
      previewImg.src = objectUrl;
      previewImg.style.cssText = "width:56px;height:56px;object-fit:cover;border-radius:6px;border:1px solid var(--border);vertical-align:middle;margin:6px 8px 0 0";
      const downloadBtn = document.createElement("button");
      downloadBtn.className = "btn sm";
      downloadBtn.textContent = "Download";
      downloadBtn.onclick = () => triggerDownload(blob, "watermarked.jpg");
      outputEl.appendChild(document.createElement("br"));
      outputEl.appendChild(previewImg);
      outputEl.appendChild(downloadBtn);
    } catch (error) {
      outputEl.className = "tool-out err";
      outputEl.textContent = "Could not watermark that image.";
    }
  });
}
