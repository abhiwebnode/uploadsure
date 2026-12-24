#!/usr/bin/env node
/*
  build-exam-pages.mjs
  --------------------
  Generates one SEO landing page per exam from data/exams.json,
  plus a hub page (exam-photo-size.html) and sitemap entries.

  Run from repo root:   node tools/build-exam-pages.mjs
  Also writes js/exam-specs.js (used by the document helper). To update
  only that file:        node tools/build-exam-pages.mjs --specs
  Edit specs in data/exams.json, re-run, commit. No dependencies.
*/

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const SITE = "https://www.uploadsure.in";
const DEFAULT_YEAR = 2026;
const TODAY = new Date().toISOString().slice(0, 10);
const HUB = "exam-photo-size.html";
const HUB_HI = "exam-photo-size-hindi.html";

const DOC_LABELS = {
  photo: "Photograph", postcardPhoto: "Postcard photo (4×6 in)", signature: "Signature",
  thumb: "Left thumb impression", declaration: "Handwritten declaration", photoId: "Photo ID",
};
const DOC_LABELS_HI = {
  photo: "फोटो", postcardPhoto: "पोस्टकार्ड फोटो (4×6 इंच)", signature: "सिग्नेचर",
  thumb: "बाएँ अंगूठे का निशान", declaration: "हाथ से लिखा घोषणा-पत्र", photoId: "फोटो पहचान पत्र",
};
const PHOTO_KEYS = new Set(["photo", "postcardPhoto"]);

const data = JSON.parse(fs.readFileSync(path.join(ROOT, "data/exams.json"), "utf8"));
const bySlug = Object.fromEntries(data.exams.map((e) => [e.slug, e]));

const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/* ---------- normalise each exam ---------- */
const exams = data.exams.map((e) => {
  const docsRaw = e.docs || bySlug[e.sameAs].docs;
  const docs = {};
  for (const [k, d] of Object.entries(docsRaw)) {
    docs[k] = { ...d, label: d.label || DOC_LABELS[k] || k, labelHi: d.labelHi || DOC_LABELS_HI[k] || k, isPhoto: PHOTO_KEYS.has(k) };
  }
  const year = (e.name.match(/20\d\d/) || [])[0] || DEFAULT_YEAR;
  const hasPhoto = Object.keys(docs).some((k) => PHOTO_KEYS.has(k));
  const kind = hasPhoto ? "Photo & Signature" : "Signature";
  // What people type: "ibps po photo and signature size", "upsc photo size".
  const plainName = e.name.replace(/\s*20\d\d\b/, "");
  const seoName = e.seoName || plainName.replace(/\s*\(.*\)$/, "");
  const kindHi = hasPhoto ? "फोटो और सिग्नेचर" : "सिग्नेचर";
  return { ...e, docs, year, kind, kindHi, plainName, seoName, file: `${e.slug}.html`,
    fileHi: e.noHindi ? null : `${e.slug}-hindi.html`,
    fileBase: e.slug.replace(/-(photo-signature|signature|photo)$/, "").replace(/-/g, "_") };
});

const examsHi = () => exams.filter((e) => e.fileHi);

/* ---------- copy helpers ---------- */
function sizeLine(d) {
  let px = `${d.width}×${d.height} px`;
  if (d.mode === "range" && d.pxHeight) return `${d.pxRange.join("–")} × ${d.pxHeight.join("–")} px (we output ${d.width}×${d.height})`;
  if (d.mode === "range") px = `${d.minWidth ?? d.pxRange?.[0]}–${d.maxWidth ?? d.pxRange?.[1]} px wide (we output ${d.width}×${d.height})`;
  if (d.mode === "min") px = `at least ${d.minWidth}×${d.minHeight} px (we output ${d.width}×${d.height})`;
  if (d.mode === "none") px = `no pixel size set (we output ${d.width}×${d.height})`;
  if (d.mode === "own") px = `${d.officialPx} px preferred (we output ${d.width}×${d.height} so it stays readable)`;
  if (d.mode === "preferred") px += " (preferred)";
  if (d.mode === "exact") px += " (exact — strictly checked)";
  return px;
}

function sizeLineHi(d) {
  const made = `(हम ${d.width}×${d.height} बनाते हैं)`;
  if (d.mode === "range" && d.pxHeight) return `${d.pxRange.join("–")} × ${d.pxHeight.join("–")} px ${made}`;
  if (d.mode === "range") return `${d.minWidth ?? d.pxRange?.[0]}–${d.maxWidth ?? d.pxRange?.[1]} px चौड़ा ${made}`;
  if (d.mode === "min") return `कम से कम ${d.minWidth}×${d.minHeight} px ${made}`;
  if (d.mode === "none") return `कोई पिक्सेल साइज तय नहीं ${made}`;
  if (d.mode === "own") return `${d.officialPx} px सुझाया गया (हम ${d.width}×${d.height} बनाते हैं ताकि साफ़ पढ़ा जाए)`;
  if (d.mode === "preferred") return `${d.width}×${d.height} px (सुझाया गया)`;
  if (d.mode === "exact") return `${d.width}×${d.height} px (बिल्कुल यही — सख़्ती से जाँचा जाता है)`;
  return `${d.width}×${d.height} px`;
}

