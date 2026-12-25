/*
  search.js
  ----------
  Global search for UploadSure.
  Finds tools (by name + keywords) and portal specs (by exam name).
  Opens on click or keyboard shortcut (/ or Ctrl+K).
  Pure vanilla JS, zero external dependencies.
*/

const SEARCH_INDEX = [

  /* ── IMAGE TOOLS ──────────────────────────────────────────── */
  { title: "Smart Compress",       page: "image-tools.html#t-smartcompress", category: "Image",  keywords: "compress smart auto quality png jpg webp reduce size kb" },
  { title: "Compress Image",       page: "image-tools.html#t-compress",      category: "Image",  keywords: "compress image reduce file size kb target 50kb 100kb photo" },
  { title: "Resize Image",         page: "image-tools.html#t-resize",        category: "Image",  keywords: "resize image pixels width height dimensions exact 200x230 350x350" },
  { title: "Crop Image",           page: "crop-image.html",          category: "Image",  keywords: "crop image cut trim drag box area" },
  { title: "Convert Format",       page: "image-tools.html#t-convert",       category: "Image",  keywords: "convert jpg jpeg png webp avif bmp ico svg format change" },
  { title: "WebP to JPG",          page: "webp-to-jpg.html",               category: "Image",  keywords: "webp to jpg jpeg converter chrome saved image" },
  { title: "JPG to PNG",           page: "jpg-to-png.html",                category: "Image",  keywords: "jpg jpeg to png converter" },
  { title: "PNG to JPG",           page: "png-to-jpg.html",                category: "Image",  keywords: "png to jpg jpeg converter webp screenshot only jpg allowed" },
  { title: "SVG ↔ PNG",           page: "svg-to-png.html",       category: "Image",  keywords: "svg png convert vector raster" },
  { title: "Rotate / Flip",        page: "rotate-image.html",        category: "Image",  keywords: "rotate flip 90 180 270 horizontal vertical mirror" },
  { title: "Watermark",            page: "watermark-photo.html",     category: "Image",  keywords: "watermark text logo stamp image opacity position" },
  { title: "Upscale Image",        page: "upscale-image.html",       category: "Image",  keywords: "enlarge increase resolution bigger enhance scale up" },
  { title: "Remove Background",    page: "image-tools.html#t-removebg",      category: "Image",  keywords: "remove background bg transparent cutout" },
  { title: "Face Blur",            page: "image-tools.html#t-blur",          category: "Image",  keywords: "blur face anonymize privacy hide person mosaic" },
  { title: "HTML to Image",        page: "html-to-image.html",          category: "Image",  keywords: "html css screenshot render image png" },
  { title: "Images to PDF",        page: "image-tools.html#t-i2pdf",         category: "Image",  keywords: "images to pdf jpg png combine merge photos pdf" },
  { title: "Social Media Resizer", page: "social-media-image-resizer.html",           category: "Image",  keywords: "social media resize instagram facebook twitter linkedin youtube whatsapp" },
  { title: "Meme Generator",       page: "meme-generator.html",          category: "Image",  keywords: "meme generator text impact caption top bottom funny" },
  { title: "Favicon Generator",    page: "favicon-generator.html",       category: "Image",  keywords: "favicon ico 16 32 48 icon website logo browser tab" },
  { title: "App Icon Generator",   page: "app-icon-generator.html",       category: "Image",  keywords: "app icon apple android ios xcode pwa 27 sizes" },
  { title: "Screenshot Studio",    page: "screenshot-mockup-generator.html",        category: "Image",  keywords: "screenshot device frame iphone android ipad macbook browser mockup app store" },
  { title: "OG Image Generator",   page: "og-image-generator.html",            category: "Image",  keywords: "og open graph social preview twitter facebook linkedin discord card 1200x630" },

  /* ── PDF TOOLS ────────────────────────────────────────────── */
  { title: "Merge PDF",            page: "pdf-tools.html#t-merge",           category: "PDF",    keywords: "merge pdf combine join multiple files one" },
  { title: "Split PDF",            page: "split-pdf.html",           category: "PDF",    keywords: "split pdf extract pages separate range" },
  { title: "Compress PDF",         page: "pdf-tools.html#t-pdfcompress",     category: "PDF",    keywords: "compress pdf reduce size kb mb smaller upload portal certificate" },
  { title: "Rotate PDF",           page: "rotate-pdf.html",      category: "PDF",    keywords: "rotate pdf pages 90 180 270 orientation" },
  { title: "Organize PDF Pages",   page: "organize-pdf-pages.html",        category: "PDF",    keywords: "organize reorder rearrange pages drag pdf" },
  { title: "PDF to JPG",           page: "pdf-tools.html#t-pdf2jpg",         category: "PDF",    keywords: "pdf to jpg jpeg image convert export pages" },
  { title: "Add Page Numbers",     page: "add-page-numbers-to-pdf.html",         category: "PDF",    keywords: "add page numbers pdf stamp footer header" },
  { title: "Watermark PDF",        page: "watermark-pdf.html",   category: "PDF",    keywords: "watermark pdf text diagonal stamp confidential" },
  { title: "Crop PDF Margins",     page: "crop-pdf.html",        category: "PDF",    keywords: "crop pdf margins trim whitespace border edges" },
  { title: "Sign PDF",             page: "sign-pdf.html",        category: "PDF",    keywords: "sign pdf signature image place digital" },
  { title: "Hide details (Redact)", page: "redact-pdf.html",         category: "PDF",    keywords: "redact hide mask aadhaar black out blur censor phone number address privacy pdf image" },
  { title: "Remove PDF password", page: "pdf-tools.html#t-unlock", category: "PDF", keywords: "remove pdf password unlock pdf decrypt aadhaar password bank statement e-pan form 16 itr protected pdf open without password restrictions print copy" },

  /* ── AI TOOLS ─────────────────────────────────────────────── */
  { title: "AI Background Remover",    page: "ai-tools.html#t-ai-bg",       category: "AI",     keywords: "ai background remove neural u2net hair person product transparent free" },
  { title: "Face Blur & Anonymizer",   page: "blur-face.html",     category: "AI",     keywords: "face blur anonymize detect automatic group photo ultraface ai" },
  { title: "Passport & ID Photo Maker",page: "passport-photo-maker.html",    category: "AI",     keywords: "passport photo id maker country spec india us uk eu canada australia japan background" },
  { title: "Object Remover",           page: "remove-object-from-photo.html",  category: "AI",     keywords: "object remove erase inpaint brush opencv fill background" },
  { title: "Photo Composite",          page: "change-photo-background.html",   category: "AI",     keywords: "photo composite place person background scene drag resize handles" },
  { title: "Photo Rejection Checker",  page: "photo-rejection-checker.html", category: "AI",     keywords: "photo rejected check verify face size blur shadow background exam form upload rejection reason checker" },
  { title: "Signature & Thumb Cleaner", page: "signature-cleaner.html",  category: "AI",     keywords: "signature clean white background shadow scan photo paper thumb impression left thumb ink darken crop 140x60" },
  { title: "Document Scanner",          page: "document-scanner.html",   category: "AI",     keywords: "scan document scanner aadhaar marksheet certificate photo to pdf straighten crop edges shadow camscanner kb limit" },
  { title: "Fix from error message",    page: "fix-rejection.html",         category: "Portal", keywords: "rejection error message fix file size kb limit exceeds dimensions pixels portal rejected" },
  { title: "Photo with name and date",  page: "photo-with-name-and-date.html", category: "Portal", keywords: "photo with name and date upsc tnpsc appsc name date below photo editor print name on photo date of photograph" },
  { title: "Image to text (OCR) — English & Hindi", page: "image-to-text.html", category: "AI", keywords: "ocr image to text photo to text copy text from image scanned pdf to text hindi ocr devanagari english extract text picture to text offline aadhaar text" },
  { title: "Thumb impression maker", page: "thumb-impression-maker.html", category: "Portal", keywords: "left thumb impression maker ibps sbi rrb 240x240 200 dpi 20-50 kb thumb print scan angutha nishan" },
  { title: "Handwritten declaration maker", page: "handwritten-declaration.html", category: "Portal", keywords: "handwritten declaration ibps sbi rrb 800x400 200 dpi 50-100 kb declaration text format upload" },
  { title: "Increase image size in KB", page: "increase-image-size-in-kb.html", category: "Image", keywords: "increase image size in kb increase photo size kb file too small minimum size 10kb 20kb" },
  { title: "Compress image to 10 KB", page: "compress-image-to-10kb.html", category: "Image", keywords: "compress image to 10kb reduce photo signature 10 kb pan signature" },
  { title: "Compress image to 30 KB", page: "compress-image-to-30kb.html", category: "Image", keywords: "compress image to 30kb reduce photo 30 kb neet signature cuet ctet" },
  { title: "Compress image to 200 KB", page: "compress-image-to-200kb.html", category: "Image", keywords: "compress image to 200kb reduce photo 200 kb upsc neet jee photo" },
  { title: "Compress image to 500 KB", page: "compress-image-to-500kb.html", category: "Image", keywords: "compress image to 500kb reduce photo 500 kb document scan" },
  { title: "Compress PDF to 100 KB", page: "compress-pdf-to-100kb.html", category: "PDF", keywords: "compress pdf to 100kb reduce pdf size 100 kb certificate" },
  { title: "Compress PDF to 500 KB", page: "compress-pdf-to-500kb.html", category: "PDF", keywords: "compress pdf to 500kb reduce pdf size 500 kb" },
  { title: "Compress PDF to 1 MB", page: "compress-pdf-to-1mb.html", category: "PDF", keywords: "compress pdf to 1mb reduce pdf size under 1 mb" },
  { title: "Resize photo to 200 × 230 px", page: "resize-photo-200x230.html", category: "Image", keywords: "200x230 photo resize ibps sbi photo size 20-50 kb" },
  { title: "Resize photo to 413 × 531 px", page: "resize-photo-413x531.html", category: "Image", keywords: "413x531 photo resize upsc neet jee cuet ctet 3.5x4.5 300 dpi" },
  { title: "Resize signature to 6 × 2 cm", page: "resize-signature-6x2-cm.html", category: "Image", keywords: "6x2 cm signature resize ssc signature size 472x157 10-20 kb" },
  { title: "Compress image to 20 KB", page: "compress-image-to-20kb.html", category: "Image", keywords: "compress image to 20kb reduce photo size 20 kb signature 20kb ssc ibps signature under 20kb jpg" },
  { title: "Compress image to 50 KB", page: "compress-image-to-50kb.html", category: "Image", keywords: "compress image to 50kb reduce photo size 50 kb photo under 50kb ibps sbi photo jpg" },
  { title: "Compress image to 100 KB", page: "compress-image-to-100kb.html", category: "Image", keywords: "compress image to 100kb reduce photo size 100 kb under 100kb certificate jpg" },
  { title: "Resize photo to 3.5 × 4.5 cm", page: "resize-photo-3-5x4-5-cm.html", category: "Image", keywords: "3.5 x 4.5 cm photo resize passport size photo 413x531 35x45 mm 3.5x4.5" },
  { title: "Merge PDF", page: "merge-pdf.html", category: "PDF", keywords: "merge pdf combine pdf join pdf files into one" },
  { title: "Compress PDF to 200 KB", page: "compress-pdf-to-200kb.html", category: "PDF", keywords: "compress pdf to 200kb reduce pdf size 200 kb 100kb 500kb pdf under 1mb" },
  { title: "Remove PDF password", page: "remove-pdf-password.html", category: "PDF", keywords: "remove pdf password unlock pdf aadhaar pdf password e-pan bank statement" },
  { title: "Remove background", page: "remove-background.html", category: "AI", keywords: "remove background bg remover transparent png cut out photo" },
  { title: "JPG to PDF", page: "jpg-to-pdf.html", category: "Image", keywords: "jpg to pdf image to pdf photos to pdf convert jpg pdf under kb" },
  { title: "PDF to JPG", page: "pdf-to-jpg.html", category: "PDF", keywords: "pdf to jpg pdf to image convert pdf pages to jpg" },
  { title: "HEIC to JPG (iPhone photos)", page: "heic-to-jpg.html", category: "Image", keywords: "heic to jpg heif iphone photo convert apple ipad jpeg batch heic converter offline open heic windows" },
  { title: "Change photo DPI (200 / 300)", page: "change-photo-dpi.html", category: "Image", keywords: "change dpi 300 dpi 200 dpi 72 dpi ppi resolution photo dpi converter print size without changing photo metadata" },
  { title: "Signature maker (draw or type)", page: "signature-maker.html", category: "Portal", keywords: "signature maker draw signature online type signature create make signature jpg exam size kb ssc ibps neet digital signature hindi signature generator" },
  { title: "Photo + signature in one image", page: "photo-signature-joiner.html", category: "Portal", keywords: "photo and signature in one image join combine merge signature below photo single jpg recruitment form photo with signature" },
  { title: "Aadhaar / PAN / Voter ID print", page: "id-card-print.html", category: "PDF", keywords: "aadhaar print pan card print voter id print e-aadhaar pdf a4 front back pvc card size 85.6 x 54 mm crop aadhaar card cut e-pan epic print aadhaar both sides one page" },
  { title: "Passport photo print sheet", page: "passport-photo-print-sheet.html", category: "Image", keywords: "passport size photo print sheet 4x6 a4 8 photos 30 photos print at home photo shop 3.5x4.5 cm 2x2 inch stamp size multiple copies layout" },

  /* ── APPLICATION PACK — PORTALS ───────────────────────────── */
  { title: "SSC — CGL, CHSL, MTS, GD",         page: "application-pack.html", category: "Portal", keywords: "ssc cgl chsl mts gd photo signature size 200x230 20kb 50kb jpg" },
  { title: "UPSC — Civil Services, NDA, CDS",   page: "application-pack.html", category: "Portal", keywords: "upsc civil services nda cds photo 20kb 200kb 413x531 signature three times 350 500 px 100kb" },
  { title: "IBPS / SBI — Banking PO, Clerk",    page: "application-pack.html", category: "Portal", keywords: "ibps sbi banking po clerk photo 200x230 signature 140x60" },
  { title: "NTA JEE Main",                      page: "application-pack.html", category: "Portal", keywords: "jee main nta photo signature size upload" },
  { title: "NTA NEET UG",                       page: "application-pack.html", category: "Portal", keywords: "neet ug nta photo passport postcard signature size" },
  { title: "Passport Photo — International",    page: "application-pack.html", category: "Portal", keywords: "passport photo international india us uk eu schengen canada australia china japan" },
  { title: "PAN Card — Protean / NSDL",         page: "application-pack.html", category: "Portal", keywords: "pan card protean nsdl photo signature" },
  { title: "Bank KYC",                          page: "application-pack.html", category: "Portal", keywords: "bank kyc photo id verification" },

  /* ── EXAM PAGES (one page per exam) ──────────────────────── */
  { title: "UploadSure हिन्दी में", page: "hindi.html", category: "Portal", keywords: "hindi हिन्दी हिंदी होम फोटो का साइज कम करें फोटो रिसाइज़ सिग्नेचर साइज pdf kb में कम करें सरकारी फ़ॉर्म" },
  { title: "परीक्षा फोटो और सिग्नेचर साइज (हिन्दी)", page: "exam-photo-size-hindi.html", category: "Portal", keywords: "hindi हिन्दी हिंदी फोटो साइज सिग्नेचर साइज परीक्षा फोटो का साइज कैसे कम करें kb ssc upsc ibps rrb neet jee photo size in hindi" },
  { title: "All Exams — Photo & Signature Size", page: "exam-photo-size.html", category: "Portal", keywords: "exam photo signature size kb pixels all exams list ssc upsc ibps sbi rrb neet jee cuet ctet gate pan passport india post" },
  { title: "SSC CGL", page: "ssc-cgl-signature.html", category: "Portal", keywords: "ssc cgl signature photo size kb resize" },
  { title: "SSC CHSL", page: "ssc-chsl-signature.html", category: "Portal", keywords: "ssc chsl ldc signature photo size kb resize" },
  { title: "SSC GD Constable", page: "ssc-gd-signature.html", category: "Portal", keywords: "ssc gd constable capf bsf crpf signature photo size kb resize" },
  { title: "SSC MTS", page: "ssc-mts-signature.html", category: "Portal", keywords: "ssc mts havaldar multi tasking signature photo size kb resize" },
  { title: "DSSSB", page: "dsssb-photo-signature.html", category: "Portal", keywords: "dsssb delhi postcard photo 5x7 signature left right thumb size kb resize tgt prt" },
  { title: "UPSC Civil Services (IAS)", page: "upsc-cse-photo-signature.html", category: "Portal", keywords: "upsc civil services ias cse photo signature size kb resize" },
  { title: "UPSC NDA / CDS / CAPF", page: "upsc-nda-cds-photo-signature.html", category: "Portal", keywords: "upsc nda cds capf photo signature size kb resize" },
  { title: "TNPSC (OTR, Group 1, 2, 4)", page: "tnpsc-photo-signature.html", category: "Portal", keywords: "tnpsc otr group 4 group 2 tamil nadu photo name date signature size kb resize" },
  { title: "APPSC (OTPR)", page: "appsc-photo-signature.html", category: "Portal", keywords: "appsc otpr andhra pradesh group 1 group 2 photo name date signature size kb resize" },
  { title: "IBPS PO", page: "ibps-po-photo-signature.html", category: "Portal", keywords: "ibps po photo signature size kb resize" },
  { title: "IBPS Clerk", page: "ibps-clerk-photo-signature.html", category: "Portal", keywords: "ibps clerk photo signature size kb resize" },
  { title: "IBPS RRB (PO & Clerk)", page: "ibps-rrb-photo-signature.html", category: "Portal", keywords: "ibps rrb po clerk photo signature size kb resize" },
  { title: "SBI PO", page: "sbi-po-photo-signature.html", category: "Portal", keywords: "sbi po photo signature size kb resize" },
  { title: "SBI Clerk (Junior Associate)", page: "sbi-clerk-photo-signature.html", category: "Portal", keywords: "sbi clerk junior associate photo signature size kb resize" },
  { title: "RBI Grade B", page: "rbi-grade-b-photo-signature.html", category: "Portal", keywords: "rbi grade b photo signature size kb resize" },
  { title: "PFRDA Grade A", page: "pfrda-grade-a-photo-signature.html", category: "Portal", keywords: "pfrda grade a assistant manager photo signature thumb declaration size kb" },
  { title: "Canara Bank Apprentice", page: "canara-bank-apprentice-photo-signature.html", category: "Portal", keywords: "canara bank apprentice photo signature thumb declaration size kb" },
  { title: "UIIC AO", page: "uiic-ao-photo-signature.html", category: "Portal", keywords: "uiic ao administrative officer united india insurance photo signature thumb declaration size kb" },
  { title: "UIIC Assistant", page: "uiic-assistant-photo-signature.html", category: "Portal", keywords: "uiic assistant united india insurance photo signature thumb declaration size kb" },
  { title: "RRB NTPC / Technician", page: "rrb-ntpc-signature.html", category: "Portal", keywords: "rrb ntpc technician railway signature photo size kb resize" },
  { title: "RRB Group D", page: "rrb-group-d-signature.html", category: "Portal", keywords: "rrb group d level 1 railway track maintainer signature photo size kb resize" },
  { title: "RRB ALP", page: "rrb-alp-signature.html", category: "Portal", keywords: "rrb alp assistant loco pilot railway signature photo size kb resize" },
  { title: "NEET UG", page: "neet-ug-photo-signature.html", category: "Portal", keywords: "neet ug photo signature size kb resize" },
  { title: "JEE Main", page: "jee-main-photo-signature.html", category: "Portal", keywords: "jee main photo signature size kb resize" },
  { title: "CUET UG", page: "cuet-ug-photo-signature.html", category: "Portal", keywords: "cuet ug photo signature size kb resize" },
  { title: "CTET", page: "ctet-photo-signature.html", category: "Portal", keywords: "ctet photo signature size kb resize" },
  { title: "GATE 2027", page: "gate-photo-signature.html", category: "Portal", keywords: "gate 2027 photo signature size kb resize" },
  { title: "Indian Passport (Passport Seva 2.0)", page: "passport-photo-india.html", category: "Portal", keywords: "indian passport seva 2 0 photo india signature size kb resize" },
  { title: "PAN Card (Protean / NSDL)", page: "pan-card-nsdl-photo-signature.html", category: "Portal", keywords: "pan card protean nsdl photo signature size kb resize" },
  { title: "PAN Card (UTIITSL)", page: "pan-card-uti-photo-signature.html", category: "Portal", keywords: "pan card utiitsl uti photo signature size kb resize" },
  { title: "India Post GDS", page: "india-post-gds-photo-signature.html", category: "Portal", keywords: "india post gds photo signature size kb resize" },
  { title: "UP Police Constable", page: "up-police-constable-signature.html", category: "Portal", keywords: "up police constable uppbpb upprpb sipahi signature size kb resize" },
  { title: "UP Police SI", page: "up-police-si-signature.html", category: "Portal", keywords: "up police si sub inspector daroga uppbpb upprpb signature size kb resize" },
  { title: "Bihar Police Constable", page: "bihar-police-constable-photo-signature.html", category: "Portal", keywords: "bihar police constable csbc sipahi photo hindi english signature size kb resize" },
  { title: "UPSSSC PET", page: "upsssc-pet-photo-signature.html", category: "Portal", keywords: "upsssc pet up lekhpal otr photo signature size kb resize" },
  { title: "RPSC (OTR)", page: "rpsc-signature.html", category: "Portal", keywords: "rpsc ras rajasthan otr sso signature thumb hindi english size kb resize" },
  { title: "UGC NET", page: "ugc-net-photo-signature.html", category: "Portal", keywords: "ugc net jrf nta photo signature size kb resize" },
  { title: "CUET PG 2027", page: "cuet-pg-photo-signature.html", category: "Portal", keywords: "cuet pg 2027 nta photo signature size kb resize" },
  { title: "UPPSC (OTR)", page: "uppsc-photo-signature.html", category: "Portal", keywords: "uppsc pcs ro aro otr photo signature size kb resize" },
  { title: "MPSC (Maharashtra)", page: "mpsc-photo-signature.html", category: "Portal", keywords: "mpsc maharashtra rajyaseva photo signature size kb pixel resize" },
  { title: "NEET PG", page: "neet-pg-photo-signature.html", category: "Portal", keywords: "neet pg nbems photo signature thumb size kb resize" },
  { title: "CMAT 2027", page: "cmat-photo-signature.html", category: "Portal", keywords: "cmat 2027 mba nta photo signature size kb resize" },
  { title: "NIFT (NIFTEE 2027)", page: "nift-photo-signature.html", category: "Portal", keywords: "nift niftee 2027 fashion nta photo signature size kb resize" },
  { title: "CSIR NET", page: "csir-net-photo-signature.html", category: "Portal", keywords: "csir net jrf nta photo signature size kb resize" },
  { title: "NABARD Grade A", page: "nabard-grade-a-photo-signature.html", category: "Portal", keywords: "nabard grade a assistant manager rdbs photo signature thumb declaration size kb resize" },
  { title: "Eastern Railway Apprentice", page: "eastern-railway-apprentice-photo-signature.html", category: "Portal", keywords: "eastern railway apprentice rrc er kolkata act apprentice iti photo signature thumb size kb resize" },
  { title: "JKSSB", page: "jkssb-signature.html", category: "Portal", keywords: "jkssb jammu kashmir ssb signature photo size kb resize" },
  { title: "Kerala PSC (Thulasi)", page: "kerala-psc-photo-signature.html", category: "Portal", keywords: "kerala psc thulasi otr photo name date signature size kb resize" },
  { title: "VITEEE 2027", page: "viteee-signature.html", category: "Portal", keywords: "viteee vit vellore engineering entrance signature photo size kb resize" },
  { title: "MPPSC", page: "mppsc-photo-signature.html", category: "Portal", keywords: "mppsc mp state service rajya seva photo name date signature size kb resize" },
  { title: "RSSB Rajasthan (OTR)", page: "rssb-signature.html", category: "Portal", keywords: "rssb rsmssb rajasthan otr cet signature thumb hindi english size kb resize" },
];

