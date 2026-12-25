/*
  name-date-photo.js
  ------------------
  "Photo with name and date": prints the candidate's name and the date
  the photo was taken in a white strip at the bottom of the photo, as
  UPSC, TNPSC, APPSC and others ask for, then fits the result to the
  portal's pixel size and KB band.

  Layout: the photo is cover-cropped into the top part of the output
  (slightly biased towards the top so heads are not cut), the strip
  takes the bottom part. Text is black on white and auto-sized to fill
  the strip width, never below a readable minimum.

  Output: JPEG at the exact pixel size; quality is lowered until it is
  under the max KB, and padded with JPEG comment bytes if it is under the
  min KB (pixels untouched) — same approach as the exam pages.

  Depends on: utils.js (loadImageFromFile, padJpegToSize, triggerDownload,
  formatKilobytes, showToast, bindDropZone, checkmarkIcon, warningIcon),
  worker-client.js (workerCompressFixedDimensions).
*/

const ND_PRESETS = {
  upsc:   { label: "UPSC (CSE, NDA, CDS, CAPF…)", width: 413, height: 531, minKB: 20, maxKB: 200 },
  tnpsc:  { label: "TNPSC (Group 1, 2, 4…)",      width: 130, height: 170, minKB: 30, maxKB: 40, strip: 0.324 },
  mppsc:  { label: "MPPSC (State Service)",        width: 413, height: 531, minKB: 25, maxKB: 100 },
  kerala: { label: "Kerala PSC (Thulasi)",         width: 150, height: 200, minKB: 5,  maxKB: 30 },
  custom: { label: "Custom size",                 width: 350, height: 450, minKB: 20, maxKB: 100 },
};

// Share of the height used by the name + date strip. A preset with its own
// `strip` (TNPSC: 1.5 of 4.5 cm = 55 of 170 px) uses that instead.
const ND_STRIP = { small: 0.17, medium: 0.22, large: 0.3 };

function ndFormatDate(iso, format) {
  if (!iso) return "";
  const [y, m, d] = iso.split("-");
  const months = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];
  switch (format) {
    case "dmy-slash": return `${d}/${m}/${y}`;
    case "dmy-dot":   return `${d}.${m}.${y}`;
    case "d-mon-y":   return `${d} ${months[+m - 1]} ${y}`;
    default:          return `${d}-${m}-${y}`;
  }
}

/* Largest font size (px) at which `text` fits in maxWidth, capped. */
function ndFitFont(ctx, text, maxWidth, maxSize, weight) {
  let size = Math.max(6, Math.floor(maxSize));
  const font = (s) => `${weight} ${s}px Arial, "Helvetica Neue", sans-serif`;
  ctx.font = font(size);
  while (size > 6 && ctx.measureText(text).width > maxWidth) {
    size--;
    ctx.font = font(size);
  }
  return size;
}

/* Builds the final picture on a canvas of exactly width × height. */
function ndCompose(image, opts) {
  const { width, height, name, dateText, strip } = opts;
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, width, height);

  const stripH = Math.max(Math.round(height * strip), Math.min(height, 26));
  const photoH = height - stripH;

  // Cover-crop the photo into width × photoH, keeping more of the top.
  const scale = Math.max(width / image.width, photoH / image.height);
  const cw = width / scale, ch = photoH / scale;
  const sx = (image.width - cw) / 2;
  const sy = (image.height - ch) * 0.35;
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(image, sx, sy, cw, ch, 0, 0, width, photoH);

  // Thin rule between photo and text, like a printed studio photo.
  ctx.fillStyle = "#000000";
  ctx.fillRect(0, photoH, width, Math.max(1, Math.round(height / 400)));

  // Two lines: name (bold), date. Each gets ~half the strip.
  const pad = Math.max(2, Math.round(width * 0.04));
  const lines = [name, dateText].filter(Boolean);
  const lineBox = stripH / Math.max(1, lines.length);
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  lines.forEach((text, i) => {
    const weight = i === 0 ? "bold" : "600";
    ndFitFont(ctx, text, width - pad * 2, lineBox * 0.62, weight);
    ctx.fillText(text, width / 2, photoH + lineBox * (i + 0.5) + 1);
  });
  return canvas;
}

async function ndEncode(canvas, minKB, maxKB) {
  const KB = 1024;
  const bitmap = await createImageBitmap(canvas);
  const capKB = maxKB * 0.95; // portals that count 1 KB = 1000 bytes
  let { blob } = await workerCompressFixedDimensions(bitmap, "image/jpeg", capKB);
  if (blob.size < minKB * KB * 1.03) {
    const target = Math.min(((minKB + maxKB) / 2) * KB, capKB * KB);
    blob = await padJpegToSize(blob, Math.max(target, minKB * KB * 1.05));
  }
  return blob;
}