function faqForHi(e) {
  const q = [];
  const n = e.name.replace(/\s*\(.*\)$/, "");
  for (const [k, d] of Object.entries(e.docs)) {
    if (!d.width && k !== "photoId") continue;
    q.push([`${n} के लिए ${d.labelHi} का साइज क्या है?`,
      `${d.labelHi}: ${d.minKB}–${d.maxKB} KB, JPG फ़ॉर्मेट${d.width ? `, ${sizeLineHi(d)}` : ""}।${d.notesHi ? " " + d.notesHi : ""}`]);
  }
  if (e.livePhoto) q.unshift([`क्या ${n} के लिए फोटो अपलोड करनी होती है?`, e.docs.photo
    ? `हाँ। ${n} दोनों माँगता है। आपको फोटो की फ़ाइल अपलोड करनी है (${e.docs.photo.minKB}–${e.docs.photo.maxKB} KB, JPG), और फ़ॉर्म वेबकैम या फ़ोन कैमरे से एक लाइव फोटो भी लेता है। दोनों साफ़ होनी चाहिए, इसलिए सादे सफ़ेद बैकग्राउंड पर अपनी हाल की फोटो इस्तेमाल करें।`
    : `नहीं। ${n} फ़ॉर्म भरते समय वेबकैम या फ़ोन कैमरे से आपकी फोटो लाइव लेता है। आपको सिर्फ़ स्कैन किया हुआ सिग्नेचर अपलोड करना है।`]);
  for (const f of e.faqs || []) q.push([f.qHi, f.aHi]);
  q.push([`साइज बदलने के बाद भी ${n} पर अपलोड फ़ेल क्यों होता है?`,
    `पोर्टल फ़ाइल साइज की न्यूनतम और अधिकतम, दोनों सीमाएँ जाँचते हैं। बहुत छोटी फ़ाइल भी उतनी ही रिजेक्ट होती है जितनी बहुत बड़ी। यह टूल दोनों सीमाओं के अंदर फ़ाइल बनाता है। यह भी देखें कि फ़ाइल असली JPG हो, नाम बदला हुआ PNG नहीं।`]);
  q.push([`क्या मेरी फोटो आपके सर्वर पर अपलोड होती है?`,
    `नहीं। सब कुछ आपके ब्राउज़र के अंदर होता है। आपकी फ़ाइलें आपके डिवाइस से बाहर नहीं जातीं।`]);
  return q;
}

function faqFor(e) {
  const q = [];
  const n = e.name.replace(/\s*\(.*\)$/, "");
  for (const [k, d] of Object.entries(e.docs)) {
    if (!d.width && k !== "photoId") continue;
    q.push([`What is the ${n} ${d.label.charAt(0).toLowerCase() + d.label.slice(1)} size?`,
      `${d.label}: ${d.minKB}–${d.maxKB} KB, JPG format${d.width ? `, ${sizeLine(d)}` : ""}.${d.notes ? " " + d.notes : ""}`]);
  }
  if (e.livePhoto) q.unshift([`Do I need to upload a photo for ${n}?`, e.docs.photo
    ? `Yes. ${n} asks for both. You upload a photograph file (${e.docs.photo.minKB}–${e.docs.photo.maxKB} KB, JPG), and the form also captures a live photo through your webcam or phone camera. Both must be clear, so use a recent photo of yourself on a plain white background.`
    : `No. ${n} captures your photo live through webcam or phone camera during the application. You only need to upload the scanned signature.`]);
  for (const f of e.faqs || []) q.push([f.q, f.a]);
  q.push([`Why does my ${n} upload fail even after resizing?`,
    `Portals check both a minimum and a maximum file size. A file that is too small is rejected just like one that is too big. This tool hits both ends of the range. Also make sure the file is a real JPG, not a renamed PNG.`]);
  q.push([`Is my photo uploaded to your server?`,
    `No. Everything runs inside your browser. Your files never leave your device.`]);
  return q;
}

/* ---------- shared HTML pieces ---------- */
/* hreflang pair: [englishUrl, hindiUrl|null]. */
const alternates = ([en, hi]) => !hi ? "" : `
<link rel="alternate" hreflang="en-IN" href="${en}">
<link rel="alternate" hreflang="hi-IN" href="${hi}">
<link rel="alternate" hreflang="x-default" href="${en}">`;

