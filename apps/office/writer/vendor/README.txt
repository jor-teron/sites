Third-party libraries used by Writer (loaded locally; no CDN; works offline and from file://).

html-docx.js        html-docx-js 0.3.1 (npm dist/html-docx.js)     MIT  (LICENSE-html-docx-js.txt)  — DOCX export
html2canvas.min.js  html2canvas 1.4.1 (npm dist/html2canvas.min.js) MIT  (LICENSE-html2canvas.txt)   — page images for the PDF

jsPDF 2.5.1 is loaded from ../shared/vendor/jspdf.umd.min.js (HO16).
(before HO17) this folder also held jspdf.umd.min.js and LICENSE-jspdf.txt for Invoice Maker
(apps/tools/invoice-maker), which loaded ../../office/writer/vendor/jspdf.umd.min.js. That copy
was identical to the shared file and was removed in HO17.
