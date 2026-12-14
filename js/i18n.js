/*
  i18n.js — English / हिन्दी for the whole site
  ---------------------------------------------
  Loaded at the end of <head> on every page.

  1. The language is the one the user picked with the header toggle
     (localStorage "uploadsure-lang"); with no choice yet, Hindi for the
     rest of a visit that came in on a Hindi page (sessionStorage), else
     the page's own language (<html lang>).
  2. A page that has a twin file in the other language (hreflang links:
     index.html ↔ hindi.html, exam pages ↔ *-hindi.html) is swapped for
     that file before it paints. Those Hindi files are written in Hindi,
     which is what search engines index.
  3. Every other page is translated here on the device, from the
     dictionary in js/i18n-hi.js (only downloaded in Hindi mode, cached
     for offline use like the rest of the site). Text added later by
     the tools (results, messages, toasts) is translated as it appears.

  Dictionary: { t: { "English": "हिन्दी" }, p: [["^regex$", "हिन्दी $1"]] }
  Keys are whitespace-collapsed. A paragraph with links or bold inside
  is one key holding its inner HTML, so a sentence is translated whole.
*/
(function () {
  const KEY = "uploadsure-lang";
  const html = document.documentElement;
  const pageLang = html.lang === "hi" ? "hi" : "en";
  const ok = (l) => l === "hi" || l === "en";
  let pref = null, visit = null;
  try {
    pref = localStorage.getItem(KEY);
    visit = sessionStorage.getItem(KEY);
    // Arrived on a Hindi page (say from a search) without using the toggle: keep
    // Hindi for the rest of this visit, so the next tool page is Hindi too.
    if (!ok(pref) && pageLang === "hi") sessionStorage.setItem(KEY, (visit = "hi"));
  } catch (e) { /* private mode */ }
  const lang = ok(pref) ? pref : ok(visit) ? visit : pageLang;

  const twin = (l) => {
    const link = document.querySelector(`link[rel="alternate"][hreflang="${l === "hi" ? "hi-IN" : "en-IN"}"]`);
    if (!link) return null;
    const u = new URL(link.href, location.href);
    return u.pathname + location.search + location.hash;
  };

  function setLang(l) {
    try { localStorage.setItem(KEY, l); } catch (e) { /* ignore */ }
  }

  window.UploadSureLang = {
    get: () => lang,
    /** Switch language: go to the twin page if there is one, else reload translated. */
    set(l) {
      if (l !== "hi" && l !== "en") return;
      setLang(l);
      if (typeof gtag === "function") gtag("event", "language_switch", { to: l });
      const to = l !== pageLang ? twin(l) : null;
      if (to) location.href = to; else location.reload();
    },
  };

  // "हिन्दी में पढ़ें" / "Read in English" links inside pages also set the choice.
  document.addEventListener("click", (e) => {
    const a = e.target.closest && e.target.closest("a[hreflang]");
    if (a && /^(hi|en)/.test(a.getAttribute("hreflang"))) setLang(a.getAttribute("hreflang").slice(0, 2));
  }, true);

  if (lang !== pageLang) {
    const to = twin(lang);
    if (to) { location.replace(to); return; }
  }
  if (lang !== "hi") return;

  /* ---------- Hindi: translate this page on the device ---------- */
  html.lang = "hi"; // Hindi typography rules in styles.css, Hindi strings in exam-page.js
  const needsBody = pageLang !== "hi";
  if (needsBody) {
    // Hide the English copy for the moment it takes to translate it.
    const style = document.createElement("style");
    style.id = "i18n-wait";
    style.textContent = "body{visibility:hidden}";
    document.head.appendChild(style);
    setTimeout(() => style.remove(), 2500); // never leave a page hidden
  }
  // Synchronous on purpose: the dictionary must be there before the body is shown.
  document.write('<script src="/js/i18n-hi.js"><\/script>');

  const SKIP = new Set(["SCRIPT", "STYLE", "NOSCRIPT", "TEXTAREA", "CODE", "PRE", "SVG", "CANVAS", "TEMPLATE", "IFRAME"]);
  const INLINE = new Set(["A", "B", "STRONG", "I", "EM", "SMALL", "BR", "SPAN", "SUP", "SUB", "U", "MARK", "KBD", "ABBR", "TIME"]);
  const ATTRS = ["placeholder", "title", "aria-label", "alt", "data-pass-text"];
  const norm = (s) => s.replace(/\s+/g, " ").trim();
  const hasWords = (s) => /[A-Za-z]{2,}/.test(s);
  const misses = (window.__i18nMisses = new Set());
  let dict = null, patterns = [];

  let quiet = 0; // >0 while translating the pieces of a sentence that has no whole entry
  function lookup(key) {
    if (!key || !hasWords(key)) return null;
    if (Object.prototype.hasOwnProperty.call(dict, key)) return dict[key];
    for (const [re, to] of patterns) if (re.test(key)) return key.replace(re, to);
    if (!quiet && !/[\u0900-\u097F]/.test(key)) misses.add(key); // Hindi already: nothing to do
    return null;
  }

  const skipped = (el) => SKIP.has(el.nodeName.toUpperCase()) || el.closest("[translate=no],.notranslate,svg");

  /** An element whose content is text plus harmless inline tags: translated as one unit. */
  function isUnit(el, nested) {
    if (!nested && INLINE.has(el.nodeName) && el.parentElement && isUnit(el.parentElement)) return false;
    let text = false;
    for (const n of el.childNodes) {
      if (n.nodeType === 3) { if (n.data.trim()) text = true; continue; }
      if (n.nodeType !== 1) continue;
      if (!INLINE.has(n.nodeName) || n.id || n.querySelector("*:not(a,b,strong,i,em,small,br,span,sup,sub,u,mark,kbd,abbr,time)")) return false;
      if (n.querySelector("[id]")) return false;
    }
    return text;
  }

  function translateText(node) {
    const key = norm(node.data);
    const to = lookup(key);
    if (to != null && to !== key) {
      const lead = node.data.match(/^\s*/)[0], tail = node.data.match(/\s*$/)[0];
      node.data = lead + to + tail;
    }
  }

  function translateAttrs(el) {
    for (const a of ATTRS) {
      const v = el.getAttribute(a);
      if (v == null) continue;
      const to = lookup(norm(v));
      if (to != null && to !== norm(v)) el.setAttribute(a, to);
    }
    if (el.nodeName === "INPUT" && /^(button|submit)$/.test(el.type) && el.value) {
      const to = lookup(norm(el.value));
      if (to != null) el.value = to;
    }
  }

  function translateElement(el, nested) {
    if (skipped(el)) return;
    translateAttrs(el);
    if (el.children.length && isUnit(el, nested)) {
      const key = norm(el.innerHTML);
      const to = lookup(key);
      if (to != null) { if (to !== key) el.innerHTML = to; return; }
      // No whole-sentence entry: translate the pieces, but report the sentence as the miss.
      quiet++;
      try { translateChildren(el, true); } finally { quiet--; }
      return;
    }
    translateChildren(el);
  }

  // nested: the parent sentence had no entry, so an inline child may be a sentence of its own.
  function translateChildren(el, nested) {
    for (const n of [...el.childNodes]) {
      if (n.nodeType === 3) { if (n.data.trim()) translateText(n); }
      else if (n.nodeType === 1) translateElement(n, nested);
    }
  }

  function translateTree(root) {
    if (!dict) return;
    if (root.nodeType === 3) { if (root.parentElement && !skipped(root.parentElement)) translateElement(root.parentElement); return; }
    if (root.nodeType === 1) translateElement(root);
  }

  function translateTitle() {
    const t = lookup(norm(document.title));
    if (t) document.title = t;
  }

  function start() {
    const data = window.I18N_HI || { t: {}, p: [] };
    dict = data.t;
    patterns = (data.p || []).map(([re, to]) => [new RegExp(re), to]);
    translateTitle();
    translateTree(document.body);
    const wait = document.getElementById("i18n-wait");
    if (wait) wait.remove();
    let busy = false;
    new MutationObserver((list) => {
      if (busy) return;
      busy = true;
      try {
        for (const m of list) {
          if (m.type === "characterData") translateTree(m.target);
          else if (m.type === "attributes") translateAttrs(m.target);
          else m.addedNodes.forEach(translateTree);
        }
      } finally { busy = false; }
    }).observe(document.body, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ATTRS });
    new MutationObserver(translateTitle).observe(document.querySelector("title") || document.head, { childList: true, subtree: true, characterData: true });
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start);
  else start();
})();