const head = ({ title, desc, url, schema, lang = "en", pair = [url, null] }) => `<!DOCTYPE html>
<html lang="${lang}" data-theme="light">
<head>
<script>(function(){try{var t=localStorage.getItem("uploadsure-theme");if(t==="light"||t==="dark")document.documentElement.setAttribute("data-theme",t);}catch(e){}})();</script>
<script src="js/cookie-consent.js"></script>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>${esc(title)}</title>
<meta name="description" content="${esc(desc)}">
<meta name="robots" content="index, follow">
<link rel="canonical" href="${url}">${alternates(pair)}
<meta property="og:type" content="website">
<meta property="og:site_name" content="UploadSure">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(desc)}">
<meta property="og:url" content="${url}">
<meta property="og:image" content="${SITE}/assets/og/application-pack.webp">
<meta property="og:locale" content="${lang === "hi" ? "hi_IN" : "en_IN"}">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:site" content="@uploadsure">
<link rel="icon" type="image/x-icon" href="/assets/logo/favicon.ico">
<link rel="icon" type="image/png" sizes="32x32" href="/assets/logo/favicon-32x32.png">
<link rel="apple-touch-icon" sizes="180x180" href="/assets/logo/apple-touch-icon.png">
<link rel="manifest" href="/manifest.json">
<meta name="theme-color" content="#134A72">
<link rel="stylesheet" href="styles.css">
<script type="application/ld+json">
${JSON.stringify(schema, null, 1)}
</script>
<script src="js/i18n.js"></script>
</head>
<body>
<div id="site-header"></div>
<script src="js/header.js"></script>
<main>
<div class="wrap">`;

const tail = (extraScripts = "", init = "", withUtils = true) => `
</div>
</main>
<div id="site-footer"></div>
<script src="js/footer.js"></script>
<div id="toast" role="status" aria-live="polite"></div>
${withUtils ? '<script src="js/utils.js"></script>' : ""}
<script src="js/pwa-install.js"></script>
${extraScripts}
<script>
initThemeToggle();
initPwaInstall();
initScrollToTop();
${init}
</script>
<script src="js/search.js"></script>
<script src="js/sticky-header.js"></script>
</body>
</html>
`;

const crumbs = (items) => ({
  "@type": "BreadcrumbList",
  itemListElement: items.map(([name, item], i) => ({ "@type": "ListItem", position: i + 1, name, item })),
});

