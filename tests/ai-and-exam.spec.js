// AI tools (local models) and the exam-page spec fixer.
import { test, expect } from "@playwright/test";
import { imageFile, download, imageSize, watchErrors, dismissConsent } from "./helpers.js";

let errors;
test.beforeEach(async ({ page }) => { await dismissConsent(page); errors = watchErrors(page); });
test.afterEach(() => expect(errors).toEqual([]));

test("background remover runs the local model", async ({ page }) => {
  await page.goto("/ai-tools.html");
  await page.setInputFiles("#aiBgFile", await imageFile(page, { w: 400, h: 300 }));
  await expect(page.locator("#aiBgOut img").first()).toBeVisible({ timeout: 45_000 });
});

test("object remover fills the painted area (OpenCV in a worker)", async ({ page }) => {
  await page.goto("/ai-tools.html");
  await page.setInputFiles("#objRemoveFile", await imageFile(page, { w: 600, h: 400, face: false }));
  const canvas = page.locator("#objRemoveCanvas");
  await canvas.scrollIntoViewIfNeeded();
  const box = await canvas.boundingBox();
  // The test image has a red square at 10-18% of width/height.
  await page.mouse.move(box.x + box.width * 0.08, box.y + box.height * 0.08);
  await page.mouse.down();
  for (let f = 0.08; f <= 0.2; f += 0.02) await page.mouse.move(box.x + box.width * f, box.y + box.height * f, { steps: 3 });
  for (let f = 0.08; f <= 0.2; f += 0.02) await page.mouse.move(box.x + box.width * 0.2, box.y + box.height * f, { steps: 3 });
  for (let f = 0.08; f <= 0.2; f += 0.02) await page.mouse.move(box.x + box.width * f, box.y + box.height * 0.2, { steps: 3 });
  for (let f = 0.08; f <= 0.2; f += 0.02) await page.mouse.move(box.x + box.width * 0.08, box.y + box.height * f, { steps: 3 });
  await page.mouse.up();
  await page.click("#objRemoveFill");
  await expect(page.locator("#objRemoveOut img")).toBeVisible({ timeout: 45_000 });
  expect(await page.evaluate(() => typeof window.cv)).toBe("undefined"); // stayed off the page
});

test("exam page fixes a signature to spec (SSC CGL)", async ({ page }) => {
  await page.goto("/ssc-cgl-signature.html");
  const spec = JSON.parse(await page.locator("#exam-spec").textContent()).docs.signature;
  await page.locator('.drop input[type="file"]').first().setInputFiles(await imageFile(page, { w: 1200, h: 500, face: false }));
  const out = await download(page, () => page.locator(".result .dl").first().click());
  expect(imageSize(out.bytes)).toMatchObject({ w: spec.width, h: spec.height, type: "jpeg" });
  expect(out.bytes.length).toBeGreaterThanOrEqual(spec.minKB * 1024);
  expect(out.bytes.length).toBeLessThanOrEqual(spec.maxKB * 1000);
});

// New exam pages: the first upload box on each page makes a file inside its band.
for (const [file, key] of [["tnpsc-photo-signature.html", "photo"], ["dsssb-photo-signature.html", "postcardPhoto"]]) {
  test(`exam page fixes the first document to spec (${file})`, async ({ page }) => {
    await page.goto("/" + file);
    const docs = JSON.parse(await page.locator("#exam-spec").textContent()).docs;
    expect(Object.keys(docs)[0]).toBe(key);
    const spec = docs[key];
    await page.locator('.drop input[type="file"]').first().setInputFiles(await imageFile(page, { w: 1500, h: 2000, face: true }));
    const out = await download(page, () => page.locator(".result .dl").first().click());
    expect(imageSize(out.bytes)).toMatchObject({ w: spec.width, h: spec.height, type: "jpeg" });
    expect(out.bytes.length).toBeGreaterThanOrEqual(spec.minKB * 1024);
    expect(out.bytes.length).toBeLessThanOrEqual(spec.maxKB * 1000);
  });
}

