/*
  ocr-worker.js
  -------------
  Thin wrapper around tesseract.js's worker (vendor/tesseract/worker.min.js).
  The Hindi language data asks for two settings this Tesseract build no
  longer has, so every Hindi run printed "Warning: Parameter not found: …"
  as console errors. They are harmless; drop just those lines.
*/
(() => {
  const quiet = (fn) => (...args) => {
    if (typeof args[0] === "string" && /^Warning: Parameter not found:/.test(args[0])) return;
    fn(...args);
  };
  console.error = quiet(console.error.bind(console));
  console.warn = quiet(console.warn.bind(console));
  console.log = quiet(console.log.bind(console));
})();
importScripts("/vendor/tesseract/worker.min.js");