/* ---------- exam page ---------- */
function examPage(e) {
  const url = `${SITE}/${e.file}`;
  const docs = Object.entries(e.docs);
  const toolDocs = docs.filter(([, d]) => d.width);
  const ph = e.docs.photo;
  const kindWords = e.kind.replace("&", "and");
  const fixedPx = (d) => d.mode === "exact" || d.mode === "preferred";
  const main = toolDocs[0][1];
  const mainSpec = `${fixedPx(main) ? `${main.width}×${main.height}, ` : ""}${main.minKB}–${main.maxKB} KB`;
  const title = `${e.seoName} ${kindWords} Size ${e.year}: ${mainSpec} – Resizer`;
  const docLine = ([, d]) => `${d.label.replace(/\s*\(.*\)$/, "")} ${fixedPx(d) ? `${d.width}×${d.height} px, ` : ""}${d.minKB}–${d.maxKB} KB`;
  const description = `${e.seoName} ${kindWords.toLowerCase()} size ${e.year}: ${[...new Set(toolDocs.map(docLine))].slice(0, 3).join("; ")}, JPG. Resize yours to the exact size free; works offline, files never leave your phone.`;
  const faq = faqFor(e);

  const schema = {
    "@context": "https://schema.org",
    "@graph": [
      { "@type": "WebPage", "@id": `${url}#webpage`, url, name: title, description, inLanguage: "en-IN",
        dateModified: TODAY,
        breadcrumb: crumbs([["Home", `${SITE}/`], ["Exam Photo Size", `${SITE}/${HUB}`], [e.name, url]]) },
      { "@type": "SoftwareApplication", name: `${e.name} Photo & Signature Resizer`, url,
        applicationCategory: "UtilitiesApplication", operatingSystem: "Any (runs in browser)",
        offers: { "@type": "Offer", price: "0", priceCurrency: "INR" } },
      { "@type": "FAQPage", mainEntity: faq.map(([q, a]) => ({ "@type": "Question", name: q, acceptedAnswer: { "@type": "Answer", text: a } })) },
    ],
  };

  const spec = { slug: e.slug, name: e.name, fileBase: e.fileBase,
    docs: Object.fromEntries(toolDocs.map(([k, d]) => [k, { label: d.label, width: d.width, height: d.height,
      minKB: d.minKB, maxKB: d.maxKB, targetKB: d.targetKB, isPhoto: d.isPhoto, dpi: d.dpi, saveAs: d.saveAs }])) };

  const related = exams.filter((x) => x.slug !== e.slug)
    .sort((a, b) => (b.category === e.category) - (a.category === e.category)).slice(0, 6);

  return head({ title, desc: description, url, schema, pair: [url, e.fileHi && `${SITE}/${e.fileHi}`] }) + `
  <div class="crumbs-row">
    <nav class="exam-crumbs" aria-label="Breadcrumb"><a href="index.html">Home</a> / <a href="${HUB}">Exam photo size</a> / <span>${esc(e.name)}</span></nav>
  </div>

  <section class="block" id="tool">
    <div class="sec-head">
      <span class="sec-num">${esc(e.category)}</span>
      <div>
        <h1>${esc(e.plainName)} ${esc(kindWords)} Size ${e.year} &amp; Resizer</h1>
        <p>Upload any photo. Get a file at the exact size and KB the ${esc(e.name)} portal accepts.</p>
      </div>
    </div>

${e.nameDate ? `    <div class="exam-note"><b>Name and date on the photo.</b> ${esc(e.name)} wants your name and the date the photo was taken ${e.nameDate === "anywhere" ? "on the photo" : "printed at the bottom of the photo"}. Make it with <a href="photo-with-name-and-date.html">Photo with name and date</a>, then use it below.</div>\n` : ""}${e.bothThumbs ? `    <div class="exam-note"><b>Both thumbs.</b> ${esc(e.name)} asks for the left and the right thumb impression as separate files. Use the thumb box below twice, once for each.</div>\n` : ""}    ${e.livePhoto ? (e.docs.photo
      ? `<div class="exam-note"><b>Upload a photo and take a live one.</b> ${esc(e.name)} asks you to upload a photograph file and also captures a live photo through webcam or phone camera during the form. Both must be clear, so use a recent photo. Make the files below.</div>`
      : `<div class="exam-note"><b>Photo is captured live.</b> ${esc(e.name)} takes your photo through webcam or phone camera during the form. You only need to upload the ${toolDocs.length > 1 ? "files below" : "signature"}.</div>`) : ""}${e.scanOnly ? `
    <div class="exam-note"><b>Use a scanner, not your phone camera.</b> Mobile photos of the signature or thumb print are not accepted. Scan them first, then make the files below.</div>` : ""}

    <div class="card pack">
      <div class="pack-body" id="examBody"></div>
      <!-- Rendered right here, before first paint, so nothing below shifts. -->
      <script type="application/json" id="exam-spec">${JSON.stringify(spec)}</script>
      <script src="js/utils.js"></script>
      <script src="js/worker-client.js"></script>
      <script src="js/exam-page.js"></script>
      <script>initExamPage();</script>
      <div class="pack-foot">
        <span>Specs checked ${esc(e.checked || data._meta.version)} · Always confirm on <b>${esc(e.portal)}</b>${e.confidence === "verify" ? " — sources differ for this exam, so we use the safe overlap" : ""}</span>
        <a class="report" href="mailto:info@uploadsure.in?subject=${encodeURIComponent("Spec issue — " + e.name)}">Portal rejected it? Tell us</a>
      </div>
    </div>
  </section>

  <section class="block" id="specs">
    <h2>${esc(e.name)} ${e.kind.toLowerCase()} size — official requirements</h2>
    <div class="spec-scroll"><table class="spec-table">
      <thead><tr><th>Document</th><th>File size</th><th>Dimensions</th><th>Format</th></tr></thead>
      <tbody>${docs.map(([, d]) => `
        <tr><td><b>${d.label}</b>${d.notes ? `<small>${esc(d.notes)}</small>` : ""}</td>
        <td>${d.minKB}–${d.maxKB} KB</td><td>${d.width ? esc(sizeLine(d)) : "—"}</td><td>JPG / JPEG</td></tr>`).join("")}
      </tbody>
    </table></div>
    ${e.publicNote ? `<p class="exam-small">${esc(e.publicNote)}</p>` : ""}
  </section>
${e.facts ? `
  <section class="block" id="notice">
    <h2>What the ${esc(e.name)} notice says</h2>
    <ul class="exam-steps">${e.facts.map((f) => `
      <li><b>${esc(f.t)}${f.t.endsWith("?") ? "" : ":"}</b> ${esc(f.x)}</li>`).join("")}
    </ul>
    <p class="exam-small"><a href="${esc(e.source)}" target="_blank" rel="noopener">Open the official notice</a></p>
  </section>
` : ""}
  <section class="block" id="how">
    <h2>How to resize your ${esc(e.name)} ${e.kind.toLowerCase()}</h2>
    <ol class="exam-steps">
      ${e.scanOnly ? "<li><b>Scan, don't photograph.</b> Sign with a black or dark blue pen on white paper and put your thumb print on white paper. Scan both with a scanner. Mobile photos are not accepted.</li>" : `<li><b>Take a clear photo.</b> ${ph ? "For the photograph, stand against a plain white wall in good light." : ""} For the signature, sign on plain white paper with a black pen and photograph it from above.</li>`}
      <li><b>Drop it in the box above.</b> It is cropped to ${toolDocs.map(([, d]) => `${d.width}×${d.height}`).join(" / ")} px and compressed into the allowed KB range.</li>
      <li><b>Download and upload.</b> The file is ready for the ${esc(e.name)} form. No editing needed.</li>
    </ol>
  </section>

  <section class="faq-section" aria-labelledby="faq-h"><div class="sec-head" style="margin-bottom:20px"><h2 id="faq-h">Frequently asked questions</h2></div>
    <div class="faq-list">${faq.map(([q, a], i) => `
      <details class="faq-item"${i === 0 ? " open" : ""}><summary class="faq-q">${esc(q)}</summary><div class="faq-a"><p>${esc(a)}</p></div></details>`).join("")}
    </div>
  </section>

  <section class="block" id="related">
    <h2>Other exams</h2>
    <div class="exam-grid">${related.map(cardHtml).join("")}</div>
    <p><a href="${HUB}">All exam photo &amp; signature sizes →</a></p>
  </section>
` + tail("", "", false);
}

