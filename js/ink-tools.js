/*
  ink-tools.js
  ------------
  Two tools that turn a phone photo of ink on paper into a form-ready JPG:

   - Thumb impression maker (thumb-impression-maker.html): an inked thumb
     print → 240 × 240 px, 200 DPI, 20–50 KB (IBPS / SBI / RRB), or any size.
   - Handwritten declaration maker (handwritten-declaration.html): the
     declaration written on paper → 800 × 400 px, 200 DPI, 50–100 KB.

  The paper, shadows and uneven light are removed with the Signature
  Cleaner's algorithm (cleanSignatureImage in upload-ai-checks.js); only the
  ink is kept, cropped to the target shape. The result is centred on white
  at the exact pixel size (containOnWhite), encoded inside the KB range
  (encodeJpegInBand) and given the DPI (setImageDpi). The real print is never
  altered or generated: the tool only cleans the photo it is given.

  Page markup ids are prefixed "ik". Depends on: utils.js, upload-ai-checks.js.
*/

const IK_PRESETS = {
  thumb: {
    ibps:   { label: "IBPS / SBI / RRB — 240 × 240 px, 200 DPI, 20–50 KB", width: 240, height: 240, dpi: 200, minKB: 20, maxKB: 50 },
    custom: { label: "Custom size", width: 240, height: 240, dpi: 200, minKB: 20, maxKB: 50 },
  },
  declaration: {
    ibps:   { label: "IBPS / SBI / RRB — 800 × 400 px, 200 DPI, 50–100 KB", width: 800, height: 400, dpi: 200, minKB: 50, maxKB: 100 },
    custom: { label: "Custom size", width: 800, height: 400, dpi: 200, minKB: 50, maxKB: 100 },
  },
};

