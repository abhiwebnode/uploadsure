/*
  pwa-install.js
  ---------------
  Three genuinely different situations, handled honestly rather than
  pretending they're the same:

  1. Android / Chromium browsers that fire `beforeinstallprompt` — we
     can show a real button that triggers the native install prompt.
  2. iOS Safari — there is no install API at all. The only way to
     install is the user manually tapping Share → "Add to Home
     Screen". We detect this and show instructions instead of a
     button that would do nothing.
  3. Already running as an installed app (standalone display mode) —
     show nothing, there's nothing to install.

  Dismissing the banner is remembered for 14 days via localStorage,
  so it doesn't nag on every visit.
*/

function initPwaInstall() {
  registerServiceWorker();

  if (isRunningStandalone()) return; // already installed — nothing to offer
  if (wasRecentlyDismissed()) return;

  let deferredInstallPrompt = null;

  window.addEventListener("beforeinstallprompt", (event) => {
    event.preventDefault();
    deferredInstallPrompt = event;
    showInstallBanner({
      message: "Install UploadSure for one-tap access next time.",
      buttonLabel: "Install",
      onAccept: async () => {
        hideInstallBanner();
        if (!deferredInstallPrompt) return;
        deferredInstallPrompt.prompt();
        await deferredInstallPrompt.userChoice; // we don't act differently either way — browser handles the actual install
        deferredInstallPrompt = null;
      },
    });
  });

  // iOS Safari never fires beforeinstallprompt — detect it directly
  // and show instructions instead of a dead button.
  if (isIosSafari() && !isRunningStandalone()) {
    showInstallBanner({
      message: "Install UploadSure: tap the Share icon, then \u201cAdd to Home Screen.\u201d",
      buttonLabel: "Got it",
      onAccept: () => hideInstallBanner(),
      isInstructionOnly: true,
    });
  }
}

function isRunningStandalone() {
  const displayModeStandalone = window.matchMedia("(display-mode: standalone)").matches;
  const iosStandalone = window.navigator.standalone === true; // legacy iOS flag
  return displayModeStandalone || iosStandalone;
}

function isIosSafari() {
  const ua = window.navigator.userAgent;
  const isIos = /iphone|ipad|ipod/i.test(ua);
  const isSafari = /safari/i.test(ua) && !/crios|fxios|edgios/i.test(ua); // exclude Chrome/Firefox/Edge on iOS, which can't install either but shouldn't get double-counted as "Safari"
  return isIos && isSafari;
}

function wasRecentlyDismissed() {
  try {
    const dismissedAt = +localStorage.getItem("uploadsure-install-dismissed");
    if (!dismissedAt) return false;
    const fourteenDaysMs = 14 * 24 * 60 * 60 * 1000;
    return Date.now() - dismissedAt < fourteenDaysMs;
  } catch (e) {
    return false;
  }
}

function markDismissed() {
  try { localStorage.setItem("uploadsure-install-dismissed", String(Date.now())); } catch (e) { /* ignore */ }
}

function showInstallBanner({ message, buttonLabel, onAccept }) {
  if (document.getElementById("installBanner")) return; // already showing

  const banner = document.createElement("div");
  banner.id = "installBanner";
  banner.className = "install-banner";
  banner.innerHTML = `
    <span class="install-banner-text">${message}</span>
    <button class="btn primary sm install-accept">${buttonLabel}</button>
    <button class="install-dismiss" aria-label="Dismiss">\u00d7</button>
  `;
  document.body.appendChild(banner);

  banner.querySelector(".install-accept").onclick = onAccept;
  banner.querySelector(".install-dismiss").onclick = () => {
    markDismissed();
    hideInstallBanner();
  };
}

function hideInstallBanner() {
  const banner = document.getElementById("installBanner");
  if (banner) banner.remove();
}

function registerServiceWorker() {
  if (!("serviceWorker" in navigator)) return; // older browser — installability just won't be offered, no error needed
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("/service-worker.js").catch(() => {
      // Registration failing (e.g. served over plain http:// during local
      // testing) shouldn't break the page — the tools still work fine
      // without a service worker, just without the install prompt.
    });
  });
}