// State exams and UGC NET: every upload box on the page makes a file inside the official band.
for (const [file, bands] of [
  ["up-police-constable-signature.html", { signature: [30, 50] }],
  ["bihar-police-constable-photo-signature-hindi.html", { photo: [15, 25], signature: [15, 25], signatureHindi: [15, 25] }],
  ["upsssc-pet-photo-signature.html", { photo: [50, 100], signature: [20, 50] }],
  ["rpsc-signature.html", { signature: [20, 50], signatureHindi: [20, 50], thumb: [20, 50] }],
  ["ugc-net-photo-signature.html", { photo: [10, 200], signature: [10, 50] }],
  ["cuet-pg-photo-signature.html", { photo: [10, 200], signature: [10, 50] }],
  ["uppsc-photo-signature.html", { photo: [10, 50], signature: [10, 30] }],
  ["mpsc-photo-signature-hindi.html", { photo: [5, 50], signature: [5, 50] }],
  ["neet-pg-photo-signature.html", { photo: [20, 80], signature: [20, 80], thumb: [20, 80] }],
  ["cmat-photo-signature.html", { photo: [10, 200], signature: [10, 50] }],
  ["nift-photo-signature-hindi.html", { photo: [10, 200], signature: [10, 50] }],
  ["csir-net-photo-signature.html", { photo: [10, 200], signature: [10, 50] }],
  ["mppsc-photo-signature.html", { photo: [25, 100], signature: [25, 100] }],
  ["rssb-signature.html", { signature: [20, 50], signatureHindi: [20, 50], thumb: [20, 50] }],
  ["pfrda-grade-a-photo-signature.html", { photo: [20, 50], signature: [10, 20], thumb: [10, 20], declaration: [20, 50] }],
  ["rbi-grade-b-photo-signature.html", { photo: [20, 50], signature: [10, 20], thumb: [20, 50], declaration: [50, 100] }],
  ["uiic-ao-photo-signature-hindi.html", { photo: [20, 50], signature: [10, 20], thumb: [20, 50], declaration: [50, 100] }],
  ["ctet-photo-signature.html", { photo: [10, 100], signature: [3, 30] }],
  ["nabard-grade-a-photo-signature.html", { photo: [20, 50], signature: [10, 20], thumb: [20, 50], declaration: [50, 100] }],
  ["eastern-railway-apprentice-photo-signature-hindi.html", { photo: [20, 50], signature: [10, 40], thumb: [10, 40] }],
  ["jkssb-signature.html", { signature: [10, 20] }],
  ["kerala-psc-photo-signature.html", { photo: [5, 30], signature: [5, 30] }],
  ["viteee-signature-hindi.html", { signature: [20, 300] }],
  ["uiic-assistant-photo-signature.html", { photo: [20, 50], signature: [10, 20], thumb: [20, 50], declaration: [50, 100] }],
  ["up-police-si-signature.html", { signature: [30, 50] }],
  ["ssc-gd-signature.html", { signature: [10, 20] }],
  ["ssc-mts-signature-hindi.html", { signature: [10, 20] }],
  ["rrb-group-d-signature.html", { signature: [30, 49] }],
  ["rrb-alp-signature-hindi.html", { signature: [30, 49] }],
  ["cuet-ug-photo-signature.html", { photo: [10, 200], signature: [10, 50] }],
]) {
  test(`exam page fixes every document to the official band (${file})`, async ({ page }) => {
    await page.goto("/" + file);
    const docs = JSON.parse(await page.locator("#exam-spec").textContent()).docs;
    expect(Object.fromEntries(Object.entries(docs).map(([k, d]) => [k, [d.minKB, d.maxKB]]))).toEqual(bands);
    const boxes = page.locator('.drop input[type="file"]');
    await expect(boxes).toHaveCount(Object.keys(bands).length);
    for (const [i, [key, [min, max]]] of Object.entries(bands).entries()) {
      await boxes.nth(i).setInputFiles(await imageFile(page, key === "photo" ? { w: 1500, h: 2000 } : { w: 1400, h: 600, face: false }));
      const out = await download(page, () => page.locator(".result.show .dl").nth(i).click());
      expect(imageSize(out.bytes)).toMatchObject({ w: docs[key].width, h: docs[key].height, type: "jpeg" });
      expect(out.bytes.length).toBeGreaterThanOrEqual(min * 1024);
      expect(out.bytes.length).toBeLessThanOrEqual(max * 1000);
    }
  });
}

