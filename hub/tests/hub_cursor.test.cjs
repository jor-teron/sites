'use strict';
// H180: custom Hub desktop cursors (hub/core/hub_cursor.js) — pure logic only (no browser).
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..', '..');
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
const C = require(path.join(ROOT, 'hub/core/hub_cursor.js'));
const KINDS = ['default', 'pointer', 'text', 'wait', 'progress', 'move', 'ew-resize', 'ns-resize', 'nwse-resize', 'nesw-resize'];

test('H180: five sets in order, plus system; unknown values read as hub', () => {
  assert.deepEqual(C.SETS, ['hub', 'blackgreen', 'outline', 'classic', 'neon']);
  assert.equal(C.normSet(''), 'hub');
  assert.equal(C.normSet('nope'), 'hub');
  assert.equal(C.normSet('system'), 'system');
  for (const s of C.SETS) assert.equal(C.normSet(s), s);
  assert.deepEqual(Object.keys(C.KINDS), KINDS);
});

test('H180: every set draws a valid SVG for every kind', () => {
  for (const s of C.SETS) {
    for (const k of KINDS) {
      const t = C.svg(s, k, 24, '#ff0000');
      assert.match(t, /^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg" viewBox="0 0 32 32" width="24" height="24"/, s + ' ' + k);
      assert.ok(t.endsWith('</svg>'));
      assert.ok(/<path|<circle/.test(t), s + ' ' + k + ' has a shape');
    }
  }
});

test('H180: colours per set (accent substitution, fixed colours)', () => {
  const a = '#12ab34';
  const hub = C.svg('hub', 'default', 24, a);
  assert.match(hub, /fill="#12ab34"/);
  assert.match(hub, /stroke="#0b0f17"/);
  const bg = C.svg('blackgreen', 'default', 24, a);
  assert.match(bg, /fill="#000000"/);
  assert.match(bg, /stroke="#00ff66"/);
  assert.equal(bg.includes(a), false, 'Black + Green ignores the accent');
  const ol = C.svg('outline', 'default', 24, a);
  assert.match(ol, /fill="none" stroke="#12ab34" stroke-width="2.05"/);
  const cl = C.svg('classic', 'default', 24, a);
  assert.match(cl, /fill="#ffffff" stroke="#000000"/);
  assert.equal(cl.includes(a), false, 'Classic ignores the accent');
  assert.match(C.svg('classic', 'wait', 24, a), /M7\.2 3\.2 h17\.6/, 'Classic busy is the hourglass');
  assert.equal(C.svg('hub', 'wait', 24, a).includes('M7.2 3.2 h17.6'), false, 'Hub busy is the ring');
  const ne = C.svg('neon', 'default', 24, a);
  assert.match(ne, /<filter id="g"/);
  assert.match(ne, /filter="url\(#g\)"/);
  assert.match(ne, /fill="#12ab34"/);
  // a new accent recolours
  assert.match(C.svg('hub', 'pointer', 24, '#abcdef'), /fill="#abcdef"/);
  // bad accent → Hub blue
  assert.match(C.svg('hub', 'default', 24, 'red'), /fill="#6ea8fe"/);
});

test('H180: size clamps to 16 .. 64, default 24', () => {
  assert.equal(C.clampSize(''), 24);
  assert.equal(C.clampSize(undefined), 24);
  assert.equal(C.clampSize('abc'), 24);
  assert.equal(C.clampSize(8), 16);
  assert.equal(C.clampSize('200'), 64);
  assert.equal(C.clampSize('40'), 40);
  assert.equal(C.clampSize(33.6), 34);
  assert.match(C.svg('hub', 'default', 500, '#6ea8fe'), /width="64" height="64"/);
  assert.match(C.svg('hub', 'default', 2, '#6ea8fe'), /width="16" height="16"/);
});

test('H180: hotspot scales with size and stays inside the image', () => {
  assert.deepEqual(C.hotspot('default', 32), [3, 1]);
  assert.deepEqual(C.hotspot('default', 64), [6, 2]);
  assert.deepEqual(C.hotspot('text', 24), [12, 12]);
  assert.deepEqual(C.hotspot('text', 64), [32, 32]);
  assert.deepEqual(C.hotspot('pointer', 16), [8, 1]);
  for (const k of KINDS) for (const s of [16, 24, 40, 64]) {
    const h = C.hotspot(k, s);
    assert.ok(h[0] >= 0 && h[0] < s && h[1] >= 0 && h[1] < s, k + ' @' + s);
  }
  assert.match(C.cursorValue('hub', 'text', 48, '#6ea8fe'), /^url\("data:image\/svg\+xml,%3Csvg[^"]+"\) 24 24, text$/);
});

test('H180: CSS has every cursor kind, scoped to html.hub-cursor; system = none', () => {
  for (const s of C.SETS) {
    const css = C.css(s, 32, '#6ea8fe');
    for (const k of KINDS) assert.ok(css.includes(', ' + k + ' !important;'), s + ' has ' + k);
    assert.ok(css.split('\n').filter((l) => l.trim() && !l.startsWith('/*')).every((l) => /^html\.hub-cursor/.test(l)), 'every selector is scoped');
    assert.match(css, /\.wm-rz-se/);
    assert.match(css, /body\.wm-dragging/);
    const uris = css.match(/url\("data:[^"]*"\)/g) || [];
    assert.ok(uris.length >= KINDS.length);
    assert.equal(uris.some((u) => u.includes('#')), false, 'colours are URL-encoded inside data URIs');
  }
  assert.equal(C.css('system', 32, '#6ea8fe'), '');
});

test('H180: wired into the Hub (stage-1 tag, prefs hook, SW shell, Settings Look)', () => {
  const html = read('desktop/desktop.html');
  const i = html.indexOf('<script src="hub/core/hub_prefs.js"></script>');
  const j = html.indexOf('<script src="hub/core/hub_cursor.js"></script>');
  assert.ok(i > 0 && j > i, 'hub_cursor.js loads right after hub_prefs.js');
  const prefs = read('hub/core/hub_prefs.js');
  assert.match(prefs, /if \(window\.HubCursor\) window\.HubCursor\.apply\(\);/);
  assert.match(prefs, /sites-hub\.cursor\b/);
  assert.match(prefs, /sites-hub\.cursorSize/);
  assert.match(read('hub/update/hub_sw.js'), /^\s*'hub\/core\/hub_cursor\.js',/m);
  const look = read('apps/system/settings/sec_look.js');
  assert.match(look, /S\.set\('cursor'/);
  assert.match(look, /S\.set\('cursorSize'/);
  assert.match(look, /min: 16, max: 64/);
  assert.match(read('apps/system/settings/settings.css'), /\.cursor-sets/);
  assert.match(read('hub/core/hub_cursor.js'), /id = 'hub-cursor'/);
});