/* ================================================================
   Offline support UI
   ----------------------------------------------------------------
   1. A small pill that appears whenever the device goes offline,
      so users know the tools still work.
   2. initOfflinePack(): fills any element with [data-offline-pack]
      with a "Make AI tools available offline" panel. It downloads
      the AI runtime + models into the same cache the service worker
      serves them from (uploadsure-ai-v1), with progress.
   ================================================================ */

const AI_OFFLINE_CACHE = "uploadsure-ai-v1";
const AI_OFFLINE_FILES = [
  { url: "/vendor/ort/ort.min.js", size: 443678 },
  { url: "/vendor/ort/ort-wasm-simd-threaded.mjs", size: 24503 },
  { url: "/vendor/ort/ort-wasm-simd-threaded.wasm", size: 11018731 },
  { url: "/vendor/opencv/opencv.js", size: 10378211 },
  { url: "/models/u2netp.onnx", size: 4574861 },
  { url: "/models/ultraface-RFB-640.onnx", size: 1588012 },
];
const AI_OFFLINE_TOTAL = AI_OFFLINE_FILES.reduce((s, f) => s + f.size, 0);
const fmtMB = (b) => (b / 1048576).toFixed(1) + " MB";

function initOfflineIndicator() {
  const pill = document.createElement("div");
  pill.className = "offline-pill";
  pill.setAttribute("role", "status");
  pill.setAttribute("aria-live", "polite");
  pill.innerHTML = '<span class="offline-dot"></span><span>Offline. Your tools still work: files never leave your device.</span>';
  const update = () => { pill.hidden = navigator.onLine; };
  update();
  document.body.appendChild(pill);
  window.addEventListener("online", update);
  window.addEventListener("offline", update);
}

async function aiFilesCached() {
  if (!("caches" in window)) return 0;
  const cache = await caches.open(AI_OFFLINE_CACHE);
  let n = 0;
  for (const f of AI_OFFLINE_FILES) if (await cache.match(f.url)) n++;
  return n;
}

async function downloadAiPack(onProgress) {
  const cache = await caches.open(AI_OFFLINE_CACHE);
  let done = 0;
  for (const f of AI_OFFLINE_FILES) {
    if (await cache.match(f.url)) { done += f.size; onProgress(done); continue; }
    const res = await fetch(f.url, { cache: "reload" });
    if (!res.ok) throw new Error("Could not download " + f.url.split("/").pop() + " (" + res.status + ")");
    const reader = res.body.getReader();
    const chunks = [];
    for (;;) {
      const { done: end, value } = await reader.read();
      if (end) break;
      chunks.push(value);
      done += value.length;
      onProgress(Math.min(done, AI_OFFLINE_TOTAL));
    }
    const headers = new Headers({ "Content-Type": res.headers.get("Content-Type") || "application/octet-stream" });
    await cache.put(f.url, new Response(new Blob(chunks), { headers }));
  }
}

