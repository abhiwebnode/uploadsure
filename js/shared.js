/*
  shared.js
  ---------
  Landing page for files shared to UploadSure from the Android share
  sheet (manifest "share_target"). service-worker.js parks the files in
  the "uploadsure-share" cache; this page shows them and offers tools
  that accept that type. Choosing one opens the tool page with
  ?shared=1, where deliverSharedFiles() (pwa-install.js) loads the
  files into that tool's file input. Nothing is uploaded.
*/
(function () {
  "use strict";

  const IMAGE_TOOLS = [
    { label: "Compress to a KB limit", href: "image-tools.html#t-compress" },
    { label: "Resize to exact pixels", href: "image-tools.html#t-resize" },
    { label: "Crop", href: "image-tools.html#t-crop" },
    { label: "Passport / ID photo", href: "ai-tools.html#t-passport" },
    { label: "Check photo for rejection reasons", href: "ai-tools.html#t-photo-check" },
    { label: "Clean up a signature", href: "ai-tools.html#t-sig-clean" },
    { label: "Scan a document", href: "ai-tools.html#t-doc-scan", input: "scanFile" },
    { label: "Remove background", href: "ai-tools.html#t-ai-bg" },
    { label: "Hide details (Aadhaar, phone…)", href: "pdf-tools.html#t-redact" },
    { label: "Images → one PDF", href: "image-tools.html#t-i2pdf" },
    { label: "Convert format", href: "image-tools.html#t-convert" },
  ];
  const PDF_TOOLS = [
    { label: "Compress PDF", href: "pdf-tools.html#t-pdfcompress" },
    { label: "Merge PDFs", href: "pdf-tools.html#t-merge" },
    { label: "Split / extract pages", href: "pdf-tools.html#t-split" },
    { label: "Hide details (Aadhaar, phone…)", href: "pdf-tools.html#t-redact" },
    { label: "PDF → JPG", href: "pdf-tools.html#t-pdf2jpg" },
    { label: "Sign PDF", href: "pdf-tools.html#t-sign-pdf", input: "spPdfFile" },
    { label: "Rotate PDF", href: "pdf-tools.html#t-rotate-pdf" },
  ];

  async function readShared() {
    if (!("caches" in window)) return [];
    const cache = await caches.open("uploadsure-share");
    const keys = await cache.keys();
    keys.sort((a, b) => a.url.localeCompare(b.url, undefined, { numeric: true }));
    const out = [];
    for (const req of keys) {
      const res = await cache.match(req);
      const blob = await res.blob();
      const name = decodeURIComponent(res.headers.get("X-File-Name") || "shared-file");
      out.push(new File([blob], name, { type: blob.type || res.headers.get("Content-Type") || "" }));
    }
    return out;
  }

  const isPdf = (f) => f.type === "application/pdf" || /\.pdf$/i.test(f.name);
  const isImage = (f) => f.type.startsWith("image/") || /\.(jpe?g|png|webp|gif|bmp|heic)$/i.test(f.name);

  function toolLink(tool) {
    const [page, hash] = tool.href.split("#");
    const q = "?shared=1" + (tool.input ? "&input=" + encodeURIComponent(tool.input) : "");
    const a = document.createElement("a");
    a.className = "shared-tool";
    a.href = page + q + "#" + hash;
    a.textContent = tool.label;
    return a;
  }

  function group(title, tools) {
    const wrap = document.createElement("div");
    wrap.className = "shared-group";
    const h = document.createElement("h2");
    h.textContent = title;
    const list = document.createElement("div");
    list.className = "shared-tool-list";
    tools.forEach((t) => list.appendChild(toolLink(t)));
    wrap.append(h, list);
    return wrap;
  }

  async function init() {
    const files = await readShared().catch(() => []);
    const listEl = document.getElementById("sharedFiles");
    const toolsEl = document.getElementById("sharedTools");
    if (!files.length) { document.getElementById("sharedEmpty").hidden = false; return; }

    for (const f of files) {
      const li = document.createElement("li");
      if (isImage(f)) {
        const img = document.createElement("img");
        img.src = URL.createObjectURL(f);
        img.alt = "";
        li.appendChild(img);
      } else {
        const badge = document.createElement("span");
        badge.className = "shared-badge";
        badge.textContent = isPdf(f) ? "PDF" : "FILE";
        li.appendChild(badge);
      }
      const meta = document.createElement("span");
      meta.className = "shared-meta";
      meta.textContent = `${f.name} · ${formatKilobytes(f.size)} KB`;
      li.appendChild(meta);
      listEl.appendChild(li);
    }

    const hasPdf = files.some(isPdf);
    const hasImage = files.some(isImage);
    if (hasImage) toolsEl.appendChild(group(hasPdf ? "For the image(s)" : "Choose a tool", IMAGE_TOOLS));
    if (hasPdf) toolsEl.appendChild(group(hasImage ? "For the PDF(s)" : "Choose a tool", PDF_TOOLS));
    if (!hasPdf && !hasImage) {
      document.getElementById("sharedEmpty").hidden = false;
      document.querySelector("#sharedEmpty p").textContent = "UploadSure works with photos and PDFs. This file type isn't supported yet.";
    }
  }

  init();
})();