function cardHtml(e) {
  const parts = Object.entries(e.docs).filter(([, d]) => d.width).slice(0, 2)
    .map(([, d]) => `${d.label.split(" ")[0]} ${d.minKB}–${d.maxKB} KB`);
  return `<a class="exam-card" href="${e.file}"><span>${esc(e.category)}</span><strong>${esc(e.name)}</strong><small>${esc([...new Set(parts)].join(" · "))}</small></a>`;
}

/* ---------- hub page ---------- */
function hubPage() {
  const url = `${SITE}/${HUB}`;
  const title = `Exam Photo & Signature Size ${DEFAULT_YEAR} — SSC, UPSC, IBPS, NEET, JEE, PAN | UploadSure`;
  const desc = `Photo and signature size in KB and pixels for ${exams.length} Indian exams and forms. Pick yours and resize in one click. Free, private, works on mobile.`;
  const cats = [...new Set(exams.map((e) => e.category))];
  const schema = { "@context": "https://schema.org", "@graph": [
    { "@type": "CollectionPage", url, name: title, description: desc, inLanguage: "en-IN",
      breadcrumb: crumbs([["Home", `${SITE}/`], ["Exam Photo Size", url]]) },
    { "@type": "ItemList", itemListElement: exams.map((e, i) => ({ "@type": "ListItem", position: i + 1, name: e.name, url: `${SITE}/${e.file}` })) },
  ] };
  return head({ title, desc, url, schema, pair: [url, `${SITE}/${HUB_HI}`] }) + `
  <section class="block">
    <div class="sec-head"><span class="sec-num">${exams.length}</span><div>
      <h1>Exam photo &amp; signature size ${DEFAULT_YEAR}</h1>
      <p>Pick your exam or form. Each page has the official size and a one-click resizer.</p></div></div>
    ${cats.map((c) => `<h2 class="exam-cat">${esc(c)}</h2><div class="exam-grid">${exams.filter((e) => e.category === c).map(cardHtml).join("")}</div>`).join("")}
  </section>
  <section class="block">
    <h2>Quick reference</h2>
    <div class="spec-scroll"><table class="spec-table">
      <thead><tr><th>Exam</th><th>Photo</th><th>Signature</th></tr></thead>
      <tbody>${exams.map((e) => `<tr><td><a href="${e.file}"><b>${esc(e.name)}</b></a></td>
        <td>${e.docs.photo ? `${e.docs.photo.minKB}–${e.docs.photo.maxKB} KB` : (e.livePhoto ? "Live capture" : "—")}</td>
        <td>${e.docs.signature ? `${e.docs.signature.minKB}–${e.docs.signature.maxKB} KB` : "—"}</td></tr>`).join("")}</tbody>
    </table></div>
  </section>
` + tail();
}

