/*
  sureai.js — SureAI, the tool finder at the bottom-right of every page
  --------------------------------------------------------------------
  The user says what they need in English, Hindi or Hinglish ("photo 50kb
  se kam karo", "pdf jodna hai", "आधार का पासवर्ड हटाना है") and SureAI
  answers with the tools that do it. Clicking a tool opens it.

  It runs on the device like every other tool: no model download, no
  server, nothing typed leaves the browser. Words are mapped to concepts
  (CONCEPTS), concepts to tools (TOOLS); exam names (EXAMS) go to their
  exam page; a KB number is passed on to the compressor.
*/
(function () {
  "use strict";
  if (window.__sureai) return;
  window.__sureai = true;

  const HI = document.documentElement.lang === "hi";
  const T = (en, hi) => (HI ? hi : en);

  /* ---------- Words → concepts ---------- */
  // Devanagari is folded (nukta and chandrabindu dropped) before lookup, so
  // फ़ोटो and फोटो are the same word.
  const CONCEPTS = {
    photo: "photo photos foto fotu image images img pic pics picture pictures selfie jpg jpeg png webp फोटो तस्वीर तसवीर छवि इमेज पिक्चर",
    sign: "signature signatures sign sig dastakhat dastkhat hastakshar सिग्नेचर हस्ताक्षर साइन दस्तखत",
    pdf: "pdf pdfs पीडीएफ",
    doc: "document documents doc docs aadhaar aadhar adhar marksheet certificate certificates caste income domicile दस्तावेज़ दस्तावेज आधार मार्कशीट सर्टिफिकेट प्रमाणपत्र प्रमाण",
    reduce: "compress compression reduce reducing shrink smaller decrease kam kum kamm chota chhota choti chhoti ghatao ghatana lower कम छोटा छोटी घटाएं घटाना घटाओ कंप्रेस",
    kb: "kb kbs mb केबी एमबी",
    size: "size sizes saiz साइज आकार",
    resize: "resize resizing dimension dimensions pixel pixels px cm mm inch inches width height रिसाइज पिक्सेल चौड़ाई ऊंचाई",
    merge: "merge combine together join jod jodo jodna jodni milao mila ek जोड़ जोड़ना जोड़ें जोड़ो मिलाएं मिलाना",
    split: "split extract separate alag nikalo nikalna अलग निकाल निकालें निकालना",
    jpg: "jpg jpeg",
    convert: "convert conversion format change badlo badalna फॉर्मेट बदलें बदलना बदलो",
    heic: "heic heif iphone",
    dpi: "dpi ppi डीपीआई",
    pvc: "pvc",
    svg: "svg vector",
    composite: "composite scene",
    card: "card cards voter epic कार्ड वोटर",
    draw: "draw drawing maker generator create banao banana बनाएं बनाओ बनाना",
    below: "below under neeche niche नीचे",
    password: "password passwords unlock locked lock protected decrypt pasword passward पासवर्ड ताला लॉक",
    bg: "background backgroud bg backdrop baground बैकग्राउंड पृष्ठभूमि",
    white: "white safed सफेद",
    remove: "remove removal hatao hatana hata delete erase mitao हटाएं हटाना हटाओ हटा मिटाएं",
    blur: "blur blurry dhundla धुंधला ब्लर",
    face: "face faces chehra chehre चेहरा चेहरे",
    passport: "passport visa पासपोर्ट वीजा",
    india: "india indian bharat भारत seva सेवा",
    print: "print printing printout sheet copies 4x6 a4 प्रिंट शीट",
    text: "text ocr likha likhi copy typing type टेक्स्ट अक्षर लिखा पढ़ें पढ़ना",
    scan: "scan scanner scanning camscanner स्कैन स्कैनर",
    reject: "reject rejected rejection rejecting error invalid failed fail problem issue galat accept nahi रिजेक्ट अस्वीकार एरर गलत समस्या",
    check: "check checker verify test jaanch jaanch jaach janch जांच जाँच चेक",
    name: "name naam नाम",
    date: "date dated tarikh tareekh तारीख तिथि",
    rotate: "rotate rotation ghuma ghumao ulta sideways turn घुमाएं घुमाना उल्टा",
    crop: "crop cut kaat kaato trim काटें काटना क्रॉप",
    clean: "clean cleaner saaf saf shadow shadows परछाई साफ",
    thumb: "thumb angutha anguthe अंगूठा अंगूठे",
    declaration: "declaration declarations ghoshna घोषणा",
    increase: "increase increasing",
    hide: "hide redact mask censor chhupa chupa chhupao blackout छुपाएं छिपाएं छुपाना छिपाना",
    watermark: "watermark वॉटरमार्क",
    number: "number numbers numbering नंबर",
    page: "page pages पेज पन्ना पन्ने",
    organize: "organize organise reorder rearrange order kram क्रम",
    upscale: "upscale enlarge enhance bigger badha badhao बड़ा बड़ी बढ़ाएं",
    quality: "quality clear sharp क्वालिटी",
    social: "instagram facebook whatsapp youtube linkedin twitter dp social",
    meme: "meme memes मीम",
    favicon: "favicon ico",
    icon: "icon icons",
    og: "og opengraph",
    screenshot: "screenshot mockup frame",
    html: "html css",
    object: "object objects cheez cheez thing things चीज",
    exam: "exam exams pariksha form forms portal application apply sarkari naukri job vacancy bharti recruitment परीक्षा फॉर्म फार्म पोर्टल आवेदन सरकारी नौकरी भर्ती",
    to: "to into se में",
  };

  /* ---------- Tools ---------- */
  // need: any one list of concepts, all present, makes the tool a match.
  // plus: concepts that make it a better match. not: concepts that rule it out.
  const TOOLS = [
    { id: "compress", page: "image-tools.html#t-compress", en: "Compress Image", hi: "फोटो कंप्रेस करें", need: [["reduce"], ["kb", "photo"], ["kb", "sign"]], plus: ["photo", "kb", "size"], not: ["pdf", "increase", "upscale"],
      say: ["Gets a photo under the KB limit you set, as sharp as that size allows.", "फोटो को आपकी KB सीमा के अंदर लाता है, उस साइज में जितनी साफ़ हो सके।"] },
    { id: "pdfcompress", page: "pdf-tools.html#t-pdfcompress", en: "Compress PDF", hi: "PDF कंप्रेस करें", need: [["pdf", "reduce"], ["pdf", "kb"], ["pdf", "size"]], plus: ["kb", "doc"],
      say: ["Shrinks a PDF to the size a portal accepts. Choose Custom size and type the KB.", "PDF को पोर्टल की सीमा तक छोटा करता है। अपना साइज चुनें और KB लिखें।"] },
    { id: "pack", page: "application-pack.html", en: "Application Pack (exam photo & signature)", hi: "एप्लिकेशन पैक (परीक्षा फोटो और सिग्नेचर)", need: [["exam"], ["photo", "sign"], ["sign", "size"], ["sign", "reduce"], ["sign", "kb"]], plus: ["photo", "sign", "size", "kb"],
      say: ["Pick your portal and drop the photo and signature: both come out at its exact pixels and KB.", "अपना पोर्टल चुनें और फोटो व सिग्नेचर डालें: दोनों उसके सही पिक्सेल और KB में बनते हैं।"] },
    { id: "examhub", page: "exam-photo-size.html", en: "All exams: photo & signature sizes", hi: "सभी परीक्षाएँ: फोटो और सिग्नेचर साइज", need: [["exam", "size"], ["exam", "photo"]], plus: ["sign"],
      say: ["Every exam's photo and signature size, with a resizer on each page.", "हर परीक्षा का फोटो और सिग्नेचर साइज, हर पेज पर रिसाइज़र के साथ।"] },
    { id: "resize", page: "image-tools.html#t-resize", en: "Resize Image", hi: "फोटो का साइज बदलें", need: [["resize"], ["size", "photo"]], plus: ["photo"], not: ["pdf", "passport"],
      say: ["Set exact pixels, cm, mm or inches, with an optional KB limit.", "सही पिक्सेल, cm, mm या इंच सेट करें, साथ में KB सीमा भी।"] },
    { id: "crop", page: "crop-image.html", en: "Crop Image", hi: "फोटो क्रॉप करें", need: [["crop"]], plus: ["photo"], not: ["pdf"],
      say: ["Drag a box over the part to keep, at the size you choose.", "जो हिस्सा रखना है उस पर बॉक्स खींचें, अपने चुने साइज में।"] },
    { id: "heic2jpg", page: "heic-to-jpg.html", en: "HEIC to JPG (iPhone photos)", hi: "HEIC से JPG (iPhone फोटो)", need: [["heic"]], plus: ["jpg", "convert", "photo"],
      say: ["Turns iPhone HEIC photos into JPG, many at once, on your phone.", "iPhone की HEIC फोटो को JPG बनाता है, एक साथ कई, आपके फ़ोन पर ही।"] },
    { id: "dpi", page: "change-photo-dpi.html", en: "Change Photo DPI", hi: "फोटो का DPI बदलें", need: [["dpi"]], plus: ["photo", "jpg"], not: ["pdf"],
      say: ["Sets 200 or 300 DPI without touching a single pixel of the photo.", "फोटो का एक भी पिक्सेल बदले बिना 200 या 300 DPI सेट करता है।"] },
    { id: "signmaker", page: "signature-maker.html", en: "Signature Maker (draw or type)", hi: "सिग्नेचर मेकर (बनाएँ या टाइप करें)", need: [["sign", "draw"], ["sign", "text"]], plus: ["sign", "exam", "kb", "size"], not: ["pdf", "clean"],
      say: ["Draw or type your signature and save a JPG at the exam's size and KB.", "सिग्नेचर बनाएँ या टाइप करें और परीक्षा के साइज और KB में JPG सेव करें।"] },
    { id: "photosign", page: "photo-signature-joiner.html", en: "Photo + Signature in One Image", hi: "फोटो और सिग्नेचर एक इमेज में", need: [["photo", "sign", "merge"], ["photo", "sign", "below"]], plus: ["exam", "kb", "size"],
      say: ["Puts your signature below your photo in one JPG, at the size the form asks for.", "फोटो के नीचे सिग्नेचर लगाकर एक JPG बनाता है, फ़ॉर्म के साइज में।"] },
    { id: "idprint", page: "id-card-print.html", en: "Aadhaar / PAN / Voter ID Print", hi: "आधार / PAN / वोटर ID प्रिंट", need: [["card", "print"], ["doc", "print"], ["pvc"], ["card", "pdf"]], plus: ["doc", "card", "pdf", "print"], not: ["password", "hide", "scan", "passport"],
      say: ["Front and back of your e-Aadhaar or e-PAN on one A4 page at real size, or cut to PVC card size.", "e-Aadhaar या e-PAN के आगे-पीछे को A4 पर असली साइज में, या PVC कार्ड साइज में।"] },
    { id: "convert", page: "image-tools.html#t-convert", en: "Convert Format (JPG, PNG, WebP…)", hi: "फ़ॉर्मेट बदलें (JPG, PNG, WebP…)", need: [["convert"], ["jpg", "to"]], plus: ["photo", "jpg"], not: ["pdf"],
      say: ["Turns PNG, WebP or iPhone photos into the JPG most portals want.", "PNG, WebP या iPhone की फोटो को JPG बनाता है, जो ज़्यादातर पोर्टल माँगते हैं।"] },
    { id: "png2jpg", page: "png-to-jpg.html", en: "PNG to JPG", hi: "PNG से JPG", need: [["pngtojpg", "photo"]], plus: ["convert"], not: ["pdf", "svg"],
      say: ["Turns PNG images and screenshots into real JPG files, many at once.", "PNG फोटो और स्क्रीनशॉट को असली JPG बनाता है, एक साथ कई।"] },
    { id: "webp2jpg", page: "webp-to-jpg.html", en: "WebP to JPG", hi: "WebP से JPG", need: [["webptojpg", "photo"]], plus: ["convert"], not: ["pdf", "svg"],
      say: ["Turns .webp pictures into normal JPG files, many at once.", ".webp तस्वीरों को सामान्य JPG बनाता है, एक साथ कई।"] },
    { id: "jpg2png", page: "jpg-to-png.html", en: "JPG to PNG", hi: "JPG से PNG", need: [["jpgtopng", "photo"]], plus: ["convert"], not: ["pdf", "svg"],
      say: ["Makes PNG copies of your JPG photos, many at once.", "आपकी JPG फोटो की PNG कॉपी बनाता है, एक साथ कई।"] },
    { id: "rotate", page: "rotate-image.html", en: "Rotate / Flip Image", hi: "फोटो घुमाएँ / पलटें", need: [["rotate"]], plus: ["photo"], not: ["pdf"],
      say: ["Turn a sideways photo upright or flip it.", "तिरछी फोटो सीधी करें या पलटें।"] },
    { id: "watermark", page: "watermark-photo.html", en: "Watermark Image", hi: "फोटो पर वॉटरमार्क", need: [["watermark"]], plus: ["photo"], not: ["pdf"],
      say: ["Stamp your text across a photo.", "फोटो पर अपना टेक्स्ट लगाएँ।"] },
    { id: "thumbmaker", page: "thumb-impression-maker.html", en: "Thumb Impression Maker", hi: "अँगूठे का निशान मेकर", need: [["thumb"]], plus: ["photo", "size", "kb", "clean", "scan"],
      say: ["Turns a photo of your inked thumb into a clean JPG at 240 × 240 px, 20–50 KB.", "स्याही लगे अँगूठे की फोटो को 240 × 240 px, 20–50 KB की साफ़ JPG बनाता है।"] },
    { id: "declaration", page: "handwritten-declaration.html", en: "Handwritten Declaration Maker", hi: "हस्तलिखित घोषणा मेकर", need: [["declaration"]], plus: ["photo", "size", "kb", "scan"],
      say: ["Gives the declaration text and turns a photo of it into an 800 × 400 px JPG, 50–100 KB.", "घोषणा का टेक्स्ट देता है और उसकी फोटो को 800 × 400 px, 50–100 KB की JPG बनाता है।"] },
    { id: "increase", page: "increase-image-size-in-kb.html", en: "Increase Image Size in KB", hi: "इमेज का साइज KB में बढ़ाएँ", need: [["increase", "kb"], ["increase", "size"], ["upscale", "kb"], ["reject", "kb", "upscale"]], plus: ["photo", "sign", "kb"],
      say: ["Makes a photo or signature bigger in KB for forms with a minimum size; the picture stays the same.", "न्यूनतम साइज वाले फ़ॉर्म के लिए फोटो या सिग्नेचर का KB बढ़ाता है; तस्वीर वैसी ही रहती है।"] },
    { id: "smartcompress", page: "image-tools.html#t-smartcompress", en: "Smart Compress (keep quality)", hi: "स्मार्ट कंप्रेस (क्वालिटी बनी रहे)", need: [["reduce", "quality"]], plus: ["photo"], not: ["pdf"],
      say: ["Makes photos lighter while you choose how much quality to keep; no KB target needed.", "फोटो हल्की करता है और आप तय करते हैं कितनी क्वालिटी रखनी है; KB लक्ष्य की ज़रूरत नहीं।"] },
    { id: "svgpng", page: "svg-to-png.html", en: "SVG ↔ PNG", hi: "SVG ↔ PNG", need: [["svg"]], plus: ["convert"],
      say: ["Turns an SVG into a PNG at 1×, 2× or 3× size.", "SVG को 1×, 2× या 3× साइज की PNG बनाता है।"] },
    { id: "composite", page: "change-photo-background.html", en: "Photo Composite (change background)", hi: "फोटो कंपोज़िट (बैकग्राउंड बदलें)", need: [["bg", "convert"], ["composite"]], plus: ["photo"],
      say: ["Cuts you out of a photo and places you on any background you choose.", "फोटो से आपको अलग करके आपके चुने किसी भी बैकग्राउंड पर रखता है।"] },
    { id: "upscale", page: "upscale-image.html", en: "Upscale Image", hi: "फोटो बड़ी करें", need: [["upscale"], ["quality", "photo"]], plus: ["photo"],
      say: ["Enlarges a small photo with clean sharpening.", "छोटी फोटो को साफ़ करके बड़ा करता है।"] },
    { id: "aibg", page: "remove-background.html", en: "AI Background Remover", hi: "AI बैकग्राउंड रिमूवर", need: [["bg"]], plus: ["remove", "white", "photo"],
      say: ["Removes the background from any photo; then add plain white for forms.", "किसी भी फोटो का बैकग्राउंड हटाता है; फ़ॉर्म के लिए फिर सादा सफ़ेद लगाएँ।"] },
    { id: "faceblur", page: "blur-face.html", en: "Face Blur", hi: "चेहरा धुंधला करें", need: [["blur"], ["face", "hide"]], plus: ["face"],
      say: ["Finds every face in a photo and blurs it.", "फोटो में हर चेहरा ढूँढकर धुंधला करता है।"] },
    { id: "passportmaker", page: "passport-photo-maker.html", en: "Passport & ID Photo Maker", hi: "पासपोर्ट और ID फोटो मेकर", need: [["passport"]], plus: ["photo", "bg", "white"], not: ["print"],
      say: ["Makes a passport-size photo with a plain background for India, US, UK and more.", "भारत, अमेरिका, UK और दूसरे देशों के लिए सादे बैकग्राउंड वाली पासपोर्ट फोटो बनाता है।"] },
    { id: "passportindia", page: "passport-photo-india.html", en: "Indian Passport (Passport Seva) photo", hi: "भारतीय पासपोर्ट (पासपोर्ट सेवा) फोटो", need: [["passport", "india"]], plus: ["photo", "sign", "size"],
      say: ["The upload size for the Passport Seva form.", "पासपोर्ट सेवा फ़ॉर्म के लिए अपलोड साइज।"] },
    { id: "printsheet", page: "passport-photo-print-sheet.html", en: "Passport Photo Print Sheet", hi: "पासपोर्ट फोटो प्रिंट शीट", need: [["print"]], plus: ["passport", "photo"],
      say: ["8 passport photos on a 4×6 print or 30 on A4, at true size.", "4×6 प्रिंट पर 8 या A4 पर 30 पासपोर्ट फोटो, असली साइज में।"] },
    { id: "objremove", page: "remove-object-from-photo.html", en: "Object Remover", hi: "चीज़ हटाएँ", need: [["object", "remove"]], plus: ["photo"],
      say: ["Paint over something in a photo and it is filled in from around it.", "फोटो में किसी चीज़ पर पेंट करें, वह आसपास से भर जाती है।"] },
    { id: "photocheck", page: "photo-rejection-checker.html", en: "Photo Rejection Checker", hi: "फोटो रिजेक्शन चेकर", need: [["check", "photo"], ["reject", "photo"], ["face", "check"]], plus: ["reject", "face", "exam"],
      say: ["Checks face size, blur, light and background, and tells you what to fix before you upload.", "चेहरे का साइज, धुंधलापन, रोशनी और बैकग्राउंड जाँचता है, और अपलोड से पहले बताता है क्या ठीक करना है।"] },
    { id: "fixrejection", page: "fix-rejection.html", en: "Fix from error message", hi: "एरर मैसेज से ठीक करें", need: [["reject"]], plus: ["exam", "photo", "sign", "size"],
      say: ["Paste the portal's error and it tells you why, then fixes the file to the size it asks for.", "पोर्टल का एरर पेस्ट करें, यह वजह बताता है और फ़ाइल उसी साइज में ठीक करता है।"] },
    { id: "sigclean", page: "signature-cleaner.html", en: "Signature & Thumb Cleaner", hi: "सिग्नेचर और अंगूठा क्लीनर", need: [["clean", "sign"], ["sign", "bg"], ["sign", "white"]], plus: ["sign", "photo", "white"],
      say: ["Turns a phone photo of your signature on paper into dark ink on pure white, cropped for portals.", "काग़ज़ पर सिग्नेचर की फ़ोन फोटो को सफ़ेद पर गहरी स्याही बनाता है, पोर्टल के साइज में।"] },
    { id: "docscan", page: "document-scanner.html", en: "Document Scanner", hi: "डॉक्यूमेंट स्कैनर", need: [["scan"], ["doc", "photo"], ["doc", "pdf", "photo"]], plus: ["doc", "pdf", "kb"],
      say: ["Straightens a phone photo of a document, removes shadows and saves a JPG or PDF under your KB limit.", "दस्तावेज़ की फ़ोन फोटो सीधी करता है, परछाईं हटाता है और KB सीमा में JPG या PDF बनाता है।"] },
    { id: "namedate", page: "photo-with-name-and-date.html", en: "Photo with Name and Date", hi: "नाम और तारीख़ वाली फोटो", need: [["name", "date"], ["name", "photo"], ["date", "photo"]], plus: ["exam"],
      say: ["Prints your name and the photo date under the photo, at the UPSC or TNPSC size.", "फोटो के नीचे नाम और तारीख़ छापता है, UPSC या TNPSC साइज में।"] },
    { id: "ocr", page: "image-to-text.html", en: "Image to Text (OCR)", hi: "फोटो से टेक्स्ट (OCR)", need: [["text"]], plus: ["photo", "pdf", "doc"],
      say: ["Copies the text from a photo, scan or PDF, in English or Hindi.", "फोटो, स्कैन या PDF से टेक्स्ट कॉपी करता है, अंग्रेज़ी या हिन्दी में।"] },
    { id: "merge", page: "merge-pdf.html", en: "Merge PDF", hi: "PDF जोड़ें", need: [["merge", "pdf"], ["merge"]], plus: ["pdf"],
      say: ["Joins several PDFs into one, in the order you set.", "कई PDF को आपके तय क्रम में एक में जोड़ता है।"] },
    { id: "img2pdf", page: "jpg-to-pdf.html", en: "Images to PDF", hi: "फोटो से PDF", need: [["photo", "pdf"]], plus: ["merge", "kb", "doc"],
      say: ["Puts photos or scans into one PDF, under a KB limit if you need.", "फोटो या स्कैन को एक PDF में रखता है, चाहें तो KB सीमा में।"] },
    { id: "pdf2jpg", page: "pdf-to-jpg.html", en: "PDF to JPG", hi: "PDF से JPG", need: [["pdf", "jpg"], ["pdf", "photo"]], plus: ["convert"],
      say: ["Saves every page of a PDF as a JPG.", "PDF का हर पेज JPG में सेव करता है।"] },
    { id: "split", page: "split-pdf.html", en: "Split PDF", hi: "PDF अलग करें", need: [["split"]], plus: ["pdf", "page"],
      say: ["Takes the pages you want out into a new PDF.", "चुने हुए पेज नए PDF में निकालता है।"] },
    { id: "organize", page: "organize-pdf-pages.html", en: "Organize PDF Pages", hi: "PDF पेज व्यवस्थित करें", need: [["organize"], ["page", "remove", "pdf"]], plus: ["pdf", "page"],
      say: ["Drag pages into a new order or delete pages.", "पेज खींचकर क्रम बदलें या हटाएँ।"] },
    { id: "rotatepdf", page: "rotate-pdf.html", en: "Rotate PDF", hi: "PDF घुमाएँ", need: [["rotate", "pdf"]], plus: ["page"],
      say: ["Turns every page of a PDF.", "PDF का हर पेज घुमाता है।"] },
    { id: "pagenum", page: "add-page-numbers-to-pdf.html", en: "Add Page Numbers", hi: "पेज नंबर लगाएँ", need: [["number", "page"], ["number", "pdf"]], plus: ["pdf"],
      say: ["Numbers every page of a PDF.", "PDF के हर पेज पर नंबर लगाता है।"] },
    { id: "watermarkpdf", page: "watermark-pdf.html", en: "Watermark PDF", hi: "PDF पर वॉटरमार्क", need: [["watermark", "pdf"]],
      say: ["Stamps text across every page.", "हर पेज पर टेक्स्ट लगाता है।"] },
    { id: "croppdf", page: "crop-pdf.html", en: "Crop PDF Margins", hi: "PDF के किनारे काटें", need: [["crop", "pdf"]],
      say: ["Trims white margins from every page.", "हर पेज के सफ़ेद किनारे काटता है।"] },
    { id: "signpdf", page: "sign-pdf.html", en: "Sign PDF", hi: "PDF पर सिग्नेचर", need: [["sign", "pdf"]], not: ["reduce", "kb"],
      say: ["Places your signature image on a PDF page.", "PDF पेज पर आपके सिग्नेचर की फोटो लगाता है।"] },
    { id: "redact", page: "redact-pdf.html", en: "Hide details (Redact)", hi: "जानकारी छिपाएँ", need: [["hide"]], plus: ["doc", "pdf", "photo", "number"],
      say: ["Blacks out Aadhaar digits, phone numbers or addresses so they can't be recovered.", "आधार के अंक, फ़ोन नंबर या पता इस तरह काला करता है कि वापस न मिले।"] },
    { id: "unlock", page: "remove-pdf-password.html", en: "Remove PDF Password", hi: "PDF से पासवर्ड हटाएँ", need: [["password"]], plus: ["pdf", "doc", "remove"],
      say: ["Saves a copy of your e-Aadhaar, bank statement or e-PAN that opens without the password. You need to know it.", "e-आधार, बैंक स्टेटमेंट या e-PAN की ऐसी कॉपी बनाता है जो बिना पासवर्ड खुले। पासवर्ड आपको पता होना चाहिए।"] },
    { id: "social", page: "social-media-image-resizer.html", en: "Social Media Resizer", hi: "सोशल मीडिया रिसाइज़र", need: [["social"]],
      say: ["One photo in every Instagram, WhatsApp, YouTube and Facebook size.", "एक फोटो, Instagram, WhatsApp, YouTube और Facebook के हर साइज में।"] },
    { id: "meme", page: "meme-generator.html", en: "Meme Generator", hi: "मीम जनरेटर", need: [["meme"]], say: ["Top and bottom text on any picture.", "किसी भी फोटो पर ऊपर-नीचे टेक्स्ट।"] },
    { id: "favicon", page: "favicon-generator.html", en: "Favicon Generator", hi: "फ़ेविकॉन जनरेटर", need: [["favicon"]], say: ["Makes a favicon.ico from your logo.", "लोगो से favicon.ico बनाता है।"] },
    { id: "appicon", page: "app-icon-generator.html", en: "App Icon Generator", hi: "ऐप आइकन जनरेटर", need: [["icon"]], not: ["favicon"], say: ["Every app icon size from one square image.", "एक चौकोर फोटो से हर ऐप आइकन साइज।"] },
    { id: "og", page: "og-image-generator.html", en: "OG Image Generator", hi: "OG इमेज जनरेटर", need: [["og"]], say: ["Link preview cards for social sharing.", "सोशल शेयरिंग के लिए लिंक प्रीव्यू कार्ड।"] },
    { id: "device", page: "screenshot-mockup-generator.html", en: "Screenshot Studio", hi: "स्क्रीनशॉट स्टूडियो", need: [["screenshot"]], say: ["Puts a screenshot in a phone or laptop frame.", "स्क्रीनशॉट को फ़ोन या लैपटॉप फ्रेम में लगाता है।"] },
    { id: "html", page: "html-to-image.html", en: "HTML to Image", hi: "HTML से फोटो", need: [["html"]], say: ["Renders HTML and CSS to a PNG.", "HTML और CSS को PNG बनाता है।"] },
  ];

  /* ---------- Exams ---------- */
  const EXAMS = [
    ["csir", "csir-net-photo-signature.html", "CSIR NET"],
    ["cmat|सीमैट", "cmat-photo-signature.html", "CMAT"],
    ["nift|niftee|निफ्ट", "nift-photo-signature.html", "NIFT"],
    ["mppsc|एमपीपीएससी", "mppsc-photo-signature.html", "MPPSC"],
    ["rssb|rsmssb|आरएसएसबी", "rssb-signature.html", "RSSB"],
    ["cuet pg", "cuet-pg-photo-signature.html", "CUET PG"],
    ["neet pg|nbems|नीट पीजी", "neet-pg-photo-signature.html", "NEET PG"],
    ["uppsc|यूपीपीएससी", "uppsc-photo-signature.html", "UPPSC"],
    ["mpsc|एमपीएससी", "mpsc-photo-signature.html", "MPSC"],
    ["ssc cgl|cgl", "ssc-cgl-signature.html", "SSC CGL"],
    ["ssc gd|gd constable", "ssc-gd-signature.html", "SSC GD Constable"],
    ["mts|havaldar|हवलदार", "ssc-mts-signature.html", "SSC MTS"],
    ["chsl", "ssc-chsl-signature.html", "SSC CHSL"],
    ["ssc|एसएससी", "ssc-cgl-signature.html", "SSC CGL"],
    ["nda|cds|capf", "upsc-nda-cds-photo-signature.html", "UPSC NDA / CDS / CAPF"],
    ["upsc|ias|cse|civil services|यूपीएससी", "upsc-cse-photo-signature.html", "UPSC Civil Services"],
    ["ibps rrb|rrb po|rrb clerk|gramin", "ibps-rrb-photo-signature.html", "IBPS RRB"],
    ["ibps clerk", "ibps-clerk-photo-signature.html", "IBPS Clerk"],
    ["ibps po|ibps", "ibps-po-photo-signature.html", "IBPS PO"],
    ["sbi clerk|junior associate", "sbi-clerk-photo-signature.html", "SBI Clerk"],
    ["sbi po|sbi", "sbi-po-photo-signature.html", "SBI PO"],
    ["rbi", "rbi-grade-b-photo-signature.html", "RBI Grade B"],
    ["pfrda", "pfrda-grade-a-photo-signature.html", "PFRDA Grade A"],
    ["canara", "canara-bank-apprentice-photo-signature.html", "Canara Bank Apprentice"],
    ["uiic ao", "uiic-ao-photo-signature.html", "UIIC AO"],
    ["uiic|united india", "uiic-assistant-photo-signature.html", "UIIC Assistant"],
    ["railway apprentice|act apprentice|eastern railway|rrc er", "eastern-railway-apprentice-photo-signature.html", "Eastern Railway Apprentice"],
    ["nabard|नाबार्ड", "nabard-grade-a-photo-signature.html", "NABARD Grade A"],
    ["jkssb", "jkssb-signature.html", "JKSSB"],
    ["kerala psc|thulasi", "kerala-psc-photo-signature.html", "Kerala PSC"],
    ["viteee|vit", "viteee-signature.html", "VITEEE"],
    ["group d", "rrb-group-d-signature.html", "RRB Group D"],
    ["alp|loco pilot", "rrb-alp-signature.html", "RRB ALP"],
    ["ntpc|railway|rrb|रेलवे", "rrb-ntpc-signature.html", "RRB NTPC"],
    ["neet|नीट", "neet-ug-photo-signature.html", "NEET UG"],
    ["jee|जेईई", "jee-main-photo-signature.html", "JEE Main"],
    ["cuet", "cuet-ug-photo-signature.html", "CUET UG"],
    ["ctet|tet", "ctet-photo-signature.html", "CTET"],
    ["gate", "gate-photo-signature.html", "GATE"],
    ["passport seva", "passport-photo-india.html", "Passport Seva"],
    ["pan uti|utiitsl|uti", "pan-card-uti-photo-signature.html", "PAN Card (UTIITSL)"],
    ["pan|nsdl|protean|पैन", "pan-card-nsdl-photo-signature.html", "PAN Card (Protean / NSDL)"],
    ["india post|gds|post office|डाक", "india-post-gds-photo-signature.html", "India Post GDS"],
    ["up police si|up si|daroga|दरोगा", "up-police-si-signature.html", "UP Police SI"],
    ["up police|uppbpb|upprpb|यूपी पुलिस", "up-police-constable-signature.html", "UP Police Constable"],
    ["bihar police|csbc|बिहार पुलिस", "bihar-police-constable-photo-signature.html", "Bihar Police Constable"],
    ["upsssc|यूपीएसएसएससी", "upsssc-pet-photo-signature.html", "UPSSSC PET"],
    ["rpsc|rajasthan|आरपीएससी", "rpsc-signature.html", "RPSC"],
    ["ugc net|ugc|nta net|यूजीसी", "ugc-net-photo-signature.html", "UGC NET"],
    ["dsssb", "dsssb-photo-signature.html", "DSSSB"],
    ["tnpsc|tamil nadu", "tnpsc-photo-signature.html", "TNPSC"],
    ["appsc|andhra", "appsc-photo-signature.html", "APPSC"],
  ].map(([alias, page, name]) => ({ alias: alias.split("|"), page, name }));

  /* ---------- Understanding the message ---------- */
  const fold = (s) => s.toLowerCase().normalize("NFC")
    .replace(/़/g, "").replace(/ँ/g, "ं")   // nukta, chandrabindu
    .replace(/[×*]/g, "x").replace(/(\d)\s*(kb|mb|केबी)\b/g, "$1 $2");
  const tokenize = (s) => fold(s).split(/[^a-z0-9ऀ-ॿ]+/).filter(Boolean);

  const WORD = new Map(); // word → concept
  for (const [c, words] of Object.entries(CONCEPTS)) for (const w of tokenize(words)) if (!WORD.has(w)) WORD.set(w, c);
  const LATIN = [...WORD.keys()].filter((w) => /^[a-z]{4,}$/.test(w));

  function near(a, b) { // same first letter, edit distance ≤ 1 (≤ 2 for long words): "compres", "pasword"
    if (a[0] !== b[0]) return false; // keep typos close: "impression" must not become "compression"
    const max = Math.min(a.length, b.length) >= 8 ? 2 : 1;
    if (Math.abs(a.length - b.length) > max) return false;
    let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
    for (let i = 1; i <= a.length; i++) {
      const cur = [i];
      for (let j = 1; j <= b.length; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      prev = cur;
    }
    return prev[b.length] <= max;
  }

  function conceptOf(w) {
    if (WORD.has(w)) return WORD.get(w);
    if (/^[ऀ-ॿ]+$/.test(w)) { // Hindi endings: जोड़ना → जोड़, हटाने → हटा
      for (const end of ["ना", "ने", "नी", "ें", "ों", "ो", "ा", "े", "ी"]) if (w.endsWith(end) && WORD.has(w.slice(0, -end.length))) return WORD.get(w.slice(0, -end.length));
      return null;
    }
    if (/^[a-z]{4,}$/.test(w)) { const m = LATIN.find((x) => near(w, x)); if (m) return WORD.get(m); }
    return null;
  }

  function understand(text) {
    const words = tokenize(text);
    const flat = " " + words.join(" ") + " ";
    const seen = new Map(); // concept → first position
    words.forEach((w, i) => { const c = conceptOf(w); if (c && !seen.has(c)) seen.set(c, i); });
    // "png", "jpg" and "webp" are all just photo words, so "png to jpg" is spotted here.
    const formats = words.map((w) => (w === "jpeg" ? "jpg" : w)).filter((w) => ["jpg", "png", "webp"].includes(w));
    if (formats.length > 1 && formats[0] !== formats[1]) seen.set(`${formats[0]}to${formats[1]}`, 0);
    const kbMatch = fold(text).match(/(\d+(?:\.\d+)?)\s*(kb|mb|केबी)/);
    const kb = kbMatch ? Math.round(parseFloat(kbMatch[1]) * (kbMatch[2] === "mb" ? 1024 : 1)) : null;
    if (kb) seen.set("kb", seen.get("kb") ?? words.length);
    const exam = EXAMS.find((e) => e.alias.some((a) => flat.includes(" " + fold(a) + " ")));
    const d = fold(text).match(/(\d+(?:\.\d+)?)\s*(?:x|×|\*|by)\s*(\d+(?:\.\d+)?)/);
    const dims = d ? `${+d[1]}x${+d[2]}` : null;
    if (dims && !seen.has("resize")) seen.set("resize", words.length); // "photo 200x230" is a resize
    return { seen, kb, exam, words, dims };
  }

  function rank(q) {
    const has = (c) => q.seen.has(c);
    const pos = (c) => q.seen.get(c);
    const out = [];
    for (const t of TOOLS) {
      if ((t.not || []).some(has)) continue;
      const best = Math.max(0, ...t.need.map((set) => (set.every(has) ? set.length * 10 : 0)));
      if (!best) continue;
      let score = best + (t.plus || []).filter(has).length * 2;
      // Direction: "photo to pdf" is Images to PDF, "pdf to jpg" is PDF to JPG.
      const img = has("jpg") ? pos("jpg") : pos("photo");
      if (t.id === "img2pdf" && img != null && has("pdf") && img < pos("pdf")) score += 12;
      if (t.id === "pdf2jpg" && img != null && has("pdf") && pos("pdf") < img) score += 12;
      if (t.id === "merge" && has("photo") && !has("pdf")) score -= 15;
      if (t.id === "pack" && q.exam) score += 5;
      if (t.id === "signmaker" && has("draw")) score += 6;   // "signature maker for ssc" beats the exam pack
      if (t.id === "resize" && has("reduce") && !has("resize")) score -= 8; // "size kam karna" means fewer KB
      out.push({ t, score });
    }
    out.sort((a, b) => b.score - a.score);
    return out.filter((x) => x.score > 0).map((x) => x.t);
  }

  const POPULAR = ["pack", "compress", "pdfcompress", "fixrejection"];
  const byId = (id) => TOOLS.find((t) => t.id === id);

  function answer(text) {
    const q = understand(text);
    let tools = rank(q);
    const cards = [];
    let say;
    if (q.exam) {
      cards.push({ page: q.exam.page, title: T(`${q.exam.name}: photo & signature size`, `${q.exam.name}: फोटो और सिग्नेचर साइज`), note: T("Exact size, made on your device", "सही साइज, आपके डिवाइस पर") });
      say = T(`For ${q.exam.name}, open its page: the photo and signature come out at the size the form accepts.`,
              `${q.exam.name} के लिए उसका पेज खोलें: फोटो और सिग्नेचर उसी साइज में बनेंगे जो फ़ॉर्म लेता है।`);
      tools = tools.filter((t) => !["pack", "examhub", "compress", "resize"].includes(t.id));
    }
    if (tools.length) {
      const top = tools[0];
      if (!say) {
        say = HI ? top.say[1] : top.say[0];
        if (q.kb && (top.id === "compress" || top.id === "pdfcompress")) say += " " + T(`I've set the limit to ${q.kb} KB.`, `मैंने सीमा ${q.kb} KB रख दी है।`);
      }
      for (const t of tools.slice(0, q.exam ? 2 : 3)) cards.push(toolCard(t, q));
    }
    if (!cards.length) {
      say = T("I couldn't tell which tool that is. Try a few words like “photo under 50 KB”, “merge PDF” or “remove password”. These are the most used:",
              "समझ नहीं पाया कि कौन-सा टूल चाहिए। “फोटो 50 KB से कम”, “PDF जोड़ें” या “पासवर्ड हटाएँ” जैसे कुछ शब्द लिखें। ये सबसे ज़्यादा इस्तेमाल होते हैं:");
      for (const id of POPULAR) cards.push(toolCard(byId(id), q));
    }
    return { say, cards };
  }

  // Sizes that have their own landing page; any other size opens the general tool with it filled in.
  const KB_PAGES = [10, 20, 30, 50, 100, 200, 500];
  const PDF_PAGES = { 100: "100kb", 200: "200kb", 500: "500kb", 1000: "1mb", 1024: "1mb" };
  const DIM_PAGES = { "3.5x4.5": "resize-photo-3-5x4-5-cm.html", "35x45": "resize-photo-3-5x4-5-cm.html", "413x531": "resize-photo-413x531.html",
                      "200x230": "resize-photo-200x230.html", "6x2": "resize-signature-6x2-cm.html", "472x157": "resize-signature-6x2-cm.html" };

  function toolCard(t, q) {
    let page = t.page;
    if (t.id === "compress" && q.kb) page = KB_PAGES.includes(q.kb) ? `compress-image-to-${q.kb}kb.html` : page.replace("#", `?kb=${q.kb}#`);
    if (t.id === "pdfcompress" && q.kb) page = PDF_PAGES[q.kb] ? `compress-pdf-to-${PDF_PAGES[q.kb]}.html` : `compress-pdf-to-200kb.html?kb=${q.kb}`;
    if (t.id === "resize" && q.dims && DIM_PAGES[q.dims]) page = DIM_PAGES[q.dims];
    return { id: t.id, page, title: HI ? t.hi : t.en, note: (HI ? t.say[1] : t.say[0]).split(/(?<=[.।])\s/)[0] };
  }

  /* ---------- Panel ---------- */
  const ICON = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3l1.9 4.6L18.5 9.5l-4.6 1.9L12 16l-1.9-4.6L5.5 9.5l4.6-1.9z"/><path d="M19 15l.8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8z"/></svg>';
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const SUGGEST = HI
    ? ["फोटो 50 KB से कम करनी है", "PDF जोड़ना है", "आधार PDF का पासवर्ड हटाना है", "फोटो रिजेक्ट हो गई"]
    : ["Photo under 50 KB", "Merge PDFs", "Remove password from Aadhaar PDF", "My photo got rejected"];

  function build() {
    const root = document.createElement("div");
    root.className = "sureai";
    root.setAttribute("translate", "no"); // SureAI writes its own Hindi
    root.innerHTML = `
      <div class="sureai-panel" id="sureaiPanel" role="dialog" aria-label="SureAI" hidden>
        <div class="sureai-head">
          <span class="sureai-badge">${ICON}</span>
          <div><strong>SureAI</strong><span>${T("Tell me what you need. I'll find the tool.", "बताइए क्या करना है, मैं टूल ढूँढ दूँगा।")}</span></div>
          <button type="button" class="sureai-x" aria-label="${T("Close SureAI", "SureAI बंद करें")}">×</button>
        </div>
        <div class="sureai-log" role="log" aria-live="polite"></div>
        <form class="sureai-form" autocomplete="off">
          <input type="text" class="sureai-in" maxlength="200" aria-label="${T("Ask SureAI", "SureAI से पूछें")}"
            placeholder="${T("e.g. signature under 20 KB for SSC", "जैसे: SSC के लिए सिग्नेचर 20 KB से कम")}">
          <button type="submit" class="sureai-send" aria-label="${T("Send", "भेजें")}"><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6"/></svg></button>
        </form>
        <p class="sureai-foot">${T("Runs on your device. What you type is not sent anywhere.", "आपके डिवाइस पर चलता है। आप जो लिखते हैं, वह कहीं नहीं जाता।")}</p>
      </div>
      <button type="button" class="sureai-fab" aria-controls="sureaiPanel" aria-expanded="false">${ICON}<span>SureAI</span></button>`;
    document.body.appendChild(root);

    const panel = root.querySelector(".sureai-panel");
    const fab = root.querySelector(".sureai-fab");
    const log = root.querySelector(".sureai-log");
    const input = root.querySelector(".sureai-in");
    let greeted = false;

    function bubble(who, html) {
      const div = document.createElement("div");
      div.className = "sureai-msg " + who;
      div.innerHTML = html;
      log.appendChild(div);
      log.scrollTop = log.scrollHeight;
      return div;
    }

    function greet() {
      greeted = true;
      const b = bubble("bot", `<p>${T("Hi! I'm SureAI. Tell me what you want to do with your photo, signature or PDF.", "नमस्ते! मैं SureAI हूँ। बताइए अपनी फोटो, सिग्नेचर या PDF के साथ क्या करना है।")}</p><div class="sureai-chips"></div>`);
      const chips = b.querySelector(".sureai-chips");
      for (const s of SUGGEST) {
        const c = document.createElement("button");
        c.type = "button"; c.className = "sureai-chip"; c.textContent = s;
        c.addEventListener("click", () => ask(s));
        chips.appendChild(c);
      }
    }

    function ask(text) {
      text = text.trim();
      if (!text) return;
      bubble("me", `<p>${esc(text)}</p>`);
      const a = answer(text);
      const cards = a.cards.map((c) => `<a class="sureai-tool" href="${esc(c.page)}" data-tool="${esc(c.id || c.page)}"><b>${esc(c.title)}</b>${a.say.startsWith(c.note) ? "" : `<span>${esc(c.note)}</span>`}</a>`).join(""); // no note that repeats the answer
      bubble("bot", `<p>${esc(a.say)}</p>${cards ? `<div class="sureai-tools">${cards}</div>` : ""}`);
      if (typeof gtag === "function") gtag("event", "sureai_ask", { matched: a.cards[0] ? (a.cards[0].id || a.cards[0].page) : "none" }); // the tool, never the text
    }

    function open(yes) {
      panel.hidden = !yes;
      fab.setAttribute("aria-expanded", String(yes));
      root.classList.toggle("open", yes);
      if (yes) { if (!greeted) greet(); input.focus(); } else fab.focus();
    }

    fab.addEventListener("click", () => open(panel.hidden));
    root.querySelector(".sureai-x").addEventListener("click", () => open(false));
    root.querySelector(".sureai-form").addEventListener("submit", (e) => { e.preventDefault(); ask(input.value); input.value = ""; });
    root.addEventListener("keydown", (e) => { if (e.key === "Escape" && !panel.hidden) open(false); });
    log.addEventListener("click", (e) => {
      const a = e.target.closest(".sureai-tool");
      if (!a) return;
      if (typeof gtag === "function") gtag("event", "sureai_open", { tool: a.dataset.tool });
      const u = new URL(a.href, location.href);
      if (u.pathname === location.pathname && u.search === location.search) open(false); // same page: just jump to the tool
    });
  }

  window.SureAI = { answer }; // for tests
  if (document.body) build(); else document.addEventListener("DOMContentLoaded", build);
})();
