/*
  photo-sign-join.js
  ------------------
  "Photo and signature in one image" (photo-signature-joiner.html): puts
  the signature below the photo in a single JPG, as a few recruitment
  forms ask, at the exact pixel size and inside the KB range.

  Layout (width × height): the photo is cover-cropped into the top part
  (biased to the top so the head is never cut), a thin rule separates it
  from the signature area, and the signature is trimmed to its ink and
  centred in that area, optionally inside a box.

  A phone photo of a signature on paper can be cleaned first (white paper,
  dark ink) with the same cleaner as the exam pages; that code
  (upload-ai-checks.js) is loaded only when needed.

  Depends on: utils.js (loadImageFromFile, inkBounds, containOnWhite,
  encodeJpegInBand, triggerDownload, formatKilobytes, showToast,
  bindDropZone, checkmarkIcon, warningIcon), worker-client.js.
*/

const PJ_SHARE = { small: 0.22, medium: 0.28, large: 0.35 };

let pjAiPromise = null;
function pjLoadCleaner() {
  if (window.UploadSureAI) return Promise.resolve(window.UploadSureAI);
  if (!pjAiPromise) {
    pjAiPromise = new Promise((resolve, reject) => {
      const s = document.createElement("script");
      s.src = "js/upload-ai-checks.js";
      s.onload = () => resolve(window.UploadSureAI);
      s.onerror = () => { pjAiPromise = null; reject(new Error("Could not load the clean-up tool")); };
      document.head.appendChild(s);
    });
  }
  return pjAiPromise;
}

/** Builds the joined picture on a canvas of exactly width × height. */
function pjCompose(photo, sign, o) {
  const { width, height, share, border } = o;
  const c = document.createElement("canvas");
  c.width = width; c.height = height;
  const ctx = c.getContext("2d");
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, width, height);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";

  const sigH = Math.max(Math.round(height * share), 24);
  const photoH = height - sigH;
  if (photo) {
    const k = Math.max(width / photo.width, photoH / photo.height);
    const cw = width / k, ch = photoH / k;
    ctx.drawImage(photo, (photo.width - cw) / 2, (photo.height - ch) * 0.35, cw, ch, 0, 0, width, photoH);
  }
  const line = Math.max(1, Math.round(height / 400));
  ctx.fillStyle = "#000";
  ctx.fillRect(0, photoH, width, line);

  if (sign) {
    const m = Math.max(2, Math.round(width * 0.03));
    const bx = m, by = photoH + line + m, bw = width - m * 2, bh = sigH - line - m * 2;
    if (border) {
      ctx.strokeStyle = "#000";
      ctx.lineWidth = line;
      ctx.strokeRect(bx + line / 2, by + line / 2, bw - line, bh - line);
    }
    const box = inkBounds(sign, 200) || { x: 0, y: 0, w: sign.width, h: sign.height };
    const fit = containOnWhite(sign, Math.max(1, Math.round(bw - line * 4)), Math.max(1, Math.round(bh - line * 4)), box, 0.06);
    ctx.drawImage(fit, bx + line * 2, by + line * 2);
  }
  return c;
}

