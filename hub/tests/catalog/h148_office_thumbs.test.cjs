// H148: Office file thumbnails for .how / .hos / .hot in Files.
// H186: h161_office_thumbs.test.cjs (H161 Base / Presentation icons) is merged into this file; its tests follow the H148 ones.
// H161: Base and Presentation file icons in Files (.hob / .hbase / .odb, .hop / .hslides / .odp).
// (before H186) Offline Node checks only (no browser, no network). Run: node --test hub/tests/catalog/h161_office_thumbs.test.cjs
// (before H186) (before H185) Offline Node checks only (no browser, no network). Run: node --test hub/tests/h161_office_thumbs.test.cjs
// Offline Node checks only (no browser, no network). Run: node --test hub/tests/catalog/h148_office_thumbs.test.cjs
// (before H185) Offline Node checks only (no browser, no network). Run: node --test hub/tests/h148_office_thumbs.test.cjs
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

// const ROOT = path.join(__dirname, '..', '..');  (before H185)
const { ROOT } = require('../_paths.cjs');

const ICONS = {
  how: 'apps/office/writer/writer_icon.png',
  hos: 'apps/office/spreadsheet/spreadsheet_icon.png',
  hot: 'apps/office/tables/tables_icon.svg',
  // H161 (merged in H186)
  hob: 'apps/office/base/base_icon.png',
  hop: 'apps/office/slides/slides_icon.png'
};

function loadCore() {
  const els = [];
  function makeEl(tag) {
    const classList = {
      s: new Set(),
      add(c) { this.s.add(c); },
      remove(c) { this.s.delete(c); },
      contains(c) { return this.s.has(c); }
    };
    const e = {
      tagName: String(tag).toUpperCase(),
      className: '',
      textContent: '',
      src: '',
      alt: '',
      draggable: false,
      childNodes: [],
      classList,
      setAttribute() {},
      appendChild(n) { this.childNodes.push(n); return n; }
    };
    els.push(e);
    return e;
  }
  const ctx = {
    window: {},
    document: {
      baseURI: 'https://example.test/sites/apps/system/files/index.html',
      createElement: makeEl,
      getElementById() { return { hidden: true, textContent: '', classList: { toggle() {} }, querySelector() { return {}; } }; }
    },
    location: { href: 'https://example.test/sites/apps/system/files/index.html' },
    localStorage: { getItem() { return null; }, setItem() {}, removeItem() {} },
    URL
  };
  ctx.window = ctx;
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'apps/system/files/files_core.js'), 'utf8'), ctx);
  return { FX: ctx.window.FX, els };
}

