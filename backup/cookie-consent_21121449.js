/*
  cookie-consent.js
  ------------------
  Google Analytics with Consent Mode v2.

  - GA loads on every visit, so every visit is measured.
  - Until the visitor clicks Accept, analytics_storage is "denied": GA sets
    no cookies and sends only anonymous, cookieless pings, which Google
    uses to estimate (model) those visits in reports.
  - Accept  -> analytics_storage "granted": normal GA with cookies.
  - Decline -> stays "denied" (cookieless pings only), banner hidden.
  - Ads storage and personalisation are always "denied".
  - GA only runs on uploadsure.in, so local testing never reaches the
    real property.

  Load this script in <head>, before any other script that calls gtag().
*/

const GA_ID = "G-9P4YEJ29E2";
const CONSENT_KEY = "uploadsure_cookie_consent";  // localStorage key
const CONSENT_ACCEPTED = "accepted";
const CONSENT_DECLINED = "declined";

(function () {
  "use strict";

  const saved = localStorage.getItem(CONSENT_KEY);
  const granted = saved === CONSENT_ACCEPTED;

  /* ── gtag exists from the first moment, so events are never lost ── */
  window.dataLayer = window.dataLayer || [];
  window.gtag = function gtag() { dataLayer.push(arguments); };
  gtag("consent", "default", {
    analytics_storage: granted ? "granted" : "denied",
    ad_storage: "denied",
    ad_user_data: "denied",
    ad_personalization: "denied",
  });
  gtag("js", new Date());
  gtag("config", GA_ID, { cookie_flags: "SameSite=None;Secure" });

  // Real site only: keeps local servers and test runs out of the reports.
  if (/(^|\.)uploadsure\.in$/.test(location.hostname)) {
    const script = document.createElement("script");
    script.async = true;
    script.src = `https://www.googletagmanager.com/gtag/js?id=${GA_ID}`;
    document.head.appendChild(script);
  }

  if (saved === CONSENT_ACCEPTED || saved === CONSENT_DECLINED) return; // choice made

  /* ── No saved choice — show banner on DOMContentLoaded ── */
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", showBanner);
  } else {
    showBanner();
  }

  function showBanner() {
    const banner = document.createElement("div");
    banner.id = "cookieBanner";
    banner.setAttribute("role", "dialog");
    banner.setAttribute("aria-label", "Cookie consent");
    banner.setAttribute("aria-live", "polite");
    banner.innerHTML = `
      <div class="cookie-inner">
        <div class="cookie-text">
          <svg class="cookie-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <path d="M12 2a10 10 0 1 0 10 10 4 4 0 0 1-5-5 4 4 0 0 1-5-5"/>
            <path d="M8.5 8.5v.01"/><path d="M16 15.5v.01"/><path d="M12 12v.01"/>
          </svg>
          <p>
            We use <strong>Google Analytics</strong> to count visits. Accept to allow its cookies;
            if you decline, we only count the visit anonymously, with no cookies.
            Your files are never uploaded anywhere —
            <a href="privacy.html">read our privacy policy</a>.
          </p>
        </div>
        <div class="cookie-actions">
          <button class="cookie-btn cookie-decline" id="cookieDecline">Decline</button>
          <button class="cookie-btn cookie-accept" id="cookieAccept">Accept Analytics</button>
        </div>
      </div>`;

    document.body.appendChild(banner);

    /* Animate in after a brief delay so it doesn't flash on load */
    requestAnimationFrame(() => {
      requestAnimationFrame(() => banner.classList.add("cookie-visible"));
    });

    document.getElementById("cookieAccept").onclick = () => {
      localStorage.setItem(CONSENT_KEY, CONSENT_ACCEPTED);
      gtag("consent", "update", { analytics_storage: "granted" });
      hideBanner(banner);
    };

    document.getElementById("cookieDecline").onclick = () => {
      localStorage.setItem(CONSENT_KEY, CONSENT_DECLINED);
      hideBanner(banner);
    };
  }

  function hideBanner(banner) {
    banner.classList.remove("cookie-visible");
    banner.classList.add("cookie-hiding");
    setTimeout(() => banner.remove(), 400);
  }

})();

/* ── Public helper: let users withdraw consent from privacy page ── */
function withdrawCookieConsent() {
  localStorage.removeItem("uploadsure_cookie_consent");
  if (typeof gtag === "function") gtag("consent", "update", { analytics_storage: "denied" });
  // Remove GA cookies already set on this site.
  for (const c of document.cookie.split(";")) {
    const name = c.split("=")[0].trim();
    if (name.startsWith("_ga")) {
      for (const d of [location.hostname, "." + location.hostname.replace(/^www\./, "")])
        document.cookie = `${name}=; Max-Age=0; path=/; domain=${d}`;
      document.cookie = `${name}=; Max-Age=0; path=/`;
    }
  }
  location.reload();
}
