// Accessibility: no critical or serious axe violations on main pages.
import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { dismissConsent } from "./helpers.js";

const MAIN = ["/index.html", "/hindi.html", "/image-tools.html", "/pdf-tools.html", "/ai-tools.html", "/application-pack.html", "/ssc-cgl-signature.html", "/dsssb-photo-signature.html", "/passport-photo-print-sheet.html", "/image-to-text.html", "/ibps-po-photo-signature-hindi.html", "/exam-photo-size-hindi.html", "/fix-rejection.html", "/shared.html"];

test.beforeEach(async ({ page }) => dismissConsent(page));

for (const url of MAIN) {
  test(`a11y: ${url}`, async ({ page }) => {
    // Animations stopped (prefers-reduced-motion, which the site supports):
    // a scan mid-fade sees half-transparent text and fails at random.
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto(url);
    await page.waitForLoadState("load");
    const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa"]).analyze();
    const found = new Map();
    for (const v of results.violations.filter((v) => ["critical", "serious"].includes(v.impact)))
      found.set(v.id, `${v.impact} ${v.id}: ${v.help} e.g. ${v.nodes[0].target.join(" ")} :: ${(v.nodes[0].any[0] || {}).message || ""}`);
    const report = [...found.values()];
    expect(report, report.join("\n")).toEqual([]);
  });
}

for (const url of ["/index.html", "/pdf-tools.html", "/image-tools.html"]) {
  test(`a11y (dark theme): ${url}`, async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem("uploadsure-theme", "dark"));
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto(url);
    await page.waitForLoadState("load");
    const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa"]).analyze();
    const report = results.violations.filter((v) => ["critical", "serious"].includes(v.impact))
      .map((v) => `${v.impact} ${v.id}: ${v.help} e.g. ${v.nodes[0].target.join(" ")} :: ${(v.nodes[0].any[0] || {}).message || ""}`);
    expect(report, report.join("\n")).toEqual([]);
  });
}

// Tool pages translated on the device: Hindi text must keep contrast and labels.
for (const url of ["/pdf-tools.html", "/image-tools.html", "/ai-tools.html", "/fix-rejection.html"]) {
  test(`a11y (Hindi mode): ${url}`, async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem("uploadsure-lang", "hi"));
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto(url);
    await page.waitForLoadState("load");
    await expect(page.locator("html")).toHaveAttribute("lang", "hi");
    const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa"]).analyze();
    const report = results.violations.filter((v) => ["critical", "serious"].includes(v.impact))
      .map((v) => `${v.impact} ${v.id}: ${v.help} e.g. ${v.nodes[0].target.join(" ")} :: ${(v.nodes[0].any[0] || {}).message || ""}`);
    expect(report, report.join("\n")).toEqual([]);
  });
}