/* ---------- Hindi exam page ---------- */
function examPageHi(e) {
  const url = `${SITE}/${e.fileHi}`, urlEn = `${SITE}/${e.file}`;
  const docs = Object.entries(e.docs);
  const toolDocs = docs.filter(([, d]) => d.width);
  const ph = e.docs.photo;
  const fixedPx = (d) => d.mode === "exact" || d.mode === "preferred";
  const main = toolDocs[0][1];
  const mainSpec = `${fixedPx(main) ? `${main.width}×${main.height}, ` : ""}${main.minKB}–${main.maxKB} KB`;
  const title = `${e.seoName} ${e.kindHi} साइज ${e.year}: ${mainSpec} – रिसाइज़र`;
  const docLine = ([, d]) => `${d.labelHi.replace(/\s*\(.*\)$/, "")} ${fixedPx(d) ? `${d.width}×${d.height} px, ` : ""}${d.minKB}–${d.maxKB} KB`;
  const description = `${e.seoName} ${e.kindHi} साइज ${e.year}: ${[...new Set(toolDocs.map(docLine))].slice(0, 3).join("; ")}, JPG। अपनी फ़ाइल मुफ़्त में सही साइज में बदलें; ऑफ़लाइन चलता है, फ़ाइल आपके फ़ोन से बाहर नहीं जाती।`;
  const faq = faqForHi(e);
  const schema = {
    "@context": "https://schema.org",
    "@graph": [
      { "@type": "WebPage", "@id": `${url}#webpage`, url, name: title, description, inLanguage: "hi-IN",
        dateModified: TODAY,
        breadcrumb: crumbs([["होम", `${SITE}/hindi.html`], ["परीक्षा फोटो साइज", `${SITE}/${HUB_HI}`], [e.name, url]]) },
      { "@type": "SoftwareApplication", name: `${e.name} फोटो और सिग्नेचर रिसाइज़र`, url, inLanguage: "hi-IN",
        applicationCategory: "UtilitiesApplication", operatingSystem: "Any (runs in browser)",
        offers: { "@type": "Offer", price: "0", priceCurrency: "INR" } },
      { "@type": "FAQPage", mainEntity: faq.map(([q, a]) => ({ "@type": "Question", name: q, acceptedAnswer: { "@type": "Answer", text: a } })) },
    ],
  };
  const spec = { slug: e.slug, name: e.name, fileBase: e.fileBase,
    docs: Object.fromEntries(toolDocs.map(([k, d]) => [k, { label: d.labelHi, width: d.width, height: d.height,
      minKB: d.minKB, maxKB: d.maxKB, targetKB: d.targetKB, isPhoto: d.isPhoto, dpi: d.dpi, saveAs: d.saveAs }])) };
  const related = examsHi().filter((x) => x.slug !== e.slug)
    .sort((a, b) => (b.category === e.category) - (a.category === e.category)).slice(0, 6);

  return head({ title, desc: description, url, schema, lang: "hi", pair: [urlEn, url] }) + `
  <div class="crumbs-row">
    <nav class="exam-crumbs" aria-label="पेज का रास्ता"><a href="hindi.html">होम</a> / <a href="${HUB_HI}">परीक्षा फोटो साइज</a> / <span>${esc(e.name)}</span></nav>
  </div>

  <section class="block" id="tool">
    <div class="sec-head">
      <span class="sec-num">${esc(e.category)}</span>
      <div>
        <h1>${esc(e.plainName)} ${e.kindHi} साइज ${e.year} और रिसाइज़र</h1>
        <p>कोई भी फोटो डालें। ${esc(e.name)} पोर्टल जिस साइज और KB को मानता है, उसी में फ़ाइल पाएँ।</p>
      </div>
    </div>

${e.nameDate ? `    <div class="exam-note"><b>फोटो पर नाम और तारीख़।</b> ${esc(e.name)} चाहता है कि फोटो ${e.nameDate === "anywhere" ? "पर" : "के नीचे"} आपका नाम और फोटो खींचने की तारीख़ छपी हो। इसे <a href="photo-with-name-and-date.html">नाम और तारीख़ वाली फोटो</a> टूल से बनाएँ, फिर नीचे इस्तेमाल करें।</div>\n` : ""}${e.bothThumbs ? `    <div class="exam-note"><b>दोनों अंगूठे।</b> ${esc(e.name)} बाएँ और दाएँ अंगूठे के निशान अलग-अलग फ़ाइल में माँगता है। नीचे अंगूठे वाले बॉक्स का दो बार इस्तेमाल करें, हर अंगूठे के लिए एक बार।</div>\n` : ""}    ${e.livePhoto ? (e.docs.photo
      ? `<div class="exam-note"><b>फोटो अपलोड करें और लाइव फोटो भी दें।</b> ${esc(e.name)} फोटो की फ़ाइल अपलोड करवाता है और फ़ॉर्म भरते समय वेबकैम या फ़ोन कैमरे से लाइव फोटो भी लेता है। दोनों साफ़ होनी चाहिए, इसलिए हाल की फोटो लें। नीचे फ़ाइलें बनाएँ।</div>`
      : `<div class="exam-note"><b>फोटो लाइव ली जाती है।</b> ${esc(e.name)} फ़ॉर्म भरते समय वेबकैम या फ़ोन कैमरे से आपकी फोटो लेता है। आपको सिर्फ़ ${toolDocs.length > 1 ? "नीचे दी गई फ़ाइलें" : "सिग्नेचर"} अपलोड करना है।</div>`) : ""}${e.scanOnly ? `
    <div class="exam-note"><b>स्कैनर इस्तेमाल करें, फ़ोन कैमरा नहीं।</b> सिग्नेचर या अंगूठे के निशान की मोबाइल फोटो मान्य नहीं है। पहले स्कैन करें, फिर नीचे फ़ाइलें बनाएँ।</div>` : ""}

    <div class="card pack">
      <div class="pack-body" id="examBody"></div>
      <!-- Rendered right here, before first paint, so nothing below shifts. -->
      <script type="application/json" id="exam-spec">${JSON.stringify(spec)}</script>
      <script src="js/utils.js"></script>
      <script src="js/worker-client.js"></script>
      <script src="js/exam-page.js"></script>
      <script>initExamPage();</script>
      <div class="pack-foot">
        <span>नियम ${esc(e.checked || data._meta.version)} को जाँचे गए · हमेशा <b>${esc(e.portal)}</b> पर पक्का करें${e.confidence === "verify" ? " — इस परीक्षा के स्रोतों में फ़र्क़ है, इसलिए हम वह साइज लेते हैं जो सब में पास हो" : ""}</span>
        <a class="report" href="mailto:info@uploadsure.in?subject=${encodeURIComponent("Spec issue — " + e.name)}">पोर्टल ने रिजेक्ट किया? हमें बताएँ</a>
      </div>
    </div>
  </section>

  <section class="block" id="specs">
    <h2>${esc(e.name)} ${e.kindHi} साइज — आधिकारिक नियम</h2>
    <div class="spec-scroll"><table class="spec-table">
      <thead><tr><th>दस्तावेज़</th><th>फ़ाइल साइज</th><th>माप</th><th>फ़ॉर्मेट</th></tr></thead>
      <tbody>${docs.map(([, d]) => `
        <tr><td><b>${d.labelHi}</b>${d.notesHi ? `<small>${esc(d.notesHi)}</small>` : ""}</td>
        <td>${d.minKB}–${d.maxKB} KB</td><td>${d.width ? esc(sizeLineHi(d)) : "—"}</td><td>JPG / JPEG</td></tr>`).join("")}
      </tbody>
    </table></div>
    ${e.publicNoteHi ? `<p class="exam-small">${esc(e.publicNoteHi)}</p>` : ""}
  </section>
${e.facts ? `
  <section class="block" id="notice">
    <h2>${esc(e.name)} के नोटिस में क्या लिखा है</h2>
    <ul class="exam-steps">${e.facts.map((f) => `
      <li><b>${esc(f.tHi)}${f.tHi.endsWith("?") ? "" : ":"}</b> ${esc(f.xHi)}</li>`).join("")}
    </ul>
    <p class="exam-small"><a href="${esc(e.source)}" target="_blank" rel="noopener">आधिकारिक नोटिस देखें</a></p>
  </section>
` : ""}
  <section class="block" id="how">
    <h2>${esc(e.name)} ${e.kindHi} का साइज कैसे बदलें</h2>
    <ol class="exam-steps">
      ${e.scanOnly ? "<li><b>स्कैन करें, फोटो न लें।</b> सफ़ेद काग़ज़ पर काले या गहरे नीले पेन से साइन करें और सफ़ेद काग़ज़ पर अंगूठे का निशान लगाएँ। दोनों को स्कैनर से स्कैन करें। मोबाइल से खींची फोटो मान्य नहीं है।</li>" : `<li><b>साफ़ फोटो लें।</b> ${ph ? "फोटो के लिए अच्छी रोशनी में सादी सफ़ेद दीवार के सामने खड़े हों।" : ""} सिग्नेचर के लिए सादे सफ़ेद काग़ज़ पर काले पेन से साइन करें और ऊपर से फोटो लें।</li>`}
      <li><b>इसे ऊपर वाले बॉक्स में डालें।</b> यह ${toolDocs.map(([, d]) => `${d.width}×${d.height}`).join(" / ")} px में कटकर सही KB सीमा में कंप्रेस हो जाती है।</li>
      <li><b>डाउनलोड करके अपलोड करें।</b> फ़ाइल ${esc(e.name)} फ़ॉर्म के लिए तैयार है। कोई एडिटिंग नहीं चाहिए।</li>
    </ol>
  </section>

  <section class="faq-section" aria-labelledby="faq-h"><div class="sec-head" style="margin-bottom:20px"><h2 id="faq-h">अक्सर पूछे जाने वाले सवाल</h2></div>
    <div class="faq-list">${faq.map(([q, a], i) => `
      <details class="faq-item"${i === 0 ? " open" : ""}><summary class="faq-q">${esc(q)}</summary><div class="faq-a"><p>${esc(a)}</p></div></details>`).join("")}
    </div>
  </section>

  <section class="block" id="related">
    <h2>दूसरी परीक्षाएँ</h2>
    <div class="exam-grid">${related.map(cardHtmlHi).join("")}</div>
    <p><a href="${HUB_HI}">सभी परीक्षाओं के फोटो और सिग्नेचर साइज →</a></p>
  </section>
` + tail("", "", false);
}