function initInkTool(kind) {
  const $ = (id) => document.getElementById(id);
  if (!$("ikDrop")) return;
  const presets = IK_PRESETS[kind];
  const fileBase = kind === "thumb" ? "thumb_impression" : "handwritten_declaration";
  let raw = null;       // the photo, as a canvas
  let clean = null;     // { canvas, ink, warnings, noInk }

  const sel = $("ikPreset");
  sel.innerHTML = Object.entries(presets).map(([k, p]) => `<option value="${k}">${p.label}</option>`).join("");

  function spec() {
    const p = presets[sel.value] || presets.ibps;
    if (sel.value !== "custom") return { ...p };
    const n = (id, d) => Math.max(1, Math.round(+$(id).value || d));
    return { width: n("ikW", p.width), height: n("ikH", p.height), dpi: n("ikDpi", p.dpi),
             minKB: Math.max(0, +$("ikMinKB").value || 0), maxKB: n("ikMaxKB", p.maxKB) };
  }

  function fillCustom() {
    const p = presets[sel.value] || presets.ibps;
    $("ikCustom").hidden = sel.value !== "custom";
    if (sel.value !== "custom") {
      $("ikW").value = p.width; $("ikH").value = p.height; $("ikDpi").value = p.dpi;
      $("ikMinKB").value = p.minKB; $("ikMaxKB").value = p.maxKB;
    }
  }

  function runClean() {
    clean = null;
    if (!raw || !window.UploadSureAI) return;
    const s = spec();
    clean = window.UploadSureAI.cleanSignatureImage(raw, {
      aspect: s.width / s.height,
      ink: $("ikInk").value,
      padding: kind === "thumb" ? 0.12 : 0.05,
    });
  }

  function output() {
    const s = spec();
    const src = clean && !clean.noInk ? clean.canvas : raw;
    const box = inkBounds(src, 200) || { x: 0, y: 0, w: src.width, h: src.height };
    return containOnWhite(src, s.width, s.height, box, kind === "thumb" ? 0.1 : 0.04);
  }

  function render() {
    const s = spec();
    $("ikSpec").textContent = `${s.width}×${s.height}px · ${s.dpi} DPI · ${s.minKB}–${s.maxKB} KB · JPG`;
    $("ikOut").classList.remove("show");
    $("ikMake").disabled = !raw;
    $("ikWarn").textContent = clean && clean.warnings.length ? clean.warnings.join(" ") : "";
    if (!raw) return;
    const c = output();
    const pv = $("ikPreview");
    pv.width = c.width; pv.height = c.height;
    pv.getContext("2d").drawImage(c, 0, 0);
    pv.hidden = false;
    $("ikEmpty").hidden = true;
  }

  async function take(file) {
    try {
      const img = await loadImageFromFile(file);
      const c = document.createElement("canvas");
      c.width = img.naturalWidth || img.width;
      c.height = img.naturalHeight || img.height;
      const ctx = c.getContext("2d");
      ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, c.width, c.height);
      ctx.drawImage(img, 0, 0);
      raw = c;
      $("ikDrop").querySelector(".t").textContent = "Replace photo";
      runClean();
      render();
    } catch (e) {
      showToast("Could not read that photo — try a JPG or PNG");
    }
  }

  bindDropZone($("ikDrop"), $("ikFile"), take);
  $("ikCamera").addEventListener("change", (e) => { if (e.target.files[0]) take(e.target.files[0]); e.target.value = ""; });
  sel.addEventListener("change", () => { fillCustom(); runClean(); render(); });
  $("ikInk").addEventListener("change", () => { runClean(); render(); });
  ["ikW", "ikH", "ikDpi", "ikMinKB", "ikMaxKB"].forEach((id) => $(id).addEventListener("change", () => { runClean(); render(); }));

  $("ikMake").addEventListener("click", async () => {
    const s = spec();
    if (s.minKB >= s.maxKB) { showToast("Min KB must be lower than max KB"); return; }
    const btn = $("ikMake");
    btn.disabled = true;
    btn.textContent = "Making…";
    try {
      const canvas = output();
      const blob = await setImageDpi(await encodeJpegInBand(canvas, s.minKB, s.maxKB), s.dpi);
      const inBand = blob.size >= s.minKB * 1024 && blob.size <= s.maxKB * 1000;
      const name = `${fileBase}_${s.width}x${s.height}.jpg`;
      const checks = [
        { ok: true, label: "Dimensions", value: `<b>${s.width}×${s.height}px</b>, ${s.dpi} DPI` },
        { ok: true, label: "Format", value: "<b>JPG</b>, white background" },
        { ok: inBand, label: "File size", value: `<b>${formatKilobytes(blob.size)} KB</b> ${inBand ? "within" : "vs"} ${s.minKB}–${s.maxKB} KB` },
      ];
      if (clean && clean.noInk) checks.push({ ok: false, label: "Ink", value: "no clear ink found — used your photo as is" });
      const out = $("ikOut");
      out.innerHTML = `
        <div class="preview">
          <div class="preview-thumb sm-thumb"><img src="${URL.createObjectURL(blob)}" alt=""></div>
          <ul class="checklist">${checks.map((c) => `
            <li class="check ${c.ok ? "ok" : "warn"}"><span class="ic">${c.ok ? checkmarkIcon() : warningIcon()}</span>
            <span><span class="lbl">${c.label}</span> — <span class="val">${c.value}</span></span></li>`).join("")}</ul>
        </div>
        <div class="act-row">
          <button class="btn primary dl">Download JPG</button>
          <span class="note-inline">${name}</span>
        </div>`;
      out.classList.add("show");
      out.querySelector(".dl").onclick = () => {
        triggerDownload(blob, name);
        showToast("Downloaded — upload this one");
        if (typeof gtag === "function") gtag("event", kind + "_maker_download", { preset: sel.value });
      };
    } catch (e) {
      showToast("Something went wrong: " + e.message);
    } finally {
      btn.disabled = false;
      btn.textContent = "Make JPG";
    }
  });

  fillCustom();
  render();
}