function liveBadgeList(src) {
  const stripped = src.replace(/\/\*[\s\S]*?\*\//g, '');
  const m = stripped.match(/const BADGE = \[([\s\S]*?)\];/);
  assert.ok(m, 'live const BADGE list must exist in files_view.js');
  return vm.runInNewContext('[' + m[1] + ']');
}

// (before H186) H148 badgeClass:
// function badgeClass(name, BADGE) {
//   const m = /\.([a-z0-9]{1,5})$/i.exec(name);
//   if (!m) return null;
//   const ext = m[1].toLowerCase();
//   const hit = BADGE.find((b) => b[0].test(ext));
//   return 'b-' + (hit ? hit[1] : 'other');
// }
// H161 (merged in H186): mirrors files_view.js badge() extension capture after H161 (H109 5-char cap + .hslides).
function badgeClass(name, BADGE) {
  const m = /\.([a-z0-9]{1,5})$/i.exec(name)
    || (/\.hslides$/i.test(name) ? ['.hslides', 'hslides'] : null);
  if (!m) return null;
  const ext = m[1].toLowerCase();
  const hit = BADGE.find((b) => b[0].test(ext));
  return 'b-' + (hit ? hit[1] : 'other');
}

test('H148: icon files exist at the Office app paths', () => {
  Object.values(ICONS).forEach((rel) => {
    assert.ok(fs.existsSync(path.join(ROOT, rel)), rel + ' must exist');
  });
});

test('H148: icon() maps .how / .hos / .hot to the app icon, not the package emoji', () => {
  const { FX } = loadCore();
  const pack = '\uD83D\uDCE6';
  const how = FX.icon({ kind: 'file', name: 'Letter.how' });
  const hos = FX.icon({ kind: 'file', name: 'Budget.HOS' });
  const hot = FX.icon({ kind: 'file', name: 'Contacts.hot' });
  assert.equal(typeof how, 'object');
  assert.equal(how.rel, ICONS.how);
  assert.equal(how.alt, 'HOW');
  assert.match(how.src, /\/apps\/office\/writer\/writer_icon\.png$/);
  assert.equal(hos.rel, ICONS.hos);
  assert.equal(hos.alt, 'HOS');
  assert.match(hos.src, /\/apps\/office\/spreadsheet\/spreadsheet_icon\.png$/);
  assert.equal(hot.rel, ICONS.hot);
  assert.equal(hot.alt, 'HOT');
  assert.match(hot.src, /\/apps\/office\/tables\/tables_icon\.svg$/);
  // Base and Slides stay the generic package icon
  // (before H161) assert.equal(FX.icon({ kind: 'file', name: 'data.hob' }), pack);
  // (before H161) assert.equal(FX.icon({ kind: 'file', name: 'data.hbase' }), pack);
  // (before H161) assert.equal(FX.icon({ kind: 'file', name: 'deck.hop' }), pack);
  // (before H161) assert.equal(FX.icon({ kind: 'file', name: 'deck.hslides' }), pack);
  // Other types are unchanged
  assert.equal(FX.icon({ kind: 'directory', name: 'Docs' }), '\uD83D\uDCC1');
  assert.equal(FX.icon({ kind: 'file', name: 'notes.txt' }), '\uD83D\uDCC4');
  assert.equal(FX.icon({ kind: 'file', name: 'pack.zip' }), '\uD83D\uDDDC\uFE0F');
  assert.equal(FX.icon({ kind: 'file', name: 'doc.pdf' }), '\uD83D\uDCD5');
});

test('H148: iconEl() paints an <img class="fmt-ico"> for Office formats and an emoji otherwise', () => {
  const { FX } = loadCore();
  const how = FX.iconEl({ kind: 'file', name: 'a.how' });
  assert.equal(how.className, 'item-ico');
  assert.ok(how.classList.contains('has-fmt'));
  assert.equal(how.childNodes.length, 1);
  assert.equal(how.childNodes[0].tagName, 'IMG');
  assert.equal(how.childNodes[0].className, 'fmt-ico');
  assert.match(how.childNodes[0].src, /writer_icon\.png$/);
  assert.equal(how.childNodes[0].alt, 'HOW');
  assert.equal(how.childNodes[0].draggable, false);

  const hos = FX.iconEl({ kind: 'file', name: 'b.hos' });
  assert.match(hos.childNodes[0].src, /spreadsheet_icon\.png$/);
  const hot = FX.iconEl({ kind: 'file', name: 'c.hot' });
  assert.match(hot.childNodes[0].src, /tables_icon\.svg$/);

  const txt = FX.iconEl({ kind: 'file', name: 'notes.txt' });
  assert.equal(txt.className, 'item-ico');
  assert.ok(!txt.classList.contains('has-fmt'));
  assert.equal(txt.childNodes.length, 0);
  assert.equal(txt.textContent, '\uD83D\uDCC4');
});

test('H148: badges map HOW / HOS / HOT to distinct classes; Base and Slides stay other', () => {
  const src = fs.readFileSync(path.join(ROOT, 'apps/system/files/files_view.js'), 'utf8');
  const BADGE = liveBadgeList(src);
  assert.equal(badgeClass('Letter.how', BADGE), 'b-how');
  assert.equal(badgeClass('Budget.HOS', BADGE), 'b-hos');
  assert.equal(badgeClass('Contacts.hot', BADGE), 'b-hot');
  // (before H161) assert.equal(badgeClass('data.hob', BADGE), 'b-other');
  // (before H161) assert.equal(badgeClass('data.hbase', BADGE), 'b-other');
  // (before H161) assert.equal(badgeClass('deck.hop', BADGE), 'b-other');
  // .hslides is 7 chars, so the H109 ext cap does not even capture it
  // (before H161) assert.equal(badgeClass('deck.hslides', BADGE), null);
  assert.equal(badgeClass('sheet.csv', BADGE), 'b-sheet');
  assert.equal(badgeClass('file.docx', BADGE), 'b-office');
  assert.match(src, /\(before H148\)/);
});

test('H148: CSS has coloured badges and format-icon sizes; SHELL lists the three icons', () => {
  const css = fs.readFileSync(path.join(ROOT, 'apps/system/files/files.css'), 'utf8');
  assert.match(css, /\.b-how\s*\{[^}]*#2563eb/);
  assert.match(css, /\.b-hos\s*\{[^}]*#16a34a/);
  assert.match(css, /\.b-hot\s*\{[^}]*#0d9488/);
  assert.match(css, /\.list\.v-grid\s+\.item-ico\s+\.fmt-ico\s*\{[^}]*width:\s*48px/);
  assert.match(css, /\.list\.v-list\s+\.item-ico\s+\.fmt-ico\s*\{[^}]*width:\s*30px/);

  const sw = fs.readFileSync(path.join(ROOT, 'hub/update/hub_sw.js'), 'utf8');
  assert.match(sw, /'apps\/office\/writer\/writer_icon\.png'/);
  assert.match(sw, /'apps\/office\/spreadsheet\/spreadsheet_icon\.png'/);
  assert.match(sw, /'apps\/office\/tables\/tables_icon\.svg'/);
  // (before H161) assert.doesNotMatch(sw, /'apps\/office\/base\//);
  // (before H161) assert.doesNotMatch(sw, /hslides_icon|slides_icon/);
});

test('H148: view uses iconEl and does not change open-with filetypes', () => {
  const view = fs.readFileSync(path.join(ROOT, 'apps/system/files/files_view.js'), 'utf8');
  assert.match(view, /const ico = iconEl\(e\);/);
  assert.match(view, /\/\/ \(before H148\) const ico = el\('span', 'item-ico', icon\(e\)\);/);
  const types = fs.readFileSync(path.join(ROOT, 'shared/fs/filetypes.js'), 'utf8');
  assert.match(types, /how:\s*\['writer'\]/);
  assert.match(types, /hos:\s*\['spreadsheet'\]/);
  assert.match(types, /hot:\s*\['tables'\]/);
});

// ---- H161 tests (from h161_office_thumbs.test.cjs, merged in H186) ----
test('H161: Base and Presentation icon files exist at the Office app paths', () => {
  assert.ok(fs.existsSync(path.join(ROOT, ICONS.hob)), ICONS.hob + ' must exist');
  assert.ok(fs.existsSync(path.join(ROOT, ICONS.hop)), ICONS.hop + ' must exist');
});

test('H161: icon() maps Base and Presentation extensions to the app icons, not the package emoji', () => {
  const { FX } = loadCore();
  const pack = '\uD83D\uDCE6';
  const cases = [
    ['Records.hob', ICONS.hob, 'HOB', /\/apps\/office\/base\/base_icon\.png$/],
    ['old.HBASE', ICONS.hob, 'HBASE', /\/apps\/office\/base\/base_icon\.png$/],
    ['lib.odb', ICONS.hob, 'ODB', /\/apps\/office\/base\/base_icon\.png$/],
    ['Talk.hop', ICONS.hop, 'HOP', /\/apps\/office\/slides\/slides_icon\.png$/],
    ['deck.hslides', ICONS.hop, 'HSLIDES', /\/apps\/office\/slides\/slides_icon\.png$/],
    ['pitch.ODP', ICONS.hop, 'ODP', /\/apps\/office\/slides\/slides_icon\.png$/]
  ];
  cases.forEach(([name, rel, alt, srcRe]) => {
    const v = FX.icon({ kind: 'file', name });
    assert.equal(typeof v, 'object', name);
    assert.equal(v.rel, rel, name);
    assert.equal(v.alt, alt, name);
    assert.match(v.src, srcRe, name);
  });
  // H148 mappings stay, and other types are unchanged
  assert.equal(FX.icon({ kind: 'file', name: 'Letter.how' }).rel, 'apps/office/writer/writer_icon.png');
  assert.equal(FX.icon({ kind: 'directory', name: 'Docs' }), '\uD83D\uDCC1');
  assert.equal(FX.icon({ kind: 'file', name: 'notes.txt' }), '\uD83D\uDCC4');
  assert.equal(FX.icon({ kind: 'file', name: 'pack.zip' }), pack === '\uD83D\uDCE6' ? '\uD83D\uDDDC\uFE0F' : pack);
  assert.equal(FX.icon({ kind: 'file', name: 'doc.pdf' }), '\uD83D\uDCD5');
});

test('H161: iconEl() paints an <img class="fmt-ico"> for Base and Presentation files', () => {
  const { FX } = loadCore();
  const hob = FX.iconEl({ kind: 'file', name: 'data.hob' });
  assert.equal(hob.className, 'item-ico');
  assert.ok(hob.classList.contains('has-fmt'));
  assert.equal(hob.childNodes.length, 1);
  assert.equal(hob.childNodes[0].tagName, 'IMG');
  assert.equal(hob.childNodes[0].className, 'fmt-ico');
  assert.match(hob.childNodes[0].src, /base_icon\.png$/);
  assert.equal(hob.childNodes[0].alt, 'HOB');
  assert.equal(hob.childNodes[0].draggable, false);

  assert.match(FX.iconEl({ kind: 'file', name: 'a.hbase' }).childNodes[0].src, /base_icon\.png$/);
  assert.match(FX.iconEl({ kind: 'file', name: 'a.odb' }).childNodes[0].src, /base_icon\.png$/);
  assert.match(FX.iconEl({ kind: 'file', name: 'b.hop' }).childNodes[0].src, /slides_icon\.png$/);
  assert.match(FX.iconEl({ kind: 'file', name: 'b.hslides' }).childNodes[0].src, /slides_icon\.png$/);
  assert.match(FX.iconEl({ kind: 'file', name: 'b.odp' }).childNodes[0].src, /slides_icon\.png$/);

  const txt = FX.iconEl({ kind: 'file', name: 'notes.txt' });
  assert.ok(!txt.classList.contains('has-fmt'));
  assert.equal(txt.textContent, '\uD83D\uDCC4');
});

test('H161: badges map Base / Presentation extensions; .odp leaves the generic Office group', () => {
  const src = fs.readFileSync(path.join(ROOT, 'apps/system/files/files_view.js'), 'utf8');
  const BADGE = liveBadgeList(src);
  assert.equal(badgeClass('Records.hob', BADGE), 'b-hob');
  assert.equal(badgeClass('old.hbase', BADGE), 'b-hob');
  assert.equal(badgeClass('lib.odb', BADGE), 'b-hob');
  assert.equal(badgeClass('Talk.hop', BADGE), 'b-hop');
  assert.equal(badgeClass('deck.hslides', BADGE), 'b-hop');
  assert.equal(badgeClass('pitch.odp', BADGE), 'b-hop');
  assert.equal(badgeClass('file.docx', BADGE), 'b-office');
  assert.equal(badgeClass('deck.pptx', BADGE), 'b-office');
  assert.equal(badgeClass('Letter.how', BADGE), 'b-how');
  assert.match(src, /\(before H161\)/);
});

test('H161: CSS has Base / Presentation badge colours; SHELL lists the two icons', () => {
  const css = fs.readFileSync(path.join(ROOT, 'apps/system/files/files.css'), 'utf8');
  assert.match(css, /\.b-hob\s*\{[^}]*#7c4dff/);
  assert.match(css, /\.b-hop\s*\{[^}]*#ea6a14/);

  const sw = fs.readFileSync(path.join(ROOT, 'hub/update/hub_sw.js'), 'utf8');
  assert.match(sw, /'apps\/office\/base\/base_icon\.png'/);
  assert.match(sw, /'apps\/office\/slides\/slides_icon\.png'/);
});

test('H161: does not change open-with filetypes', () => {
  const types = fs.readFileSync(path.join(ROOT, 'shared/fs/filetypes.js'), 'utf8');
  assert.match(types, /how:\s*\['writer'\]/);
  assert.match(types, /hos:\s*\['spreadsheet'\]/);
  assert.match(types, /hot:\s*\['tables'\]/);
  assert.doesNotMatch(types, /hob:\s*\[/);
  assert.doesNotMatch(types, /hop:\s*\[/);
});