test("SureAI finds the state exams and UGC NET", async ({ page }) => {
  await page.goto("/index.html");
  await page.waitForFunction(() => window.SureAI);
  const pages = await page.evaluate(() => ["up police signature size", "bihar police photo size", "upsssc pet photo size", "rpsc signature size", "ugc net photo size", "upsc photo size", "neet photo size", "cuet pg photo size", "cuet photo size", "neet pg signature size", "uppsc photo size", "mpsc photo size",
    "csir net photo size", "csir ugc net signature size", "cmat photo size", "nift photo size", "mppsc photo size", "rssb signature size",
    "ssc gd signature size", "ssc mts signature size", "ssc chsl signature size", "rrb group d signature size", "rrb alp signature size", "rrb ntpc signature size", "up police si signature size", "uiic assistant photo size", "uiic ao photo size",
    "nabard grade a photo size", "eastern railway apprentice photo size", "jkssb signature size", "kerala psc photo size", "viteee signature size", "canara bank apprentice photo size"]
    .map((q) => window.SureAI.answer(q).cards[0].page));
  expect(pages).toEqual(["up-police-constable-signature.html", "bihar-police-constable-photo-signature.html", "upsssc-pet-photo-signature.html",
    "rpsc-signature.html", "ugc-net-photo-signature.html", "upsc-cse-photo-signature.html", "neet-ug-photo-signature.html",
    "cuet-pg-photo-signature.html", "cuet-ug-photo-signature.html", "neet-pg-photo-signature.html", "uppsc-photo-signature.html", "mpsc-photo-signature.html",
    "csir-net-photo-signature.html", "csir-net-photo-signature.html", "cmat-photo-signature.html", "nift-photo-signature.html", "mppsc-photo-signature.html", "rssb-signature.html",
    "ssc-gd-signature.html", "ssc-mts-signature.html", "ssc-chsl-signature.html", "rrb-group-d-signature.html", "rrb-alp-signature.html", "rrb-ntpc-signature.html", "up-police-si-signature.html", "uiic-assistant-photo-signature.html", "uiic-ao-photo-signature.html",
    "nabard-grade-a-photo-signature.html", "eastern-railway-apprentice-photo-signature.html", "jkssb-signature.html", "kerala-psc-photo-signature.html", "viteee-signature.html", "canara-bank-apprentice-photo-signature.html"]);
});

// Rajasthan OTR (RPSC and RSSB): every image must be 280×80 to 560×160 px.
test("Rajasthan OTR files stay inside the official pixel limits", async ({ page }) => {
  await page.goto("/rpsc-signature.html");
  const specs = await page.evaluate(() => fetch("js/exam-specs.js").then((r) => r.text()));
  for (const file of ["rpsc-signature.html", "rssb-signature.html"]) {
    expect(specs).toContain(file);
    await page.goto("/" + file);
    await expect(page.locator("main")).toContainText("Use a scanner, not your phone camera");
    await expect(page.locator("main")).not.toContainText("photograph it from above");
    const docs = JSON.parse(await page.locator("#exam-spec").textContent()).docs;
    for (const d of Object.values(docs)) {
      expect(d.width).toBeGreaterThanOrEqual(280); expect(d.width).toBeLessThanOrEqual(560);
      expect(d.height).toBeGreaterThanOrEqual(80); expect(d.height).toBeLessThanOrEqual(160);
    }
  }
});

// MPSC: names of 10 characters or less, no special characters. UPPSC: 200 DPI, RRB: 100 DPI.
test("exam files carry the portal's file name and DPI", async ({ page }) => {
  const make = async (url) => {
    await page.goto(url);
    await page.locator('.drop input[type="file"]').first().setInputFiles(await imageFile(page, { w: 1500, h: 2000 }));
    return download(page, () => page.locator(".result.show .dl").first().click());
  };
  const dpi = (b) => { const i = b.indexOf("JFIF\0"); return [b[i + 7], b.readUInt16BE(i + 8)]; }; // [unit 1 = inch, x density]
  expect((await make("/mpsc-photo-signature.html")).name).toBe("photo.jpg");
  expect(dpi(Buffer.from((await make("/uppsc-photo-signature.html")).bytes))).toEqual([1, 200]);
  expect(dpi(Buffer.from((await make("/rrb-ntpc-signature.html")).bytes))).toEqual([1, 100]);
});

/** A phone photo of a pen signature on slightly shaded paper. */
async function signaturePhoto(page) {
  const b64 = await page.evaluate(() => {
    const c = document.createElement("canvas");
    c.width = 1200; c.height = 600;
    const x = c.getContext("2d");
    const g = x.createLinearGradient(0, 0, 1200, 600);
    g.addColorStop(0, "#efece4"); g.addColorStop(1, "#b9b6ae");
    x.fillStyle = g; x.fillRect(0, 0, 1200, 600);
    x.strokeStyle = "#1b1b22"; x.lineWidth = 9; x.lineCap = "round";
    x.beginPath(); x.moveTo(220, 380);
    for (let i = 1; i <= 160; i++) x.lineTo(220 + i * 4.6, 310 + Math.sin(i / 6) * 90 * Math.cos(i / 50));
    x.stroke();
    return c.toDataURL("image/jpeg", 0.9).split(",")[1];
  });
  return { name: "sign.jpg", mimeType: "image/jpeg", buffer: Buffer.from(b64, "base64") };
}

