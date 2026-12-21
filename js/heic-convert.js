/*
  heic-convert.js
  ---------------
  "HEIC to JPG" (heic-to-jpg.html): converts iPhone HEIC/HEIF photos to
  JPG or PNG on the device, several at a time, with a ZIP download.

  The decoder (vendor/heic/heic-to.js, libheif) is about 3 MB, so it is
  only downloaded when the first HEIC file is dropped, then kept for
  offline use. Files that are already JPG/PNG/WebP are re-saved in the
  chosen format too, so a mixed folder can be dropped in one go.

  The output carries no EXIF, so the phone's location and camera data
  are not passed on to the portal.

  Depends on: utils.js (loadLib, isHeicFile, loadImageFromFile,
  canvasToBlob, makeZip, triggerDownload, formatKilobytes, showToast,
  bindDropZone).
*/

function initHeicConverter() {
  const $ = (id) => document.getElementById(id);
  const drop = $("hcDrop"), input = $("hcFile"), list = $("hcList"), status = $("hcStatus");
  if (!drop || !input) return;
  const done = [];   // { name, blob }

  const fmt = () => $("hcFormat").value;
  const quality = () => parseFloat($("hcQuality").value) || 0.92;
  $("hcFormat").addEventListener("change", () => { $("hcQualityField").hidden = fmt() === "png"; });

  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);

  async function convertOne(file) {
    const type = fmt() === "png" ? "image/png" : "image/jpeg";
    const ext = fmt() === "png" ? "png" : "jpg";
    const base = (file.name || "photo").replace(/\.[^.]+$/, "").replace(/[^\w-]+/g, "_").slice(0, 60) || "photo";
    let blob;
    if (await isHeicFile(file)) {
      await loadLib("heic");
      blob = await window.HeicTo({ blob: file, type, quality: quality() });
    } else {
      const img = await loadImageFromFile(file);
      const c = document.createElement("canvas");
      c.width = img.naturalWidth || img.width;
      c.height = img.naturalHeight || img.height;
      const ctx = c.getContext("2d");
      if (type === "image/jpeg") { ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, c.width, c.height); }
      ctx.drawImage(img, 0, 0);
      blob = await canvasToBlob(c, type, quality());
    }
    return { name: `${base}.${ext}`, blob };
  }

  function addRow(file, result, error) {
    const row = document.createElement("div");
    row.className = "hc-row" + (error ? " err" : "");
    if (error) {
      row.innerHTML = `<span class="hc-name">${esc(file.name)}</span><span class="hc-msg">${esc(error)}</span>`;
    } else {
      const url = URL.createObjectURL(result.blob);
      row.innerHTML = `
        <img src="${url}" alt="" class="hc-thumb">
        <span class="hc-name">${esc(result.name)}</span>
        <span class="hc-size">${formatKilobytes(file.size)} KB → <b>${formatKilobytes(result.blob.size)} KB</b></span>
        <button class="btn sm dl">Download</button>`;
      row.querySelector(".dl").onclick = () => triggerDownload(result.blob, result.name);
    }
    list.appendChild(row);
  }

  async function handle(files) {
    const arr = Array.from(files);
    if (!arr.length) return;
    $("hcResults").hidden = false;
    const anyHeic = (await Promise.all(arr.map(isHeicFile))).some(Boolean);
    if (anyHeic && !window.HeicTo) status.textContent = "Loading the HEIC decoder (about 3 MB, first time only)…";
    for (let i = 0; i < arr.length; i++) {
      status.textContent = `Converting ${i + 1} of ${arr.length}…`;
      try {
        const r = await convertOne(arr[i]);
        done.push(r);
        addRow(arr[i], r);
      } catch (e) {
        addRow(arr[i], null, "Could not read this file. Try exporting it as JPG from your phone.");
      }
    }
    status.textContent = `${done.length} photo${done.length === 1 ? "" : "s"} converted.`;
    $("hcAll").hidden = done.length < 2;
    if (typeof gtag === "function") gtag("event", "heic_convert", { count: arr.length, format: fmt() });
  }

  bindDropZone(drop, input, handle);
  $("hcAll").addEventListener("click", async () => {
    // Make names unique inside the ZIP.
    const seen = {};
    const files = done.map((f) => {
      let n = f.name;
      if (seen[n]) { const dot = n.lastIndexOf("."); n = `${n.slice(0, dot)}_${++seen[f.name]}${n.slice(dot)}`; }
      else seen[n] = 1;
      return { name: n, blob: f.blob };
    });
    triggerDownload(await makeZip(files), "converted_photos.zip");
  });
  $("hcClear").addEventListener("click", () => {
    done.length = 0;
    list.innerHTML = "";
    status.textContent = "";
    $("hcResults").hidden = true;
  });
}
