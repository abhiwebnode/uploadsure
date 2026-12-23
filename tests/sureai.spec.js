// SureAI: the tool finder at the bottom-right of every page.
import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { watchErrors, dismissConsent } from "./helpers.js";

let errors;
test.beforeEach(async ({ page }) => { await dismissConsent(page); errors = watchErrors(page); });
test.afterEach(() => expect(errors).toEqual([]));

// What people type → the tool SureAI must put first.
const CASES = [
  ["photo 50kb se kam karo", "compress"],
  ["फोटो का साइज कम करना है", "compress"],
  ["आधार pdf का पासवर्ड हटाना है", "unlock"],
  ["reduce pdf size to 200kb", "pdfcompress"],
  ["pdf jodna hai", "merge"],
  ["jpg to pdf", "img2pdf"],
  ["pdf to jpg", "pdf2jpg"],
  ["ssc cgl signature", "ssc-cgl-signature.html"],
  ["railway form photo", "rrb-ntpc-signature.html"],
  ["my photo got rejected", "photocheck"],
  ["portal says invalid file", "fixrejection"],
  ["white background photo", "aibg"],
  ["passport size photo", "passportmaker"],
  ["print passport photos 4x6", "printsheet"],
  ["thumb impression", "thumbmaker"],
  ["handwritten declaration", "declaration"],
  ["increase image size in kb", "increase"],
  ["photo size badhao kb", "increase"],
  ["clean my signature", "sigclean"],
  ["scan aadhaar card", "docscan"],
  ["copy text from image", "ocr"],
  ["photo with name and date", "namedate"],
  ["hide aadhaar number", "redact"],
  ["iphone photo heic", "heic2jpg"],
  ["heic to jpg", "heic2jpg"],
  ["change dpi to 300", "dpi"],
  ["photo 200 dpi", "dpi"],
  ["signature maker", "signmaker"],
  ["draw signature online", "signmaker"],
  ["सिग्नेचर बनाना है", "signmaker"],
  ["photo and signature in one image together", "photosign"],
  ["signature below photo", "photosign"],
  ["aadhaar card print", "idprint"],
  ["pvc aadhaar", "idprint"],
  ["voter card print a4", "idprint"],
  ["compres foto", "compress"],
  ["pasword remove", "unlock"],
];

test("SureAI understands English, Hindi and Hinglish", async ({ page }) => {
  await page.goto("/pdf-tools.html");
  await page.waitForFunction(() => window.SureAI);
  const got = await page.evaluate((cases) => cases.map(([q]) => { const c = window.SureAI.answer(q).cards[0]; return c && (c.id || c.page); }), CASES);
  expect(Object.fromEntries(CASES.map(([q], i) => [q, got[i]]))).toEqual(Object.fromEntries(CASES));
});

test("ask, get tool cards, open the tool with the KB filled in", async ({ page }) => {
  await page.goto("/pdf-tools.html");
  const fab = page.locator(".sureai-fab");
  await expect(fab).toBeVisible();
  await fab.click();
  await expect(page.locator(".sureai-panel")).toBeVisible();
  await expect(page.locator(".sureai-in")).toBeFocused();
  await expect(page.locator(".sureai-chip")).toHaveCount(4);
  await page.locator(".sureai-in").fill("compress my photo to 20 kb");
  await page.keyboard.press("Enter");
  const card = page.locator(".sureai-msg.bot .sureai-tool").first();
  await expect(card).toContainText("Compress Image");
  await card.click();
  await expect(page).toHaveURL(/compress-image-to-20kb\.html$/);
  await expect(page.locator("#cKB")).toHaveValue("20");
});

test("Escape closes SureAI; a question it can't place gets the popular tools", async ({ page }) => {
  await page.goto("/");
  await page.locator(".sureai-fab").click();
  await page.locator(".sureai-in").fill("hello there");
  await page.keyboard.press("Enter");
  await expect(page.locator(".sureai-msg.bot").last().locator(".sureai-tool")).toHaveCount(4);
  await page.keyboard.press("Escape");
  await expect(page.locator(".sureai-panel")).toBeHidden();
  await expect(page.locator(".sureai-fab")).toBeFocused();
});

test("SureAI speaks Hindi in Hindi mode", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("uploadsure-lang", "hi"));
  await page.goto("/image-tools.html");
  await page.locator(".sureai-fab").click();
  await expect(page.locator(".sureai-head")).toContainText("बताइए क्या करना है");
  await page.locator(".sureai-chip").nth(1).click(); // "PDF जोड़ना है"
  await expect(page.locator(".sureai-msg.bot .sureai-tool").first()).toContainText("PDF जोड़ें");
});

test("SureAI panel passes axe (light and dark)", async ({ page }) => {
  for (const theme of ["light", "dark"]) {
    await page.addInitScript((t) => localStorage.setItem("uploadsure-theme", t), theme);
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto("/pdf-tools.html");
    await page.locator(".sureai-fab").click();
    await page.locator(".sureai-in").fill("merge pdf");
    await page.keyboard.press("Enter");
    await expect(page.locator(".sureai-tool").first()).toBeVisible();
    const r = await new AxeBuilder({ page }).include(".sureai").withTags(["wcag2a", "wcag2aa"]).analyze();
    const bad = r.violations.filter((v) => ["critical", "serious"].includes(v.impact)).map((v) => `${theme}: ${v.id} ${v.nodes[0].target.join(" ")} ${(v.nodes[0].any[0] || {}).message || ""}`);
    expect(bad, bad.join("\n")).toEqual([]);
  }
});

test("SureAI opens the page made for that size, or the tool with the size filled in", async ({ page }) => {
  await page.goto("/index.html");
  await page.waitForFunction(() => window.SureAI);
  const pages = await page.evaluate(() => [
    "photo under 50 kb", "photo 25 kb", "compress pdf to 1 mb", "pdf 300 kb", "resize photo 3.5 x 4.5 cm",
    "photo 200x230", "signature 6x2 cm", "merge pdf", "remove pdf password", "remove background", "jpg to pdf", "pdf to jpg",
    "change background of my photo", "svg to png", "compress photo without losing quality",
  ].map((q) => window.SureAI.answer(q).cards[0].page));
  expect(pages).toEqual([
    "compress-image-to-50kb.html", "image-tools.html?kb=25#t-compress", "compress-pdf-to-1mb.html", "compress-pdf-to-200kb.html?kb=300",
    "resize-photo-3-5x4-5-cm.html", "resize-photo-200x230.html", "resize-signature-6x2-cm.html", "merge-pdf.html", "remove-pdf-password.html",
    "remove-background.html", "jpg-to-pdf.html", "pdf-to-jpg.html", "change-photo-background.html", "image-tools.html#t-svg-png",
    "image-tools.html#t-smartcompress",
  ]);
});
