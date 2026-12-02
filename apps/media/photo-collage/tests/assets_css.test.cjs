const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { appDir, PhotoCollage, readAllUiCss } = require('./test_helpers.cjs');

test('index.html redirects to photo-collage.html and detects theme', () => {
  const html = fs.readFileSync(path.join(appDir, 'index.html'), 'utf8');
  assert.match(html, /photo-collage\.html/);
  assert.match(html, /sites-hub\.theme/);
});

test('photo-collage.html links modular ui/*.css and core/*.js files and contains toolbar/drop zone', () => {
  const html = fs.readFileSync(path.join(appDir, 'photo-collage.html'), 'utf8');
  assert.match(html, /ui\/pc_base\.css/);
  assert.match(html, /ui\/pc_toolbar\.css/);
  assert.match(html, /ui\/pc_sheets\.css/);
  assert.match(html, /ui\/pc_slots\.css/);
  assert.match(html, /ui\/pc_crop_modal\.css/);
  assert.match(html, /ui\/pc_print\.css/);
  assert.match(html, /core\/pc_config\.js/);
  assert.match(html, /core\/pc_crop_math\.js/);
  assert.match(html, /core\/pc_render\.js/);
  assert.match(html, /core\/pc_pdf\.js/);
  assert.match(html, /id="titlebar"/);
  assert.match(html, /class="titlebar-actions"/);
  assert.match(html, /id="layout-select"/);
  assert.match(html, /id="orient-select"/);
  assert.match(html, /id="paper-select"/);
  assert.match(html, /id="btn-undo"/);
  assert.match(html, /id="btn-redo"/);
  assert.match(html, /id="btn-add-photos"/);
  assert.match(html, /id="btn-add-page"/);
  assert.match(html, /id="btn-print"/);
  assert.match(html, /id="btn-pdf"/);
  assert.match(html, /id="btn-clear"/);
  assert.match(html, /id="sheets-container"/);
  assert.match(html, /id="global-drop-zone"/);
});

test('ui/*.css specifies @media print rules and sheet page sizing', () => {
  const css = readAllUiCss();
  assert.match(css, /@media print/);
  assert.match(css, /@page/);
  assert.match(css, /page-break-after:\s*always/);
  assert.match(css, /break-after:\s*page/);
  assert.match(css, /210mm/);
  assert.match(css, /297mm/);
});

test('Bundled jspdf vendor file exists and is valid', () => {
  const jspdfPath = path.join(appDir, 'vendor', 'jspdf.umd.min.js');
  assert.ok(fs.existsSync(jspdfPath));
  const stat = fs.statSync(jspdfPath);
  assert.ok(stat.size > 100000, 'jsPDF vendor size should exceed 100KB');
});

test('photo-collage_icon.png exists and is a valid PNG', () => {
  const iconPath = path.join(appDir, 'photo-collage_icon.png');
  assert.ok(fs.existsSync(iconPath));
  const buffer = fs.readFileSync(iconPath);
  // PNG signature: 89 50 4E 47 0D 0A 1A 0A
  assert.equal(buffer[0], 0x89);
  assert.equal(buffer[1], 0x50);
  assert.equal(buffer[2], 0x4e);
  assert.equal(buffer[3], 0x47);
});

test('apps/media/media-apps.csv has Photo Collage registered under Photo section', () => {
  const csvPath = path.resolve(appDir, '..', 'media-apps.csv');
  const csv = fs.readFileSync(csvPath, 'utf8');
  assert.match(csv, /^Photo Collage,\s*photo-collage\/,\s*,\s*,\s*Photo,/m);
});


test('Small margin is selected as default in both initial state and HTML markup', () => {
  const html = fs.readFileSync(path.join(appDir, 'photo-collage.html'), 'utf8');
  assert.match(html, /<option value="small" selected>Small<\/option>/);
  assert.doesNotMatch(html, /<option value="normal" selected>/);
  assert.equal(PhotoCollage.getState().margin, 'small');
});

test('ui/pc_sheets.css arranges #sheets-container in wrapping flex rows with block workspace and unclipped headers', () => {
  const css = fs.readFileSync(path.join(appDir, 'ui', 'pc_sheets.css'), 'utf8');
  assert.match(css, /#workspace\s*\{[\s\S]*?display:\s*block;/);
  assert.match(css, /#sheets-container\s*\{[\s\S]*?display:\s*flex;[\s\S]*?flex-wrap:\s*wrap;[\s\S]*?justify-content:\s*flex-start;[\s\S]*?align-items:\s*flex-start;/);
  assert.match(css, /\.sheet-wrapper\s*\{[\s\S]*?flex:\s*0\s+0\s+auto;/);
  assert.doesNotMatch(css, /\.sheet-header-bar\s*\{[^}]*max-width:\s*650px/);
});


test('ui/pc_slots.css gives filled .photo-img-container grab cursor and removes .slot-drag-handle', () => {
  const slotsCss = fs.readFileSync(path.join(appDir, 'ui', 'pc_slots.css'), 'utf8');
  assert.match(slotsCss, /\.photo-slot\.filled\s+\.photo-img-container\s*\{[\s\S]*?cursor:\s*grab;/);
  assert.match(slotsCss, /\.photo-slot\.dragging\s*\{[\s\S]*?opacity:\s*0\.45;/);
  assert.doesNotMatch(slotsCss, /\.slot-drag-handle/);
});

