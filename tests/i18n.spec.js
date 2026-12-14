// Site-wide language switch: header toggle, remembered choice, Hindi twins, tools in Hindi.
import { test, expect } from "@playwright/test";
import { PAGES, imageFile, pdfFile, watchErrors, dismissConsent } from "./helpers.js";

const hindiMode = (page) => page.addInitScript(() => { if (!sessionStorage.getItem("t-set")) { localStorage.setItem("uploadsure-lang", "hi"); sessionStorage.setItem("t-set", "1"); } });
const devanagari = /[ऀ-ॿ]/;

let errors;
test.beforeEach(async ({ page }) => { await dismissConsent(page); errors = watchErrors(page); });
test.afterEach(() => expect(errors).toEqual([]));

test("toggle switches a tool page to Hindi, remembers it, and switches back", async ({ page }) => {
  await page.goto("/pdf-tools.html");
  const btn = page.locator("#langBtn");
  await expect(btn).toHaveAttribute("aria-checked", "false");
  await btn.click();
  await expect(page.locator("html")).toHaveAttribute("lang", "hi");
  await expect(page.locator("h1")).toHaveText("मुफ़्त PDF टूल: जोड़ें, अलग करें और कंप्रेस करें");
  await expect(page.locator("#langBtn")).toHaveAttribute("aria-checked", "true");
  await expect(page.locator("footer")).toContainText("आपके डिवाइस पर चलता है");

  // Another page opens in Hindi without touching the toggle.
  await page.goto("/image-tools.html");
  await expect(page.locator("h1")).toContainText("मुफ़्त फोटो टूल");
  await expect(page).toHaveTitle(/मुफ़्त ऑनलाइन फोटो टूल/);

  await page.locator("#langBtn").click();
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
  await expect(page.locator("h1")).toContainText("Free Image Tools");
  await page.goto("/pdf-tools.html");
  await expect(page.locator("h1")).toContainText("Free PDF Tools");
});

test("pages with a Hindi twin open the twin in Hindi mode, and the English page in English mode", async ({ page }) => {
  await page.goto("/");
  await page.locator("#langBtn").click();
  await expect(page).toHaveURL(/\/hindi\.html$/);
  await page.goto("/ibps-po-photo-signature.html");
  await expect(page).toHaveURL(/ibps-po-photo-signature-hindi\.html$/);
  await expect(page.locator("h1")).toContainText("फोटो और सिग्नेचर साइज");
  await page.locator("#langBtn").click();
  await expect(page).toHaveURL(/ibps-po-photo-signature\.html$/);
  await page.goto("/hindi.html"); // English was chosen: even a Hindi link opens in English
  await expect(page).toHaveURL(/127\.0\.0\.1:\d+\/$/);
});

test("arriving on a Hindi page keeps Hindi for the rest of the visit", async ({ page }) => {
  await page.goto("/hindi.html");
  await page.goto("/pdf-tools.html");
  await expect(page.locator("html")).toHaveAttribute("lang", "hi");
  await expect(page.locator("h1")).toContainText("मुफ़्त PDF टूल");
});

test("every page loads in Hindi mode with no English sentence left", async ({ page }) => {
  test.setTimeout(180_000);
  await hindiMode(page);
  const left = {};
  for (const f of PAGES) {
    await page.goto("/" + f);
    await expect(page.locator("html")).toHaveAttribute("lang", "hi");
    await expect(page.locator("body")).toBeVisible();
    // A miss with three or more lower-case English words is a real sentence, not a name or a size.
    const misses = await page.evaluate(() => [...(window.__i18nMisses || [])]);
    const real = misses.filter((m) => !m.includes("@") && (m.replace(/<[^>]+>/g, " ").match(/\b[a-z]{2,}\b/g) || []).length >= 3);
    if (real.length) left[f] = real;
  }
  expect(left).toEqual({});
});

test("tools work in Hindi and report in Hindi", async ({ page }) => {
  await hindiMode(page);
  await page.goto("/image-tools.html");
  await page.setInputFiles("#cFile", await imageFile(page, { w: 1600, h: 1200 }));
  await expect(page.locator("#cOut")).toContainText("फोटो तैयार", { timeout: 20_000 });
  await expect(page.locator("#cOut button")).toHaveText("डाउनलोड करें");

  await page.goto("/pdf-tools.html");
  await page.setInputFiles("#mFile", [pdfFile("a.pdf", 2), pdfFile("b.pdf", 3)]);
  await page.click("#mMake");
  await expect(page.locator("#mOut")).toContainText("2 PDF एक में जोड़े", { timeout: 20_000 });
  await expect(page.locator("#mOut button")).toHaveText("जुड़ा हुआ PDF डाउनलोड करें");

  await page.goto("/application-pack.html");
  await page.locator('.drop input[type="file"]').first().setInputFiles(await imageFile(page, { w: 1500, h: 2000 }));
  const checks = page.locator(".checklist").first();
  await expect(checks).toContainText("माप", { timeout: 20_000 });
  expect(devanagari.test(await checks.textContent())).toBe(true);
  await expect(checks).not.toContainText("we can't verify");
});