async function initOfflinePack() {
  const hosts = document.querySelectorAll("[data-offline-pack]");
  if (!hosts.length) return;
  if (!("caches" in window) || !("serviceWorker" in navigator)) {
    hosts.forEach((h) => { h.hidden = true; });
    return;
  }
  for (const host of hosts) {
    host.classList.add("offline-pack");
    // Pages ship this markup in their HTML so nothing shifts on load;
    // build it only if a page left the element empty.
    if (!host.querySelector(".offline-pack-btn")) host.innerHTML = `
      <div class="offline-pack-text">
        <strong>Use AI tools offline</strong>
        <span class="offline-pack-sub">Save the AI models on this device (${fmtMB(AI_OFFLINE_TOTAL)}, one time). After that, every AI tool works with no internet.</span>
        <div class="offline-pack-bar" hidden><span></span></div>
      </div>
      <button class="btn primary sm offline-pack-btn">Save for offline</button>`;
    const btn = host.querySelector(".offline-pack-btn");
    const sub = host.querySelector(".offline-pack-sub");
    const bar = host.querySelector(".offline-pack-bar");
    const fill = bar.querySelector("span");

    const markReady = () => {
      host.classList.add("is-ready");
      sub.textContent = "AI models are saved on this device. All AI tools work offline.";
      btn.textContent = "Saved";
      btn.disabled = true;
      bar.hidden = true;
    };

    if ((await aiFilesCached()) === AI_OFFLINE_FILES.length) { markReady(); continue; }

    btn.onclick = async () => {
      btn.disabled = true;
      btn.textContent = "Saving…";
      bar.hidden = false;
      try {
        if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
        await downloadAiPack((bytes) => {
          const pct = Math.round((bytes / AI_OFFLINE_TOTAL) * 100);
          fill.style.width = pct + "%";
          sub.textContent = `Downloading… ${fmtMB(bytes)} of ${fmtMB(AI_OFFLINE_TOTAL)} (${pct}%)`;
        });
        markReady();
      } catch (err) {
        btn.disabled = false;
        btn.textContent = "Try again";
        sub.textContent = navigator.onLine ? err.message : "You're offline. Connect once to save the AI models.";
      }
    };
  }
}

function initOfflineSupport() {
  initOfflineIndicator();
  initOfflinePack();
}
if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", initOfflineSupport);
} else {
  initOfflineSupport();
}

/* ================================================================
   Shared files hand-off
   ----------------------------------------------------------------
   shared.html links to a tool as  page.html?shared=1#t-tool  (plus
   &input=<id> when a card has several file inputs). Here we take the
   files the service worker parked in the "uploadsure-share" cache and
   give them to that tool's file input, exactly as if the user had
   picked them. Works for any tool card; no per-tool code needed.
   ================================================================ */
async function deliverSharedFiles() {
  const params = new URLSearchParams(location.search);
  if (params.get("shared") !== "1" || !("caches" in window)) return;
  const card = location.hash ? document.querySelector(location.hash) : null;
  if (!card) return;

  const inputId = params.get("input");
  const input = (inputId && document.getElementById(inputId)) ||
    card.querySelector('input[type="file"]:not([capture])') ||
    card.querySelector('input[type="file"]');
  if (!input) return;

  const cache = await caches.open("uploadsure-share");
  const keys = await cache.keys();
  keys.sort((a, b) => a.url.localeCompare(b.url, undefined, { numeric: true }));
  let files = [];
  for (const req of keys) {
    const res = await cache.match(req);
    const blob = await res.blob();
    const name = decodeURIComponent(res.headers.get("X-File-Name") || "shared-file");
    files.push(new File([blob], name, { type: blob.type || res.headers.get("Content-Type") || "" }));
  }
  if (!files.length) return;

  // Respect what the tool accepts, e.g. a PDF tool gets only the PDFs.
  const accept = (input.accept || "").split(",").map((s) => s.trim().toLowerCase()).filter(Boolean);
  if (accept.length) {
    files = files.filter((f) => accept.some((a) =>
      a.startsWith(".") ? f.name.toLowerCase().endsWith(a)
        : a.endsWith("/*") ? f.type.startsWith(a.slice(0, -1))
        : f.type === a));
  }
  if (!files.length) { showToast("This tool can't open the shared file type"); return; }
  if (!input.multiple) files = files.slice(0, 1);

  const dt = new DataTransfer();
  files.forEach((f) => dt.items.add(f));
  input.files = dt.files;
  card.scrollIntoView({ block: "start" });
  input.dispatchEvent(new Event("change", { bubbles: true }));
  showToast(files.length > 1 ? `Loaded ${files.length} shared files` : "Loaded your shared file");

  // Clean URL so a reload doesn't load the file again.
  history.replaceState(null, "", location.pathname + location.hash);
}

window.addEventListener("load", () => { deliverSharedFiles().catch(() => {}); });