/* ── CATEGORY COLOURS ── */
const CAT_COLOR = {
  Image:  { bg: "rgba(19,74,114,0.10)",  text: "var(--ink)" },
  PDF:    { bg: "rgba(192,57,43,0.10)",  text: "#c0392b" },
  AI:     { bg: "rgba(26,122,74,0.10)",  text: "#1a7a4a" },
  Portal: { bg: "rgba(160,100,11,0.12)", text: "#a0640b" },
};

function initSearch() {
  const bar    = document.getElementById("searchBar");
  const input  = document.getElementById("searchInput");
  const results= document.getElementById("searchResults");
  if (!bar || !input || !results) return;

  let activeIdx = -1;
  let filtered  = [];

  /* Open / close */
  input.addEventListener("focus", () => bar.classList.add("open"));
  input.addEventListener("blur", () => {
    setTimeout(() => {
      bar.classList.remove("open");
      activeIdx = -1;
    }, 180);
  });

  /* Keyboard shortcut: "/" or Ctrl+K */
  document.addEventListener("keydown", e => {
    if ((e.key === "/" && !isInputFocused()) ||
        (e.key === "k" && (e.ctrlKey || e.metaKey))) {
      e.preventDefault();
      input.focus();
      input.select();
    }
    if (e.key === "Escape") { input.blur(); }
  });

  /* Search on input */
  input.addEventListener("input", () => {
    const q = input.value.trim().toLowerCase();
    if (!q) { results.innerHTML = ""; activeIdx = -1; return; }

    filtered = SEARCH_INDEX.filter(item => {
      const q2 = q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      // Word-boundary match on title so "upsc" doesn't hit "Upscale"
      const titleMatch = new RegExp(`(^|\\s|-)${q2}($|\\s|-)`, "i").test(item.title);
      const keywordMatch = item.keywords.toLowerCase().includes(q);
      const categoryMatch = item.category.toLowerCase().includes(q);
      return titleMatch || keywordMatch || categoryMatch;
    }).slice(0, 8);

    renderResults();
  });

  /* Arrow keys + Enter */
  input.addEventListener("keydown", e => {
    if (!filtered.length) return;
    if (e.key === "ArrowDown") { e.preventDefault(); activeIdx = Math.min(activeIdx + 1, filtered.length - 1); renderResults(); }
    if (e.key === "ArrowUp")   { e.preventDefault(); activeIdx = Math.max(activeIdx - 1, 0); renderResults(); }
    if (e.key === "Enter" && activeIdx >= 0) {
      navigate(filtered[activeIdx]);
    } else if (e.key === "Enter" && filtered.length) {
      navigate(filtered[0]);
    }
  });

  function renderResults() {
    if (!filtered.length) {
      results.innerHTML = `<div class="search-empty">No results for "${input.value.trim()}"</div>`;
      return;
    }
    results.innerHTML = filtered.map((item, i) => {
      const col = CAT_COLOR[item.category] || CAT_COLOR.Image;
      const active = i === activeIdx ? " active" : "";
      return `<a class="search-result${active}" href="${item.page}" data-idx="${i}">
        <span class="search-cat" style="background:${col.bg};color:${col.text}">${item.category}</span>
        <span class="search-title">${highlight(item.title, input.value.trim())}</span>
      </a>`;
    }).join("");

    /* Click on result */
    results.querySelectorAll(".search-result").forEach(el => {
      el.addEventListener("mousedown", e => {
        e.preventDefault();
        navigate(filtered[+el.dataset.idx]);
      });
    });
  }

  function navigate(item) {
    input.blur();
    results.innerHTML = "";
    input.value = "";
    window.location.href = item.page;
  }

  function highlight(text, query) {
    if (!query) return text;
    const re = new RegExp(`(${query.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")})`, "gi");
    return text.replace(re, "<mark>$1</mark>");
  }

  function isInputFocused() {
    const t = document.activeElement?.tagName;
    return t === "INPUT" || t === "TEXTAREA" || t === "SELECT";
  }
}

document.addEventListener("DOMContentLoaded", initSearch);