// Signature & Thumb Cleaner: each preset lands inside its form's KB range.
for (const [preset, w, h, minKB, maxKB] of [
  ["sig-140x60", 140, 60, 10, 20],
  ["sig-472x157", 472, 157, 10, 20],
  ["sig-280x120", 280, 120, 30, 49],
  ["sig-400x500", 400, 500, 20, 100],
  ["thumb-240", 240, 240, 20, 50],
]) {
  test(`signature cleaner makes ${minKB}-${maxKB} KB (${preset})`, async ({ page }) => {
    await page.goto("/ai-tools.html");
    await page.selectOption("#sigCleanPreset", preset);
    await page.setInputFiles("#sigCleanFile", await signaturePhoto(page));
    const out = await download(page, () => page.locator("#sigCleanOut .act-row button").click());
    expect(imageSize(out.bytes)).toMatchObject({ w, h, type: "jpeg" });
    expect(out.bytes.length).toBeGreaterThanOrEqual(minKB * 1024);
    expect(out.bytes.length).toBeLessThanOrEqual(maxKB * 1000);
  });
}

// Quick background check: a plain wall passes even with shoulders at the
// edges, uneven light and camera noise; a real background does not.
for (const [scene, plain, light] of [
  ["wall", true, true],
  ["unevenWall", true, true],
  ["darkWall", true, false],
  ["shelf", false, null],
  ["curtain", false, null],
  ["window", false, null],
]) {
  test(`background check: ${scene}`, async ({ page }) => {
    await page.goto("/ibps-po-photo-signature.html");
    const results = await page.evaluate((scene) => [[200, 230], [110, 140], [413, 531]].map(([w, h]) => {
      const c = document.createElement("canvas");
      c.width = w; c.height = h;
      const x = c.getContext("2d");
      const g = x.createLinearGradient(0, 0, w, h * 0.5);
      const [a, b] = { unevenWall: ["#f4efe6", "#bdb8b0"], darkWall: ["#6a6a6a", "#5c5c5c"] }[scene] || ["#f1efea", "#e2e0da"];
      g.addColorStop(0, a); g.addColorStop(1, b);
      x.fillStyle = g; x.fillRect(0, 0, w, h);
      if (scene === "shelf") for (let i = 0; i < 12; i++) {
        x.fillStyle = ["#7a3b2e", "#2f5d8a", "#d9b44a", "#3d6b4f"][i % 4];
        x.fillRect((i * w) / 12, 0, w / 14, h * 0.6);
      }
      if (scene === "curtain") for (let i = 0; i < 10; i++) {
        x.fillStyle = i % 2 ? "#e8d8c0" : "#a8845c";
        x.fillRect((i * w) / 10, 0, w / 10 + 1, h);
      }
      if (scene === "window") { x.fillStyle = "#4b5a48"; x.fillRect(w * 0.6, 0, w * 0.4, h * 0.6); }
      x.fillStyle = "#241c18"; x.beginPath(); x.ellipse(w / 2, h * 0.36, w * 0.25, h * 0.29, 0, 0, 7); x.fill();
      x.fillStyle = "#c98f6b"; x.beginPath(); x.ellipse(w / 2, h * 0.42, w * 0.19, h * 0.25, 0, 0, 7); x.fill();
      x.fillStyle = "#23304f"; x.beginPath(); x.ellipse(w / 2, h, w * 0.62, h * 0.3, 0, 0, 7); x.fill();
      const d = x.getImageData(0, 0, w, h);
      let n = 11;
      for (let i = 0; i < d.data.length; i++) if (i % 4 !== 3) { n = (n * 16807) % 2147483647; d.data[i] += (n / 2147483647 - 0.5) * 16; }
      x.putImageData(d, 0, 0);
      return sampleBorderForPlainBackground(c);
    }), scene);
    for (const r of results) {
      expect(r.isPlain).toBe(plain);
      if (light !== null) expect(r.isLight).toBe(light);
    }
  });
}

// Exams that share a size still need their own text: facts from their own notice and a link to it.
test("split exam pages each carry their own notice facts", async ({ page }) => {
  const seen = new Set();
  const slugs = ["ssc-gd-signature", "ssc-mts-signature", "rrb-group-d-signature", "rrb-alp-signature", "up-police-si-signature", "uiic-assistant-photo-signature",
    "nabard-grade-a-photo-signature", "eastern-railway-apprentice-photo-signature", "jkssb-signature", "viteee-signature", "kerala-psc-photo-signature"];
  for (const end of [".html", "-hindi.html"]) { // English first: after a Hindi page the site stays in Hindi
    for (const file of slugs.map((f) => f + end)) {
      await page.goto("/" + file);
      expect(page.url()).toContain(file);
      const items = page.locator("#notice li");
      expect(await items.count()).toBeGreaterThanOrEqual(3);
      await expect(page.locator("#notice a")).toHaveAttribute("href", /^https:/);
      const text = await page.locator("#notice ul").innerText();
      expect(seen.has(text)).toBe(false);
      seen.add(text);
    }
  }
});
