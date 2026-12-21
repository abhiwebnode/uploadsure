/*
  cookie-consent.js
  ------------------
  Google Analytics, counting visits by default (opt-out).

  - Every visit is counted from the first page view, with GA cookies,
    unless the visitor has clicked Decline.
  - A short notice tells new visitors and offers OK / Decline.
  - Decline -> GA is switched off completely (ga-disable flag), its
    cookies are deleted and the choice is remembered.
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

  let saved = null;
  try { saved = localStorage.getItem(CONSENT_KEY); } catch (e) {}
  const declined = saved === CONSENT_DECLINED;

  // Official GA switch: when true, gtag sends nothing at all.
  window["ga-disable-" + GA_ID] = declined;

  /* ── gtag exists from the first moment, so events are never lost ── */
  window.dataLayer = window.dataLayer || [];
  window.gtag = function gtag() { dataLayer.push(arguments); };
  gtag("consent", "default", {
    analytics_storage: declined ? "denied" : "granted",
    ad_storage: "denied",
    ad_user_data: "denied",
    ad_personalization: "denied",
  });
  gtag("js", new Date());
  gtag("config", GA_ID, { cookie_flags: "SameSite=None;Secure" });

  // Real site only: keeps local servers and test runs out of the reports.
  if (!declined && /(^|\.)uploadsure\.in$/.test(location.hostname)) {
    const script = document.createElement("script");
    script.async = true;
    script.src = `https://www.googletagmanager.com/gtag/js?id=${GA_ID}`;
    document.head.appendChild(script);
  }

  if (saved === CONSENT_ACCEPTED || declined) return; // choice made

  /* ── No saved choice — show the notice on DOMContentLoaded ── */
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", showBanner);
  } else {
    showBanner();
  }

  function showBanner() {
    const banner = document.createElement("div");
    banner.id = "cookieBanner";
    banner.setAttribute("role", "dialog");
    banner.setAttribute("aria-label", "Cookie notice");
    banner.setAttribute("aria-live", "polite");
    banner.innerHTML = `
      <div class="cookie-inner">
        <div class="cookie-text">
          <svg class="cookie-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <path d="M12 2a10 10 0 1 0 10 10 4 4 0 0 1-5-5 4 4 0 0 1-5-5"/>
            <path d="M8.5 8.5v.01"/><path d="M16 15.5v.01"/><path d="M12 12v.01"/>
          </svg>
          <p>
            We count visits with <strong>Google Analytics</strong>, which uses cookies.
            Click Decline to turn it off.
            Your files are never uploaded anywhere —
            <a href="privacy.html">read our privacy policy</a>.
          </p>
        </div>
        <div class="cookie-actions">
          <button class="cookie-btn cookie-decline" id="cookieDecline">Decline</button>
          <button class="cookie-btn cookie-accept" id="cookieAccept">OK</button>
        </div>
      </div>`;

    document.body.appendChild(banner);

    /* Animate in after a brief delay so it doesn't flash on load */
    requestAnimationFrame(() => {
      requestAnimationFrame(() => banner.classList.add("cookie-visible"));
    });

    document.getElementById("cookieAccept").onclick = () => {
      try { localStorage.setItem(CONSENT_KEY, CONSENT_ACCEPTED); } catch (e) {}
      hideBanner(banner);
    };

    document.getElementById("cookieDecline").onclick = () => {
      try { localStorage.setItem(CONSENT_KEY, CONSENT_DECLINED); } catch (e) {}
      window["ga-disable-" + GA_ID] = true;
      gtag("consent", "update", { analytics_storage: "denied" });
      deleteGaCookies();
      hideBanner(banner);
    };
  }

  function hideBanner(banner) {
    banner.classList.remove("cookie-visible");
    banner.classList.add("cookie-hiding");
    setTimeout(() => banner.remove(), 400);
  }

})();

/* ── Remove GA cookies already set on this site ── */
function deleteGaCookies() {
  for (const c of document.cookie.split(";")) {
    const name = c.split("=")[0].trim();
    if (name.startsWith("_ga")) {
      for (const d of [location.hostname, "." + location.hostname.replace(/^www\./, "")])
        document.cookie = `${name}=; Max-Age=0; path=/; domain=${d}`;
      document.cookie = `${name}=; Max-Age=0; path=/`;
    }
  }
}

/* ── Public helper: privacy page "Change cookie choice" button ── */
function withdrawCookieConsent() {
  try { localStorage.removeItem(CONSENT_KEY); } catch (e) {}
  deleteGaCookies();
  location.reload();
}
