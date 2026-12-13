/*
  inpaint-worker.js
  ------------------
  Runs OpenCV's inpainting (Object Remover) off the main thread.
  OpenCV.js is a 10 MB WebAssembly build: compiling it and running
  cv.inpaint on the page froze scrolling and taps for seconds on
  phones. Here it happens in the background and the page stays live.

  Protocol: postMessage({ id, src: ImageData, mask: ImageData })
         -> { id, ok: true, result: ImageData } | { id, ok: false, error }
  The mask is any image where painted (non-black) pixels mark the
  area to fill.
*/

let cvReady = null;

function loadOpenCV() {
  if (cvReady) return cvReady;
  // Resolve with no value: OpenCV's module object has its own .then(),
  // so resolving a promise *with* it never settles. Read self.cv instead.
  cvReady = new Promise((resolve, reject) => {
    // Hook must exist before the script runs, or the init event is missed.
    self.Module = { onRuntimeInitialized: () => resolve() };
    try {
      importScripts("/vendor/opencv/opencv.js");
    } catch (e) {
      reject(new Error("Could not load the removal engine."));
      return;
    }
    if (self.cv && self.cv.Mat) resolve(); // already initialised synchronously
  });
  cvReady.catch(() => { cvReady = null; });
  return cvReady;
}

function inpaint(cv, src, mask) {
  const mats = [];
  const track = (m) => { mats.push(m); return m; };
  try {
    const srcRGBA = track(cv.matFromImageData(src));
    const maskRGBA = track(cv.matFromImageData(mask));
    const srcRGB = track(new cv.Mat());
    cv.cvtColor(srcRGBA, srcRGB, cv.COLOR_RGBA2RGB);
    const maskGray = track(new cv.Mat());
    cv.cvtColor(maskRGBA, maskGray, cv.COLOR_RGBA2GRAY);
    // Any painted pixel (>10) becomes part of the area to fill.
    cv.threshold(maskGray, maskGray, 10, 255, cv.THRESH_BINARY);
    const dstRGB = track(new cv.Mat());
    cv.inpaint(srcRGB, maskGray, dstRGB, 3, cv.INPAINT_TELEA);
    const dstRGBA = track(new cv.Mat());
    cv.cvtColor(dstRGB, dstRGBA, cv.COLOR_RGB2RGBA);
    return new ImageData(new Uint8ClampedArray(dstRGBA.data), src.width, src.height);
  } finally {
    // Free WebAssembly heap memory even if a step throws.
    mats.forEach((m) => m.delete());
  }
}

self.onmessage = async (event) => {
  const { id, src, mask, warmup } = event.data;
  try {
    await loadOpenCV();
    const cv = self.cv;
    if (warmup) { self.postMessage({ id, ok: true }); return; }
    const result = inpaint(cv, src, mask);
    self.postMessage({ id, ok: true, result }, [result.data.buffer]);
  } catch (err) {
    self.postMessage({ id, ok: false, error: (err && err.message) || String(err) });
  }
};