function initNameDatePhoto() {
  const $ = (id) => document.getElementById(id);
  const drop = $("ndDrop"), input = $("ndFile"), preview = $("ndPreview"), out = $("ndOut");
  if (!drop || !input) return;

  // Default date: today, in local time.
  const now = new Date();
  $("ndDate").value = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;

  let image = null, fileBase = "photo";

  const readOpts = () => {
    const preset = ND_PRESETS[$("ndPreset").value] || ND_PRESETS.custom;
    const custom = $("ndPreset").value === "custom";
    $("ndStrip").disabled = !!preset.strip; // fixed by the exam's own layout
    const num = (id, fallback) => Math.max(1, Math.round(+$(id).value || fallback));
    let name = $("ndName").value.trim().replace(/\s+/g, " ");
    if ($("ndCaps").checked) name = name.toUpperCase();
    return {
      width: custom ? num("ndW", preset.width) : preset.width,
      height: custom ? num("ndH", preset.height) : preset.height,
      minKB: custom ? Math.max(1, +$("ndMinKB").value || 0) : preset.minKB,
      maxKB: custom ? num("ndMaxKB", preset.maxKB) : preset.maxKB,
      name,
      dateText: ndFormatDate($("ndDate").value, $("ndFormat").value),
      strip: preset.strip || ND_STRIP[$("ndStrip").value] || ND_STRIP.medium,
    };
  };

  const syncPreset = () => {
    const key = $("ndPreset").value;
    const p = ND_PRESETS[key];
    $("ndCustom").hidden = key !== "custom";
    $("ndSpec").textContent = key === "custom" ? "" : `${p.width}×${p.height}px · ${p.minKB}–${p.maxKB} KB · JPG`;
  };

  // Live preview while typing; the KB-fitting happens on download.
  const render = () => {
    syncPreset();
    out.classList.remove("show");
    if (!image) return;
    const opts = readOpts();
    const canvas = ndCompose(image, opts);
    const ctx = preview.getContext("2d");
    preview.width = canvas.width;
    preview.height = canvas.height;
    ctx.drawImage(canvas, 0, 0);
    preview.hidden = false;
    $("ndEditorEmpty").hidden = true;
    $("ndMake").disabled = !opts.name;
    $("ndHint").textContent = opts.name ? "" : "Type your name to continue.";
  };

  const handle = async (file) => {
    drop.querySelector(".t").textContent = "Loading…";
    try {
      image = await loadImageFromFile(file);
      fileBase = (file.name || "photo").replace(/\.[^.]+$/, "").replace(/[^\w-]+/g, "_").slice(0, 40) || "photo";
      drop.querySelector(".t").textContent = "Replace photo";
      $("ndEditor").hidden = false;
      render();
    } catch (e) {
      drop.querySelector(".t").textContent = "Drop your photo here";
      showToast("Could not read that file — try a JPG or PNG");
    }
  };
  bindDropZone(drop, input, handle);

  ["ndName", "ndDate", "ndFormat", "ndPreset", "ndStrip", "ndCaps", "ndW", "ndH", "ndMinKB", "ndMaxKB"]
    .forEach((id) => $(id).addEventListener("input", render));
  ["ndPreset", "ndFormat", "ndStrip", "ndCaps", "ndDate"].forEach((id) => $(id).addEventListener("change", render));

  $("ndMake").addEventListener("click", async () => {
    if (!image) return;
    const opts = readOpts();
    if (!opts.name) { $("ndName").focus(); return; }
    if (opts.minKB >= opts.maxKB) { showToast("Min KB must be lower than max KB"); return; }
    const btn = $("ndMake");
    btn.disabled = true;
    btn.textContent = "Making…";
    try {
      const canvas = ndCompose(image, opts);
      const blob = await ndEncode(canvas, opts.minKB, opts.maxKB);
      const inBand = blob.size >= opts.minKB * 1024 && blob.size <= opts.maxKB * 1000;
      const filename = `${fileBase}_name_date_${opts.width}x${opts.height}.jpg`;
      const url = URL.createObjectURL(blob);
      const checks = [
        { ok: true, label: "Dimensions", value: `<b>${opts.width}×${opts.height}px</b>` },
        { ok: true, label: "Format", value: "<b>JPG</b>" },
        { ok: inBand, label: "File size", value: `<b>${formatKilobytes(blob.size)} KB</b> ${inBand ? "within" : "vs"} ${opts.minKB}–${opts.maxKB} KB` },
        { ok: true, label: "Printed", value: `${escapeNd(opts.name)} · ${escapeNd(opts.dateText)}` },
      ];
      out.innerHTML = `
        <div class="preview">
          <div class="preview-thumb"><img src="${url}" alt="Photo with name and date"></div>
          <ul class="checklist">${checks.map((c) => `
            <li class="check ${c.ok ? "ok" : "warn"}"><span class="ic">${c.ok ? checkmarkIcon() : warningIcon()}</span>
            <span><span class="lbl">${c.label}</span> — <span class="val">${c.value}</span></span></li>`).join("")}</ul>
        </div>
        <div class="act-row">
          <button class="btn primary dl">Download photo</button>
          <span class="note-inline">${filename}</span>
        </div>`;
      out.classList.add("show");
      out.querySelector(".dl").onclick = () => {
        triggerDownload(blob, filename);
        showToast("Downloaded — upload this one");
        if (typeof gtag === "function") gtag("event", "name_date_photo_download", { preset: $("ndPreset").value });
      };
    } catch (e) {
      showToast("Something went wrong: " + e.message);
    } finally {
      btn.disabled = false;
      btn.textContent = "Make photo";
    }
  });

  syncPreset();
}

function escapeNd(s) {
  return String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
}
