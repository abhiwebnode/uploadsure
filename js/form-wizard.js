/*
  form-wizard.js
  --------------
  The document helper: a short questionnaire that ends with every file an
  application needs, at the exact size.

    1. What are you preparing for?  (job / admission / passport & PAN / other)
    2. Which exam?                  (from js/exam-specs.js, built from data/exams.json)
    3. Drop each file               (the exam pages' own engine: renderExamDocs in exam-page.js)

  If the exam isn't listed yet, the user picks what they need (photo,
  signature, thumb, declaration, PDF) and enters the size from their
  notification, with common sizes as one-tap presets.

  Opened by header.js: automatically once on a first visit to the home page,
  from the "Document helper" menu item, or with ?wizard=1 (&exam=slug).
  Nothing is uploaded; everything runs on the device.

  Depends on: utils.js, worker-client.js, exam-specs.js, exam-page.js.
*/

(function () {
  const HI = () => {
    try { const v = localStorage.getItem("uploadsure-lang") || sessionStorage.getItem("uploadsure-lang"); if (v) return v === "hi"; } catch (e) {}
    return document.documentElement.lang === "hi";
  };
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);

  const GROUPS = [
    { id: "job", title: "Government job or recruitment exam", sub: "SSC, UPSC, Banking, Railway, State PSC, Post Office…",
      icon: '<path d="M3 7h18v13H3z"/><path d="M8 7V4h8v3"/>' },
    { id: "admission", title: "Entrance exam or admission", sub: "NEET, JEE, CUET, GATE…",
      icon: '<path d="M2 9l10-5 10 5-10 5z"/><path d="M6 11v5c3 2 9 2 12 0v-5"/>' },
    { id: "id", title: "Passport or PAN card", sub: "Passport Seva, PAN (NSDL / UTIITSL)",
      icon: '<rect x="3" y="5" width="18" height="14" rx="2"/><circle cx="9" cy="12" r="2.5"/><path d="M14 10h4M14 14h3"/>' },
    { id: "other", title: "Something else, or my exam isn't listed", sub: "Enter the size your form asks for",
      icon: '<circle cx="12" cy="12" r="9"/><path d="M9.5 9a2.5 2.5 0 015 0c0 2-2.5 2-2.5 4M12 17h.01"/>' },
  ];

  // Custom path: what the user can prepare, with common sizes from Indian forms.
  const KINDS = {
    photo: { label: "Photo", key: "photo", isPhoto: true, kb: [20, 50], presets: [
      { t: "200 × 230 px (IBPS, SBI)", u: "px", w: 200, h: 230 },
      { t: "413 × 531 px (UPSC, NEET, JEE)", u: "px", w: 413, h: 531 },
      { t: "3.5 × 4.5 cm", u: "cm", w: 3.5, h: 4.5, dpi: 300 },
      { t: "2 × 2 inch (600 × 600 px)", u: "in", w: 2, h: 2, dpi: 300 },
    ] },
    signature: { label: "Signature", key: "signature", kb: [10, 20], presets: [
      { t: "140 × 60 px (IBPS, SBI)", u: "px", w: 140, h: 60 },
      { t: "6 × 2 cm (SSC)", u: "cm", w: 6, h: 2, dpi: 200 },
      { t: "3.5 × 1.5 cm", u: "cm", w: 3.5, h: 1.5, dpi: 200 },
      { t: "400 × 150 px (NEET, CUET)", u: "px", w: 400, h: 150 },
    ] },
    thumb: { label: "Thumb impression", key: "thumb", kb: [20, 50], presets: [
      { t: "240 × 240 px (3 × 3 cm)", u: "px", w: 240, h: 240, dpi: 200 },
    ] },
    declaration: { label: "Handwritten declaration", key: "declaration", kb: [50, 100], presets: [
      { t: "800 × 400 px (10 × 5 cm)", u: "px", w: 800, h: 400, dpi: 200 },
    ] },
    pdf: { label: "Document as PDF", key: "pdf" },
  };

  let root, body, backBtn, history = [], ready = {};

  function build() {
    root = document.createElement("div");
    root.className = "fw-overlay";
    root.innerHTML = `
      <div class="fw-box" role="dialog" aria-modal="true" aria-labelledby="fwTitle">
        <div class="fw-head">
          <h2 id="fwTitle">Get your files ready</h2>
          <button type="button" class="fw-close" aria-label="Close">×</button>
        </div>
        <div class="fw-body"></div>
        <div class="fw-foot">
          <button type="button" class="btn sm fw-back" hidden>← Back</button>
          <span class="fw-privacy">Runs on your device · nothing is uploaded</span>
        </div>
      </div>`;
    document.body.appendChild(root);
    body = root.querySelector(".fw-body");
    backBtn = root.querySelector(".fw-back");
    root.querySelector(".fw-close").onclick = close;
    root.addEventListener("click", (e) => { if (e.target === root) close(); });
    backBtn.onclick = () => { history.pop(); const prev = history.pop(); if (prev) show(prev); };
    document.addEventListener("keydown", (e) => { if (e.key === "Escape" && root && !root.hidden) close(); });
  }

  function show(render) {
    history.push(render);
    backBtn.hidden = history.length < 2;
    body.innerHTML = "";
    render();
    body.scrollTop = 0;
    const f = body.querySelector("input[type=search], button, a");
    if (f && window.matchMedia("(pointer: fine)").matches) f.focus({ preventScroll: true });
  }

  function open(opts = {}) {
    if (!root) build();
    root.hidden = false;
    document.documentElement.classList.add("fw-open");
    history = [];
    const exam = opts.exam && (window.EXAM_SPECS || []).find((e) => e.slug === opts.exam);
    if (exam) show(() => stepExam(exam));
    else show(stepGroup);
    if (typeof gtag === "function") gtag("event", "wizard_open", { auto: !!opts.auto });
  }

  function close() {
    if (!root) return;
    root.hidden = true;
    document.documentElement.classList.remove("fw-open");
  }

  const option = (title, sub, icon, onClick) => {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "fw-opt";
    b.innerHTML = `${icon ? `<span class="fw-ic"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">${icon}</svg></span>` : ""}
      <span class="fw-opt-t"><b>${title}</b>${sub ? `<small>${sub}</small>` : ""}</span>`;
    b.onclick = onClick;
    return b;
  };

  /* ---------- step 1 ---------- */
  function stepGroup() {
    body.insertAdjacentHTML("beforeend", `<p class="fw-q">What are you preparing for?</p><div class="fw-opts"></div>`);
    const list = body.querySelector(".fw-opts");
    GROUPS.forEach((g) => list.appendChild(option(g.title, g.sub, g.icon, () => show(g.id === "other" ? stepKind : () => stepPick(g.id)))));
  }

  /* ---------- step 2 ---------- */
  function docSummary(e) {
    return Object.values(e.docs).map((d) => `${(HI() && d.labelHi ? d.labelHi : d.label).replace(/\s*\(.*\)$/, "")} ${d.minKB}–${d.maxKB} KB`).join(" · ");
  }

  function stepPick(group) {
    const exams = (window.EXAM_SPECS || []).filter((e) => e.group === group);
    body.insertAdjacentHTML("beforeend", `
      <p class="fw-q">Which one?</p>
      <input type="search" class="fw-search" placeholder="Type to search, e.g. SSC, IBPS, NEET" aria-label="Search exams">
      <div class="fw-opts fw-list"></div>`);
    const list = body.querySelector(".fw-list");
    const search = body.querySelector(".fw-search");
    const render = () => {
      const q = search.value.trim().toLowerCase();
      list.innerHTML = "";
      exams.filter((e) => !q || (e.name + " " + e.category).toLowerCase().includes(q))
        .forEach((e) => list.appendChild(option(esc(e.name), esc(docSummary(e)), null, () => show(() => stepExam(e)))));
      list.appendChild(option("My exam isn't in the list", "Enter the size from your notification", GROUPS[3].icon, () => show(stepKind)));
    };
    search.addEventListener("input", render);
    render();
  }

  /* ---------- step 3: the exam's documents ---------- */
  function stepExam(exam) {
    ready = {};
    if (HI()) exam = { ...exam, docs: Object.fromEntries(Object.entries(exam.docs).map(([k, d]) => [k, { ...d, label: d.labelHi || d.label }])) };
    const n = Object.keys(exam.docs).length;
    body.insertAdjacentHTML("beforeend", `
      <p class="fw-q">${esc(exam.name)}</p>
      ${exam.note ? `<p class="fw-note">${esc(HI() && exam.noteHi ? exam.noteHi : exam.note)}</p>` : ""}
      <p class="fw-sub">${n === 1 ? "Drop the file below. It comes out at the exact size and KB the form accepts." : `Drop each of the ${n} files below. Each comes out at the exact size and KB the form accepts.`}</p>
      <div class="pack-body fw-docs"></div>
      <div class="act-row fw-all" hidden><button type="button" class="btn primary">Download all (ZIP)</button></div>
      <p class="fw-more"><a href="${esc(exam.page)}">Full ${esc(exam.name)} page: sizes, rules and FAQ →</a></p>`);
    const docs = body.querySelector(".fw-docs");
    const all = body.querySelector(".fw-all");
    renderExamDocs(exam, docs, {
      onReady: (key, blob, filename) => {
        ready[key] = { name: filename, blob };
        all.hidden = Object.keys(ready).length < 2;
      },
    });
    all.querySelector("button").onclick = async () => {
      triggerDownload(await makeZip(Object.values(ready)), `${exam.fileBase}_documents.zip`);
      if (typeof gtag === "function") gtag("event", "wizard_zip", { exam: exam.slug, files: Object.keys(ready).length });
    };
    if (typeof gtag === "function") gtag("event", "wizard_exam", { exam: exam.slug });
  }

  /* ---------- custom: what do you need? ---------- */
  function stepKind() {
    body.insertAdjacentHTML("beforeend", `<p class="fw-q">What do you need to prepare?</p><div class="fw-opts fw-grid"></div>`);
    const list = body.querySelector(".fw-opts");
    Object.values(KINDS).forEach((k) => list.appendChild(option(k.label, "", null, () => show(() => (k.key === "pdf" ? stepPdf() : stepSize(k))))));
  }

  /* ---------- custom: what size? ---------- */
  function stepSize(kind) {
    body.insertAdjacentHTML("beforeend", `
      <p class="fw-q">What size does your form ask for?</p>
      <p class="fw-sub">Tap a common size, or type the numbers from your notification.</p>
      <div class="fw-chips"></div>
      <div class="fw-fields">
        <div class="field"><label for="fwW">Width</label><input type="number" id="fwW" min="0.1" step="any"></div>
        <div class="field"><label for="fwH">Height</label><input type="number" id="fwH" min="0.1" step="any"></div>
        <div class="field"><label for="fwU">Unit</label><select id="fwU"><option value="px">Pixels</option><option value="cm">cm</option><option value="mm">mm</option><option value="in">Inches</option></select></div>
        <div class="field"><label for="fwDpi">DPI</label><select id="fwDpi"><option value="">—</option><option>100</option><option>150</option><option>200</option><option>300</option></select></div>
        <div class="field"><label for="fwMin">Min KB</label><input type="number" id="fwMin" min="0" value="${kind.kb[0]}"></div>
        <div class="field"><label for="fwMax">Max KB</label><input type="number" id="fwMax" min="1" value="${kind.kb[1]}"></div>
      </div>
      <p class="fw-px" aria-live="polite"></p>
      <div class="act-row"><button type="button" class="btn primary fw-go">Continue</button></div>`);
    const $ = (id) => body.querySelector("#" + id);
    const chips = body.querySelector(".fw-chips");
    const pxOf = () => {
      const u = $("fwU").value, dpi = +$("fwDpi").value || 300;
      const per = { px: 0, cm: 2.54, mm: 25.4, in: 1 }[u];
      const f = (v) => (per ? Math.round((v / per) * dpi) : Math.round(v));
      return { w: f(+$("fwW").value), h: f(+$("fwH").value), dpi: +$("fwDpi").value || (u === "px" ? 0 : 300) };
    };
    const update = () => {
      const p = pxOf();
      body.querySelector(".fw-px").textContent = p.w > 0 && p.h > 0 ? `= ${p.w} × ${p.h} pixels${p.dpi ? ` at ${p.dpi} DPI` : ""}` : "";
    };
    kind.presets.forEach((p) => {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "fw-chip";
      b.textContent = p.t;
      b.onclick = () => {
        $("fwW").value = p.w; $("fwH").value = p.h; $("fwU").value = p.u; $("fwDpi").value = p.dpi ? String(p.dpi) : "";
        chips.querySelectorAll(".fw-chip").forEach((c) => c.classList.toggle("on", c === b));
        update();
      };
      chips.appendChild(b);
    });
    ["fwW", "fwH", "fwU", "fwDpi"].forEach((id) => $(id).addEventListener("input", update));
    ["fwU", "fwDpi"].forEach((id) => $(id).addEventListener("change", update));
    chips.firstChild.click();
    $("fwU").addEventListener("change", () => { if ($("fwU").value !== "px" && !$("fwDpi").value) { $("fwDpi").value = "300"; update(); } });

    body.querySelector(".fw-go").onclick = () => {
      const p = pxOf();
      const minKB = Math.max(0, +$("fwMin").value || 0), maxKB = +$("fwMax").value || 0;
      if (!(p.w >= 20 && p.h >= 20 && p.w <= 6000 && p.h <= 6000)) { showToast("Enter a width and height first"); return; }
      if (!maxKB || minKB >= maxKB) { showToast("Min KB must be lower than max KB"); return; }
      const exam = {
        slug: "custom", name: "your form", fileBase: "my_form",
        docs: { [kind.key]: { label: kind.label, width: p.w, height: p.h, minKB, maxKB, targetKB: (minKB + maxKB) / 2, isPhoto: !!kind.isPhoto, dpi: p.dpi || undefined } },
      };
      show(() => stepCustomDoc(exam, kind));
      if (typeof gtag === "function") gtag("event", "wizard_custom", { kind: kind.key, w: p.w, h: p.h, maxKB });
    };
  }

  function stepCustomDoc(exam, kind) {
    const d = exam.docs[kind.key];
    body.insertAdjacentHTML("beforeend", `
      <p class="fw-q">${esc(kind.label)}: ${d.width} × ${d.height} px, ${d.minKB}–${d.maxKB} KB</p>
      <div class="pack-body fw-docs"></div>
      <div class="act-row"><button type="button" class="btn fw-another">+ Prepare another file</button></div>`);
    renderExamDocs(exam, body.querySelector(".fw-docs"));
    body.querySelector(".fw-another").onclick = () => show(stepKind);
  }

  /* ---------- custom: PDF ---------- */
  function stepPdf() {
    body.insertAdjacentHTML("beforeend", `
      <p class="fw-q">What is the largest PDF the form accepts?</p>
      <div class="fw-chips">${[100, 200, 300, 500, 1024].map((k) => `<button type="button" class="fw-chip" data-kb="${k}">${k === 1024 ? "1 MB" : k + " KB"}</button>`).join("")}</div>
      <div class="fw-fields"><div class="field"><label for="fwPdfKB">Max size (KB)</label><input type="number" id="fwPdfKB" min="10" value="200"></div></div>
      <div class="act-row"><button type="button" class="btn primary fw-go">Open the PDF compressor</button></div>
      <p class="fw-sub">Photos of documents? Make them one PDF with <a href="jpg-to-pdf.html">JPG to PDF</a> or the <a href="ai-tools.html#t-doc-scan">Document Scanner</a> first. Several PDFs? <a href="merge-pdf.html">Merge them</a>.</p>`);
    body.querySelectorAll(".fw-chip").forEach((b) => (b.onclick = () => { body.querySelector("#fwPdfKB").value = b.dataset.kb; }));
    body.querySelector(".fw-go").onclick = () => {
      const kb = Math.round(+body.querySelector("#fwPdfKB").value || 200);
      location.href = `compress-pdf-to-200kb.html?kb=${kb}`;
    };
  }

  window.UploadSureWizard = { open, close };
})();