function initPhotoSignJoin() {
  const $ = (id) => document.getElementById(id);
  if (!$("pjPhotoDrop")) return;
  let photo = null, signRaw = null, signClean = null, cleanNote = "";

  const toCanvas = (img) => {
    const c = document.createElement("canvas");
    c.width = img.naturalWidth || img.width;
    c.height = img.naturalHeight || img.height;
    const ctx = c.getContext("2d");
    ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, c.width, c.height);
    ctx.drawImage(img, 0, 0);
    return c;
  };

  const readOpts = () => {
    const num = (id, d) => Math.max(1, Math.round(+$(id).value || d));
    return {
      width: num("pjW", 300), height: num("pjH", 450),
      minKB: Math.max(0, +$("pjMinKB").value || 0), maxKB: num("pjMaxKB", 50),
      share: PJ_SHARE[$("pjShare").value] || PJ_SHARE.medium,
      border: $("pjBorder").checked,
    };
  };

  const signature = () => ($("pjClean").checked && signClean) ? signClean : signRaw;

  function render() {
    const o = readOpts();
    $("pjSpec").textContent = `${o.width}×${o.height}px · ${o.minKB}–${o.maxKB} KB · JPG`;
    $("pjOut").classList.remove("show");
    const ready = photo && signRaw;
    $("pjMake").disabled = !ready;
    $("pjHint").textContent = ready ? "" : !photo ? "Add your photo." : "Add your signature.";
    if (!photo && !signRaw) return;
    const c = pjCompose(photo, signature(), o);
    const pv = $("pjPreview");
    pv.width = c.width; pv.height = c.height;
    pv.getContext("2d").drawImage(c, 0, 0);
    pv.hidden = false;
    $("pjEmpty").hidden = true;
  }

  async function cleanSignature() {
    signClean = null; cleanNote = "";
    if (!signRaw || !$("pjClean").checked) return;
    try {
      const AI = await pjLoadCleaner();
      const o = readOpts();
      const sigH = Math.max(Math.round(o.height * o.share), 24);
      const res = AI.cleanSignatureImage(signRaw, { aspect: o.width / sigH });
      if (!res.noInk) { signClean = res.canvas; cleanNote = `paper & shadows removed · ${res.ink} ink`; }
      else cleanNote = "no clear ink found — used your signature as is";
    } catch (e) {
      cleanNote = "clean-up not available — used your signature as is";
    }
  }

  bindDropZone($("pjPhotoDrop"), $("pjPhotoFile"), async (file) => {
    try {
      photo = await loadImageFromFile(file);
      $("pjPhotoDrop").querySelector(".t").textContent = "Replace photo";
      render();
    } catch (e) { showToast("Could not read that photo — try a JPG or PNG"); }
  });
  bindDropZone($("pjSignDrop"), $("pjSignFile"), async (file) => {
    try {
      signRaw = toCanvas(await loadImageFromFile(file));
      $("pjSignDrop").querySelector(".t").textContent = "Replace signature";
      await cleanSignature();
      render();
    } catch (e) { showToast("Could not read that signature — try a JPG or PNG"); }
  });
  $("pjClean").addEventListener("change", async () => { await cleanSignature(); render(); });
  ["pjW", "pjH", "pjMinKB", "pjMaxKB"].forEach((id) => $(id).addEventListener("input", render));
  ["pjShare", "pjBorder"].forEach((id) => $(id).addEventListener("change", render));

  $("pjMake").addEventListener("click", async () => {
    const o = readOpts();
    if (o.minKB >= o.maxKB) { showToast("Min KB must be lower than max KB"); return; }
    const btn = $("pjMake");
    btn.disabled = true;
    btn.textContent = "Making…";
    try {
      const canvas = pjCompose(photo, signature(), o);
      const blob = await encodeJpegInBand(canvas, o.minKB, o.maxKB);
      const inBand = blob.size >= o.minKB * 1024 && blob.size <= o.maxKB * 1000;
      const name = `photo_signature_${o.width}x${o.height}.jpg`;
      const checks = [
        { ok: true, label: "Dimensions", value: `<b>${o.width}×${o.height}px</b>` },
        { ok: true, label: "Format", value: "<b>JPG</b>" },
        { ok: inBand, label: "File size", value: `<b>${formatKilobytes(blob.size)} KB</b> ${inBand ? "within" : "vs"} ${o.minKB}–${o.maxKB} KB` },
      ];
      if (cleanNote && $("pjClean").checked) checks.push({ ok: !/as is/.test(cleanNote), label: "Signature", value: cleanNote });
      const out = $("pjOut");
      out.innerHTML = `
        <div class="preview">
          <div class="preview-thumb"><img src="${URL.createObjectURL(blob)}" alt="Photo with signature below"></div>
          <ul class="checklist">${checks.map((c) => `
            <li class="check ${c.ok ? "ok" : "warn"}"><span class="ic">${c.ok ? checkmarkIcon() : warningIcon()}</span>
            <span><span class="lbl">${c.label}</span> — <span class="val">${c.value}</span></span></li>`).join("")}</ul>
        </div>
        <div class="act-row">
          <button class="btn primary dl">Download image</button>
          <span class="note-inline">${name}</span>
        </div>`;
      out.classList.add("show");
      out.querySelector(".dl").onclick = () => {
        triggerDownload(blob, name);
        showToast("Downloaded — upload this one");
        if (typeof gtag === "function") gtag("event", "photo_sign_join_download");
      };
    } catch (e) {
      showToast("Something went wrong: " + e.message);
    } finally {
      btn.disabled = false;
      btn.textContent = "Make image";
    }
  });

  render();
}
