/*
  dpi-tool.js
  -----------
  "Change DPI" (change-photo-dpi.html): sets the DPI recorded in a JPG or
  PNG to 200, 300 or any value without touching the picture.

  DPI is only a label in the file: JPEG keeps it in the JFIF header (and
  phone photos also in EXIF), PNG in its pHYs chunk. setImageDpi() rewrites
  just those bytes, so the pixels, the size in pixels and the quality stay
  exactly the same. HEIC and WebP files are first turned into a JPG
  (quality 95), since those formats have no DPI field portals read.

  Depends on: utils.js (setImageDpi, readImageDpi, isHeicFile, heicToJpeg,
  loadImageFromFile, canvasToBlob, makeZip, triggerDownload,
  formatKilobytes, bindDropZone, showToast).
*/

function initDpiTool() {
  const $ = (id) => document.getElementById(id);
  const drop = $("dpiDrop"), input = $("dpiFile"), list = $("dpiList");
  if (!drop || !input) return;
  const items = []; // { file, src: Blob (jpg/png), w, h, before, converted, out }

  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
  const targetDpi = () => {
    const v = $("dpiValue").value === "custom" ? parseInt($("dpiCustom").value, 10) : parseInt($("dpiValue").value, 10);
    return Math.max(1, Math.min(65535, v || 300));
  };
  const cm = (px, dpi) => (px / dpi * 2.54).toFixed(2);

  /** Turns anything that isn't JPG/PNG into a JPG, keeping its pixels' size. */
  async function asJpgOrPng(file) {
    const head = new Uint8Array(await file.slice(0, 8).arrayBuffer());
    if (head[0] === 0xff && head[1] === 0xd8) return { blob: file, type: "jpg", converted: false };
    if (head[0] === 0x89 && head[1] === 0x50) return { blob: file, type: "png", converted: false };
    if (await isHeicFile(file)) return { blob: await heicToJpeg(file), type: "jpg", converted: true };
    const img = await loadImageFromFile(file);
    const c = document.createElement("canvas");
    c.width = img.naturalWidth; c.height = img.naturalHeight;
    const ctx = c.getContext("2d");
    ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, c.width, c.height);
    ctx.drawImage(img, 0, 0);
    return { blob: await canvasToBlob(c, "image/jpeg", 0.95), type: "jpg", converted: true };
  }

  async function render() {
    const dpi = targetDpi();
    $("dpiResults").hidden = !items.length;
    list.innerHTML = "";
    for (const it of items) {
      it.out = await setImageDpi(it.src, dpi);
      const base = (it.file.name || "photo").replace(/\.[^.]+$/, "").replace(/[^\w-]+/g, "_").slice(0, 50) || "photo";
      it.name = `${base}_${dpi}dpi.${it.type}`;
      const row = document.createElement("div");
      row.className = "hc-row";
      row.innerHTML = `
        <img src="${it.thumb}" alt="" class="hc-thumb">
        <span class="hc-name">${esc(it.file.name)}<small>${it.w}×${it.h} px${it.converted ? " · converted to JPG" : ""}</small></span>
        <span class="hc-size">${it.before ? `${it.before} DPI` : "no DPI set"} → <b>${dpi} DPI</b><small>prints ${cm(it.w, dpi)} × ${cm(it.h, dpi)} cm</small></span>
        <button class="btn sm dl">Download</button>`;
      row.querySelector(".dl").onclick = () => triggerDownload(it.out, it.name);
      list.appendChild(row);
    }
    $("dpiAll").hidden = items.length < 2;
  }

  bindDropZone(drop, input, async (files) => {
    for (const file of Array.from(files)) {
      try {
        const { blob, type, converted } = await asJpgOrPng(file);
        const img = await loadImageFromFile(blob);
        const before = (await readImageDpi(blob)).dpi;
        items.push({ file, src: blob, type, converted, w: img.naturalWidth, h: img.naturalHeight, before, thumb: URL.createObjectURL(blob) });
      } catch (e) {
        showToast(`Could not read ${file.name}`);
      }
    }
    await render();
    if (typeof gtag === "function") gtag("event", "dpi_change", { dpi: targetDpi() });
  });

  $("dpiValue").addEventListener("change", () => {
    $("dpiCustomField").hidden = $("dpiValue").value !== "custom";
    render();
  });
  $("dpiCustom").addEventListener("input", () => render());
  $("dpiAll").addEventListener("click", async () => {
    triggerDownload(await makeZip(items.map((it) => ({ name: it.name, blob: it.out }))), `photos_${targetDpi()}dpi.zip`);
  });
  $("dpiClear").addEventListener("click", () => { items.length = 0; render(); });
}