function cardHtmlHi(e) {
  const parts = Object.entries(e.docs).filter(([, d]) => d.width).slice(0, 2)
    .map(([, d]) => `${d.labelHi.replace(/\s*\(.*\)$/, "")} ${d.minKB}–${d.maxKB} KB`);
  return `<a class="exam-card" href="${e.fileHi}"><span>${esc(e.category)}</span><strong>${esc(e.name)}</strong><small>${esc([...new Set(parts)].join(" · "))}</small></a>`;
}

function hubPageHi() {
  const url = `${SITE}/${HUB_HI}`;
  const list = examsHi();
  const title = `परीक्षा फोटो और सिग्नेचर साइज ${DEFAULT_YEAR} — SSC, UPSC, IBPS, NEET, JEE, PAN | UploadSure`;
  const desc = `${list.length} भारतीय परीक्षाओं और फ़ॉर्म के लिए फोटो और सिग्नेचर का साइज, KB और पिक्सेल में। अपनी परीक्षा चुनें और एक क्लिक में साइज बदलें। मुफ़्त, सुरक्षित, मोबाइल पर चलता है।`;
  const cats = [...new Set(list.map((e) => e.category))];
  const schema = { "@context": "https://schema.org", "@graph": [
    { "@type": "CollectionPage", url, name: title, description: desc, inLanguage: "hi-IN",
      breadcrumb: crumbs([["होम", `${SITE}/hindi.html`], ["परीक्षा फोटो साइज", url]]) },
    { "@type": "ItemList", itemListElement: list.map((e, i) => ({ "@type": "ListItem", position: i + 1, name: e.name, url: `${SITE}/${e.fileHi}` })) },
  ] };
  return head({ title, desc, url, schema, lang: "hi", pair: [`${SITE}/${HUB}`, url] }) + `
  <section class="block">
    <div class="sec-head"><span class="sec-num">${list.length}</span><div>
      <h1>परीक्षा फोटो और सिग्नेचर साइज ${DEFAULT_YEAR}</h1>
      <p>अपनी परीक्षा या फ़ॉर्म चुनें। हर पेज पर आधिकारिक साइज और एक क्लिक वाला रिसाइज़र है। फ़ाइलें आपके फ़ोन या कंप्यूटर पर ही बदलती हैं, कहीं अपलोड नहीं होतीं।</p></div></div>
    ${cats.map((c) => `<h2 class="exam-cat">${esc(c)}</h2><div class="exam-grid">${list.filter((e) => e.category === c).map(cardHtmlHi).join("")}</div>`).join("")}
  </section>
  <section class="block">
    <h2>एक नज़र में</h2>
    <div class="spec-scroll"><table class="spec-table">
      <thead><tr><th>परीक्षा</th><th>फोटो</th><th>सिग्नेचर</th></tr></thead>
      <tbody>${list.map((e) => `<tr><td><a href="${e.fileHi}"><b>${esc(e.name)}</b></a></td>
        <td>${e.docs.photo ? `${e.docs.photo.minKB}–${e.docs.photo.maxKB} KB` : (e.livePhoto ? "लाइव फोटो" : "—")}</td>
        <td>${e.docs.signature ? `${e.docs.signature.minKB}–${e.docs.signature.maxKB} KB` : "—"}</td></tr>`).join("")}</tbody>
    </table></div>
  </section>
  <section class="block">
    <h2>और मुफ़्त टूल</h2>
    <p><a href="image-to-text.html">फोटो से टेक्स्ट (हिन्दी OCR)</a> · <a href="pdf-tools.html#t-unlock">PDF से पासवर्ड हटाएँ</a> · <a href="photo-with-name-and-date.html">नाम और तारीख़ वाली फोटो</a> · <a href="passport-photo-print-sheet.html">पासपोर्ट फोटो प्रिंट शीट</a></p>
  </section>
` + tail();
}

