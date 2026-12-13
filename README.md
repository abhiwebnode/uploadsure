# UploadSure

Photo, signature and PDF tools for Indian exam and government portals: https://www.uploadsure.in

Everything runs in the browser. No file is ever uploaded, and after the first visit the whole site works offline (AI tools after a one-time "Save for offline").

## How it is built

Plain HTML, CSS and JavaScript, served as-is by GitHub Pages from `main`. There is no bundler.

| Path | What it is |
|---|---|
| `*.html` | Pages. Exam pages (`*-signature.html`, `passport-photo-india.html`) are generated, see below. |
| `js/` | Tool code. `utils.js` has shared helpers (`loadLib`, `makeZip`, `downloadAll`...). |
| `vendor/` | Pinned copies of pdf-lib, PDF.js, jsPDF, html2canvas, ONNX Runtime Web, OpenCV.js. |
| `models/` | AI models (background removal, face detection). |
| `service-worker.js` | Offline support. Its precache list is generated. |
| `tests/` | Playwright tests. |

## Before every push

```sh
node tools/build-sw.mjs     # refresh the service worker precache list
npm test                    # run the test suite
```

CI (`.github/workflows/test.yml`) runs both on every push and fails if the precache list is stale.

## Commands

```sh
npm install                 # once: test tooling only, the site has no runtime dependencies
npm run serve               # local server on http://127.0.0.1:8123
npm test                    # all tests (uses your installed Chrome)
npm run test:ui             # Playwright UI mode
node tools/build-exam-pages.mjs   # regenerate exam pages from data/exams.json
```

Note: regenerating exam pages also sets their `dateModified` and sitemap dates to today. Only do it when the specs actually changed.
