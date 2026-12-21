/*
  signature-maker.js
  ------------------
  "Signature maker" (signature-maker.html): draw a signature with a finger,
  stylus or mouse, or type it in a handwriting font, then save it as a JPG
  at an exam's exact pixel size and KB range, or as a transparent PNG.

  Draw: pointer events, strokes kept as points so Undo and resizing redraw
  them; width follows speed (and pen pressure) for a natural line.
  Type: six handwriting fonts in vendor/fonts (loaded on first use, then
  offline); Kalam also covers Hindi (Devanagari) signatures.

  Export: the ink is trimmed (inkBounds), centred on white at the chosen
  size (containOnWhite) and encoded inside the KB band (encodeJpegInBand).

  Depends on: utils.js (inkBounds, containOnWhite, encodeJpegInBand,
  canvasToBlob, triggerDownload, formatKilobytes, showToast, checkmarkIcon,
  warningIcon), worker-client.js.
*/

// Signature specs, same as the exam pages (data/exams.json).
const SM_PRESETS = {
  ssc:       { label: "SSC CGL / CHSL",          width: 472, height: 157, minKB: 10, maxKB: 20 },
  ibps:      { label: "IBPS PO / Clerk",         width: 140, height: 60,  minKB: 10, maxKB: 20 },
  neet:      { label: "NEET UG / CUET UG",       width: 400, height: 150, minKB: 10, maxKB: 30 },
  jee:       { label: "JEE Main",                width: 413, height: 177, minKB: 10, maxKB: 50 },
  rrb:       { label: "RRB NTPC",                width: 280, height: 120, minKB: 30, maxKB: 49 },
  dsssb:     { label: "DSSSB",                   width: 140, height: 110, minKB: 10, maxKB: 20 },
  indiapost: { label: "India Post GDS",          width: 300, height: 120, minKB: 20, maxKB: 100 },
  pan:       { label: "PAN card (Protean/NSDL)", width: 354, height: 157, minKB: 2,  maxKB: 10 },
  custom:    { label: "Custom size",             width: 350, height: 150, minKB: 10, maxKB: 50 },
};

const SM_FONTS = [
  { family: "Great Vibes",    files: [["great-vibes-latin-400-normal.woff2"]] },
  { family: "Dancing Script", files: [["dancing-script-latin-400-normal.woff2"]] },
  { family: "Allura",         files: [["allura-latin-400-normal.woff2"]] },
  { family: "Sacramento",     files: [["sacramento-latin-400-normal.woff2"]] },
  { family: "Satisfy",        files: [["satisfy-latin-400-normal.woff2"]] },
  { family: "Kalam",          files: [
    ["kalam-latin-400-normal.woff2", "U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+2000-206F, U+20AC, U+2122, U+2212"],
    ["kalam-devanagari-400-normal.woff2", "U+0900-097F, U+1CD0-1CF9, U+200C-200D, U+20A8, U+20B9, U+25CC, U+A830-A839, U+A8E0-A8FF"],
  ] },
];

const SM_INK = { black: "#111318", blue: "#14308f" };
const SM_WIDTH = { thin: 2, medium: 3.2, bold: 4.6 };

let smFontsPromise = null;
function smLoadFonts() {
  if (!smFontsPromise) {
    smFontsPromise = Promise.all(SM_FONTS.flatMap((f) => f.files.map(async ([file, range]) => {
      const face = new FontFace(f.family, `url(/vendor/fonts/${file})`, range ? { unicodeRange: range } : {});
      document.fonts.add(await face.load());
    }))).catch((e) => { smFontsPromise = null; throw e; });
  }
  return smFontsPromise;
}