/* ---------- sitemap: keep existing non-exam URLs, add exam pages ---------- */
function updateSitemap() {
  const file = path.join(ROOT, "sitemap.xml");
  const xml = fs.readFileSync(file, "utf8");
  const ours = new Set([HUB, HUB_HI, ...exams.map((e) => e.file), ...examsHi().map((e) => e.fileHi)].map((f) => `${SITE}/${f}`));
  const kept = [...xml.matchAll(/<url>[\s\S]*?<\/url>/g)].map((m) => m[0])
    .filter((u) => !ours.has((u.match(/<loc>(.*?)<\/loc>/) || [])[1]));
  const entry = (f, p) => `  <url>\n    <loc>${SITE}/${f}</loc>\n    <lastmod>${TODAY}</lastmod>\n    <changefreq>monthly</changefreq>\n    <priority>${p}</priority>\n  </url>`;
  const out = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${kept.map((u) => "  " + u.trim()).join("\n")}\n${entry(HUB, "0.9")}\n${exams.map((e) => entry(e.file, "0.8")).join("\n")}\n${entry(HUB_HI, "0.8")}\n${examsHi().map((e) => entry(e.fileHi, "0.7")).join("\n")}\n</urlset>\n`;
  fs.writeFileSync(file, out);
}

/* ---------- js/exam-specs.js: every exam's documents, for the document helper ---------- */
const GROUPS = { NTA: "admission", Engineering: "admission", Medical: "admission", ID: "id" }; // everything else: "job"
function writeSpecs() {
  const list = exams.map((e) => ({
    slug: e.slug, name: e.name, category: e.category, group: GROUPS[e.category] || "job", page: e.file, fileBase: e.fileBase,
    note: e.publicNote || (e.sameAs && bySlug[e.sameAs].publicNote) || "", noteHi: e.publicNoteHi || (e.sameAs && bySlug[e.sameAs].publicNoteHi) || "",
    docs: Object.fromEntries(Object.entries(e.docs).filter(([, d]) => d.width).map(([k, d]) => [k, {
      label: d.label, labelHi: d.labelHi, width: d.width, height: d.height, minKB: d.minKB, maxKB: d.maxKB, targetKB: d.targetKB, isPhoto: d.isPhoto, dpi: d.dpi, saveAs: d.saveAs }])),
  }));
  const out = `/* Generated by tools/build-exam-pages.mjs from data/exams.json — do not edit by hand. */\nwindow.EXAM_SPECS = ${JSON.stringify(list)};\n`;
  fs.writeFileSync(path.join(ROOT, "js/exam-specs.js"), out);
}
if (process.argv.includes("--specs")) { writeSpecs(); console.log("Wrote js/exam-specs.js"); process.exit(0); }

/* ---------- write ---------- */
for (const e of exams) fs.writeFileSync(path.join(ROOT, e.file), examPage(e));
fs.writeFileSync(path.join(ROOT, HUB), hubPage());
for (const e of examsHi()) fs.writeFileSync(path.join(ROOT, e.fileHi), examPageHi(e));
fs.writeFileSync(path.join(ROOT, HUB_HI), hubPageHi());
updateSitemap();
writeSpecs();
console.log(`Built ${exams.length} exam pages + ${HUB}, ${examsHi().length} Hindi pages + ${HUB_HI}, sitemap updated.`);
