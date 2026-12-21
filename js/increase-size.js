/*
  increase-size.js
  ----------------
  "Increase image size in KB" (increase-image-size-in-kb.html): makes a JPG
  bigger on disk when a form rejects it as too small, without touching the
  picture. JPEG comment bytes are added (padJpegToSize, the same padding the
  exam pages use for a minimum KB), so the pixels, quality and dimensions
  stay exactly the same. PNG, WebP and HEIC are first saved as a JPG at high
  quality, which portals want anyway.

  Ids prefixed "is". Depends on: utils.js.
*/

function initIncreaseSizeTool() {
  const $ = (id) => document.getElementById(id);
  if (!$("isDrop")) return;
  const list = $("isList");
  const done = [];

  const target = () => Math.max(1, Math.round(+$("isKB").value || 20));

  async function asJpeg(file) {
    const head = new Uint8Array(await file.slice(0, 3).arrayBuffer());
    if (head[0] === 0xff && head[1] === 0xd8) return { blob: file, converted: false };
    const img = await loadImageFromFile(file);
    const c = document.createElement("canvas");
    c.width = img.naturalWidth || img.width;
    c.height = img.naturalHeight || img.height;
    const ctx = c.getContext("2d");
    ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, c.width, c.height);
    ctx.drawImage(img, 0, 0);
    return { blob: await canvasToBlob(c, "image/jpeg", 0.95), converted: true };
  }

  function row(file, html) {
    const r = document.createElement("div");
    r.className = "hc-row";
    r.innerHTML = html;
    list.appendChild(r);
    return r;
  }

  bindDropZone($("isDrop"), $("isFile"), async (files) => {
    $("isResults").hidden = false;
    const kb = target();
    for (const file of Array.from(files)) {
      try {
        const { blob, converted } = await asJpeg(file);
        const base = (file.name || "photo").replace(/\.[^.]+$/, "").replace(/[^\w-]+/g, "_").slice(0, 50) || "photo";
        const name = `${base}_${kb}kb.jpg`;
        if (blob.size >= kb * 1024) {
          row(file, `<span class="hc-name">${esc(file.name)}</span>
            <span class="hc-size">${formatKilobytes(blob.size)} KB — already over ${kb} KB. To make it smaller, use <a href="compress-image-to-${kb <= 20 ? 20 : kb <= 50 ? 50 : 100}kb.html">Compress</a>.</span>`);
          continue;
        }
        const out = await padJpegToSize(blob, kb * 1024 + 64);
        done.push({ name, blob: out });
        const r = row(file, `<img src="${URL.createObjectURL(out)}" alt="" class="hc-thumb">
          <span class="hc-name">${esc(name)}${converted ? "<small>converted to JPG</small>" : ""}</span>
          <span class="hc-size">${formatKilobytes(file.size)} KB → <b>${formatKilobytes(out.size)} KB</b></span>
          <button class="btn sm dl">Download</button>`);
        r.querySelector(".dl").onclick = () => triggerDownload(out, name);
      } catch (e) {
        row(file, `<span class="hc-name">${esc(file.name)}</span><span class="hc-size">Could not read this file.</span>`);
      }
    }
    $("isAll").hidden = done.length < 2;
    if (typeof gtag === "function") gtag("event", "increase_size", { kb });
  });

  $("isAll").addEventListener("click", async () => {
    const seen = {};
    const files = done.map((f) => {
      let n = f.name;
      if (seen[n]) { const d = n.lastIndexOf("."); n = `${n.slice(0, d)}_${++seen[f.name]}${n.slice(d)}`; } else seen[n] = 1;
      return { name: n, blob: f.blob };
    });
    triggerDownload(await makeZip(files), `photos_${target()}kb.zip`);
  });
  $("isClear").addEventListener("click", () => { list.innerHTML = ""; done.length = 0; $("isAll").hidden = true; $("isResults").hidden = true; });

  function esc(s) { return String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]); }
}