function initSignatureMaker() {
  const $ = (id) => document.getElementById(id);
  const pad = $("smPad");
  if (!pad) return;
  const pctx = pad.getContext("2d");
  let mode = "draw";
  let strokes = [];          // [{ color, width, pts: [{x, y, t, p}] }]
  let current = null;
  let font = SM_FONTS[0].family;

  /* ---------- drawing pad ---------- */
  function sizePad() {
    const dpr = window.devicePixelRatio || 1;
    const w = pad.clientWidth || 600, h = pad.clientHeight || 220;
    pad.width = Math.round(w * dpr);
    pad.height = Math.round(h * dpr);
    pctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    redraw(pctx, 1);
  }

  /** Draws all strokes onto ctx, coordinates multiplied by `scale`. */
  function paintStrokes(ctx, scale, list) {
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    for (const s of list) {
      const pts = s.pts;
      ctx.strokeStyle = s.color;
      ctx.fillStyle = s.color;
      if (pts.length === 1) {
        ctx.beginPath();
        ctx.arc(pts[0].x * scale, pts[0].y * scale, (s.width * scale) / 2, 0, Math.PI * 2);
        ctx.fill();
        continue;
      }
      for (let i = 1; i < pts.length; i++) {
        const a = pts[i - 1], b = pts[i];
        const prev = pts[i - 2] || a;
        // Midpoint smoothing: curve from mid(prev,a) to mid(a,b) through a.
        const m1 = { x: (prev.x + a.x) / 2, y: (prev.y + a.y) / 2 };
        const m2 = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
        ctx.lineWidth = b.w * scale;
        ctx.beginPath();
        ctx.moveTo(m1.x * scale, m1.y * scale);
        ctx.quadraticCurveTo(a.x * scale, a.y * scale, m2.x * scale, m2.y * scale);
        ctx.stroke();
      }
      const last = pts[pts.length - 1], before = pts[pts.length - 2];
      ctx.lineWidth = last.w * scale;
      ctx.beginPath();
      ctx.moveTo(((before.x + last.x) / 2) * scale, ((before.y + last.y) / 2) * scale);
      ctx.lineTo(last.x * scale, last.y * scale);
      ctx.stroke();
    }
  }

  function redraw() {
    const w = pad.clientWidth, h = pad.clientHeight;
    pctx.clearRect(0, 0, w, h);
    // Guide line, like the line on a form
    pctx.strokeStyle = "rgba(120,130,150,.35)";
    pctx.setLineDash([6, 6]);
    pctx.lineWidth = 1;
    pctx.beginPath(); pctx.moveTo(16, h * 0.72); pctx.lineTo(w - 16, h * 0.72); pctx.stroke();
    pctx.setLineDash([]);
    paintStrokes(pctx, 1, current ? strokes.concat([current]) : strokes);
    $("smPadHint").hidden = strokes.length > 0 || !!current;
    $("smUndo").disabled = !strokes.length;
    $("smClear").disabled = !strokes.length;
  }

  const point = (e) => {
    const r = pad.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top, t: e.timeStamp, p: e.pointerType === "pen" && e.pressure > 0 ? e.pressure : 0.5 };
  };

  pad.addEventListener("pointerdown", (e) => {
    e.preventDefault();
    pad.setPointerCapture(e.pointerId);
    const base = SM_WIDTH[$("smWidth").value] || SM_WIDTH.medium;
    const p = point(e);
    p.w = base;
    current = { color: SM_INK[$("smColor").value] || SM_INK.black, width: base, pts: [p] };
    redraw();
  });
  pad.addEventListener("pointermove", (e) => {
    if (!current) return;
    e.preventDefault();
    const events = e.getCoalescedEvents ? e.getCoalescedEvents() : [e];
    for (const ev of events.length ? events : [e]) {
      const p = point(ev);
      const last = current.pts[current.pts.length - 1];
      const dist = Math.hypot(p.x - last.x, p.y - last.y);
      if (dist < 0.8) continue;
      const speed = dist / Math.max(1, p.t - last.t);                 // px per ms
      const target = current.width * Math.max(0.55, Math.min(1.25, 1.25 - speed * 0.35)) * (0.6 + p.p * 0.8);
      p.w = last.w * 0.7 + target * 0.3;                              // ease width changes
      current.pts.push(p);
    }
    redraw();
  });
  const end = () => {
    if (!current) return;
    strokes.push(current);
    current = null;
    redraw();
    refresh();
  };
  pad.addEventListener("pointerup", end);
  pad.addEventListener("pointercancel", end);
  pad.style.touchAction = "none";

  $("smUndo").addEventListener("click", () => { strokes.pop(); redraw(); refresh(); });
  $("smClear").addEventListener("click", () => { strokes = []; redraw(); refresh(); });
  window.addEventListener("resize", () => { if (mode === "draw") sizePad(); });

  /* ---------- typed signature ---------- */
  const fontList = $("smFonts");
  function renderFontChoices() {
    const text = $("smText").value.trim() || "Your Name";
    fontList.innerHTML = "";
    SM_FONTS.forEach((f) => {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "sm-font" + (f.family === font ? " on" : "");
      b.setAttribute("aria-pressed", f.family === font ? "true" : "false");
      b.style.fontFamily = `"${f.family}", "Kalam", cursive`;
      b.style.color = SM_INK[$("smColor").value] || SM_INK.black;
      b.textContent = text;
      b.title = f.family;
      b.setAttribute("aria-label", f.family);
      b.setAttribute("translate", "no");
      b.addEventListener("click", () => { font = f.family; renderFontChoices(); refresh(); });
      fontList.appendChild(b);
    });
  }

  /** The signature alone on a transparent canvas, at high resolution. */
  function sourceCanvas() {
    if (mode === "draw") {
      if (!strokes.length) return null;
      const scale = 3;
      const c = document.createElement("canvas");
      c.width = Math.round(pad.clientWidth * scale);
      c.height = Math.round(pad.clientHeight * scale);
      paintStrokes(c.getContext("2d"), scale, strokes);
      return c;
    }
    const text = $("smText").value.trim();
    if (!text) return null;
    const size = 160;
    const c = document.createElement("canvas");
    const ctx = c.getContext("2d");
    const css = `${size}px "${font}", "Kalam", cursive`;
    ctx.font = css;
    const w = Math.ceil(ctx.measureText(text).width + size);
    c.width = Math.min(6000, w);
    c.height = Math.round(size * 2);
    ctx.font = css;
    ctx.fillStyle = SM_INK[$("smColor").value] || SM_INK.black;
    ctx.textBaseline = "middle";
    ctx.fillText(text, size / 2, c.height / 2);
    return c;
  }

  /* ---------- size + output ---------- */
  const readSpec = () => {
    const key = $("smPreset").value;
    const p = SM_PRESETS[key] || SM_PRESETS.custom;
    if (key !== "custom") return { ...p, key };
    const num = (id, d) => Math.max(1, Math.round(+$(id).value || d));
    return { key, width: num("smW", p.width), height: num("smH", p.height), minKB: Math.max(0, +$("smMinKB").value || 0), maxKB: num("smMaxKB", p.maxKB) };
  };

  function refresh() {
    const key = $("smPreset").value;
    const spec = readSpec();
    $("smCustom").hidden = key !== "custom";
    $("smSpec").textContent = `${spec.width}×${spec.height}px · ${spec.minKB}–${spec.maxKB} KB · JPG`;
    $("smOut").classList.remove("show");
    const src = sourceCanvas();
    const box = src && inkBounds(src, 250);
    const preview = $("smPreview");
    $("smMake").disabled = !box;
    $("smPng").disabled = !box;
    $("smEmpty").hidden = !!box;
    preview.hidden = !box;
    if (!box) return;
    const c = containOnWhite(src, spec.width, spec.height, box);
    preview.width = c.width;
    preview.height = c.height;
    preview.getContext("2d").drawImage(c, 0, 0);
  }

  $("smMake").addEventListener("click", async () => {
    const spec = readSpec();
    if (spec.minKB >= spec.maxKB) { showToast("Min KB must be lower than max KB"); return; }
    const src = sourceCanvas();
    const box = src && inkBounds(src, 250);
    if (!box) return;
    const btn = $("smMake");
    btn.disabled = true;
    btn.textContent = "Making…";
    try {
      const canvas = containOnWhite(src, spec.width, spec.height, box);
      const blob = await encodeJpegInBand(canvas, spec.minKB, spec.maxKB);
      const inBand = blob.size >= spec.minKB * 1024 && blob.size <= spec.maxKB * 1000;
      const name = `signature_${spec.width}x${spec.height}.jpg`;
      const url = URL.createObjectURL(blob);
      const checks = [
        { ok: true, label: "Dimensions", value: `<b>${spec.width}×${spec.height}px</b>` },
        { ok: true, label: "Format", value: "<b>JPG</b>, white background" },
        { ok: inBand, label: "File size", value: `<b>${formatKilobytes(blob.size)} KB</b> ${inBand ? "within" : "vs"} ${spec.minKB}–${spec.maxKB} KB` },
      ];
      const out = $("smOut");
      out.innerHTML = `
        <div class="preview">
          <div class="preview-thumb sm-thumb"><img src="${url}" alt="Your signature"></div>
          <ul class="checklist">${checks.map((c) => `
            <li class="check ${c.ok ? "ok" : "warn"}"><span class="ic">${c.ok ? checkmarkIcon() : warningIcon()}</span>
            <span><span class="lbl">${c.label}</span> — <span class="val">${c.value}</span></span></li>`).join("")}</ul>
        </div>
        <div class="act-row">
          <button class="btn primary dl">Download signature</button>
          <span class="note-inline">${name}</span>
        </div>`;
      out.classList.add("show");
      out.querySelector(".dl").onclick = () => {
        triggerDownload(blob, name);
        showToast("Downloaded — upload this one");
        if (typeof gtag === "function") gtag("event", "signature_maker_download", { mode, preset: spec.key });
      };
    } catch (e) {
      showToast("Something went wrong: " + e.message);
    } finally {
      btn.disabled = false;
      btn.textContent = "Make signature";
    }
  });

  $("smPng").addEventListener("click", async () => {
    const src = sourceCanvas();
    const box = src && inkBounds(src, 250);
    if (!box) return;
    const m = Math.round(Math.max(box.w, box.h) * 0.04);
    const c = document.createElement("canvas");
    c.width = box.w + m * 2;
    c.height = box.h + m * 2;
    c.getContext("2d").drawImage(src, box.x, box.y, box.w, box.h, m, m, box.w, box.h);
    triggerDownload(await canvasToBlob(c, "image/png"), "signature_transparent.png");
  });

  /* ---------- tabs + options ---------- */
  function setMode(m) {
    mode = m;
    document.querySelectorAll("#smTabs button").forEach((b) => {
      const on = b.dataset.mode === m;
      b.classList.toggle("on", on);
      b.setAttribute("aria-selected", on ? "true" : "false");
    });
    $("smDrawWrap").hidden = m !== "draw";
    $("smTypeWrap").hidden = m !== "type";
    if (m === "draw") sizePad();
    else {
      smLoadFonts().then(() => { renderFontChoices(); refresh(); }).catch(() => showToast("Could not load the handwriting fonts"));
      renderFontChoices();
    }
    refresh();
  }
  document.querySelectorAll("#smTabs button").forEach((b) => b.addEventListener("click", () => setMode(b.dataset.mode)));
  $("smText").addEventListener("input", () => { renderFontChoices(); refresh(); });
  $("smColor").addEventListener("change", () => {
    const ink = SM_INK[$("smColor").value];
    strokes.forEach((s) => { s.color = ink; });
    redraw();
    renderFontChoices();
    refresh();
  });
  ["smPreset", "smW", "smH", "smMinKB", "smMaxKB"].forEach((id) => $(id).addEventListener("input", refresh));
  $("smPreset").addEventListener("change", refresh);

  sizePad();
  refresh();
}
