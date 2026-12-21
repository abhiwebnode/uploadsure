// Phones get a "Take a photo" button under every image drop zone.
import { test, expect } from "@playwright/test";
import { imageFile, download, imageSize, watchErrors, dismissConsent } from "./helpers.js";

test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });

let errors;
test.beforeEach(async ({ page }) => { await dismissConsent(page); errors = watchErrors(page); });
test.afterEach(() => expect(errors).toEqual([]));

test("camera photo goes into the tool like a gallery pick", async ({ page }) => {
  await page.goto("/compress-image-to-20kb.html");
  const cam = page.locator("#t-compress .cam-btn");
  await expect(cam).toBeVisible();
  await expect(cam).toHaveText("Take a photo");
  await expect(cam.locator('input[capture="environment"]')).toHaveCount(1);
  await cam.locator("input").setInputFiles(await imageFile(page, { w: 2000, h: 1500 }));
  const out = await download(page, () => page.locator("#cOut button").click());
  expect(out.bytes.length).toBeLessThanOrEqual(20 * 1024);
});

test("every image drop zone has exactly one camera option; PDF ones have none", async ({ page }) => {
  for (const url of ["/image-tools.html", "/pdf-tools.html", "/ai-tools.html", "/application-pack.html", "/ssc-cgl-signature.html",
                     "/id-card-print.html", "/photo-signature-joiner.html", "/thumb-impression-maker.html", "/heic-to-jpg.html"]) {
    await page.goto(url);
    await page.waitForTimeout(300);
    const bad = await page.evaluate(() => {
      const out = [];
      document.querySelectorAll('input[type="file"]:not(.cam-input)').forEach((inp) => {
        if (inp.hasAttribute("capture")) return;
        const image = /image/.test(inp.accept || "");
        const zone = inp.closest("label") || inp.parentElement;
        const next = zone.nextElementSibling;
        const hasCam = !!(next && next.classList.contains("cam-btn"));
        const box = zone.closest(".tool, .pack-item, .card") || zone.parentElement;
        const own = box && box.querySelector("input[capture]:not(.cam-input)");
        if (image && !hasCam && !own) out.push("no camera: " + (inp.id || inp.name));
        if (!image && hasCam) out.push("camera on non-image: " + inp.id);
      });
      if (document.querySelectorAll(".cam-btn + .cam-btn").length) out.push("duplicate buttons");
      return out;
    });
    expect(bad, url).toEqual([]);
  }
});

test("Hindi: the button is translated", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("uploadsure-lang", "hi"));
  await page.goto("/resize-photo-200x230.html");
  await expect(page.locator(".cam-btn").first()).toHaveText("फोटो लें");
});

test("desktop has no camera buttons", async ({ browser }) => {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, isMobile: false, hasTouch: false });
  const page = await ctx.newPage();
  await dismissConsent(page);
  await page.goto("/image-tools.html");
  await expect(page.locator(".cam-btn")).toHaveCount(0);
  await ctx.close();
});
