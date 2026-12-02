'use strict';
// H180: custom Hub desktop cursors (hub/core/hub_cursor.js) — pure logic only (no browser).
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

// const ROOT = path.join(__dirname, '..', '..');  (before H185)
const { ROOT } = require('../_paths.cjs');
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
    // for (const k of KINDS) assert.ok(css.includes(', ' + k + ' !important;'), s + ' has ' + k);   (before H181: values inline per rule)
    for (const k of KINDS) {   // H181: one variable per kind (value ends in its keyword), rules use var(--hc-<kind>) !important
      assert.match(css, new RegExp('--hc-' + k + ': url\\("data:[^"]+"\\) \\d+ \\d+, ' + k + ';'), s + ' defines ' + k);
      assert.ok(css.includes('{ cursor: var(--hc-' + k + ') !important; }'), s + ' uses ' + k);
    }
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

// ---------------- H181: edge guard, title bars, apps ----------------

test('H181: edge room and crop keep the image inside the page; far from edges = no crop', () => {
  assert.equal(C.edgeRoom(800, 500, 1600, 1000, 24), null, 'middle of the screen');
  const r = C.edgeRoom(800, 980, 1600, 1000, 24);   // taskbar, 19 px above the bottom
  assert.ok(r && r.b < 24 && r.l === 24 && r.t === 24 && r.r === 24);
  assert.equal(r.b % 4, 0, '4 px steps');
  for (const k of KINDS) for (const s of [16, 24, 40, 64]) for (let y = 960; y < 1000; y++) for (const x of [0, 3, 800, 1590, 1599]) {
    const room = C.edgeRoom(x, y, 1600, 1000, s);
    if (!room) continue;
    const c = C.crop(k, s, room), h = C.hotspot(k, s);
    // the cropped rect [x - hot', x - hot' + w) × [y - hot', …) stays inside 0 .. 1600 / 0 .. 1000
    const hx = h[0] - c.l, hy = h[1] - c.t;
    assert.ok(hx >= 0 && hy >= 0, 'hotspot kept ' + k);
    if (c.w >= C.EDGE_MIN && c.h >= C.EDGE_MIN) {
      assert.ok(hx < c.w && hy < c.h, 'hotspot inside ' + k);
      assert.ok(x - hx >= 0 && x - hx + c.w <= 1600, 'x fits ' + k + ' ' + s + ' ' + x);
      assert.ok(y - hy >= 0 && y - hy + c.h <= 1000, 'y fits ' + k + ' ' + s + ' ' + y);
    }
  }
});

test('H181: cropped SVG and value; too little room = plain keyword', () => {
  const room = { l: 24, t: 24, r: 24, b: 8 };
  const c = C.crop('default', 24, room);
  assert.deepEqual([c.l, c.t, c.r, c.w, c.h], [0, 0, 0, 24, 10]);   // hotspot y 1 + 8 px room + its own pixel
  const t = C.svgCrop('hub', 'default', 24, '#6ea8fe', c);
  assert.match(t, /viewBox="0 0 32 13\.333" width="24" height="10"/);
  assert.match(C.edgeValue('hub', 'default', 24, '#6ea8fe', room), /^url\("data:image\/svg\+xml,[^"]+"\) 2 1, default$/);
  assert.equal(C.edgeValue('hub', 'pointer', 24, '#6ea8fe', { l: 24, t: 24, r: 24, b: 0 }), 'pointer');
  assert.equal(C.edgeValue('hub', 'text', 24, '#6ea8fe', undefined), C.cursorValue('hub', 'text', 24, '#6ea8fe'));
  // left / top edge: cut on that side, hotspot moves with it
  const lt = C.crop('text', 24, { l: 4, t: 24, r: 24, b: 24 });
  assert.equal(lt.l, 8);
  assert.match(C.edgeValue('hub', 'text', 24, '#6ea8fe', { l: 4, t: 24, r: 24, b: 24 }), /"\) 4 12, text$/);
  const v = C.vars('neon', 32, '#123456', null);
  assert.deepEqual(Object.keys(v), KINDS.map((k) => '--hc-' + k));
});

test('H181: title bars and other shell items with their own cursor are covered', () => {
  const css = C.css('hub', 24, '#6ea8fe');
  for (const sel of ['.wm-bar', '.np-item', '.np-dnd', '.hn-card.receiving', '#hub-notify .hn-notice.static', '#hub-lock', '#hub-break', '#hub-splash']) {
    assert.ok(css.includes('html.hub-cursor ' + sel + ' { cursor: var(--hc-'), sel);
  }
  assert.ok(css.includes('html.hub-cursor .wm-bar { cursor: var(--hc-default) !important; }'));
  for (const r of C.SHELL) assert.ok(C.KINDS[r[1]], r[0] + ' → ' + r[1]);
});

test('H181: app base sheet has zero specificity; system / off = nothing', () => {
  const b = C.frameCss('hub', 24, '#6ea8fe');
  assert.match(b, /^\/\*/);
  assert.match(b, /:where\(html\) \{ --hc-default: url\(/);
  assert.match(b, /:where\(html\) \{ cursor: var\(--hc-default\); \}/);
  assert.equal(/!important/.test(b), false, 'never !important in apps');
  b.split('\n').filter((l) => l && !l.startsWith('/*')).forEach((l) => assert.match(l, /^:where\(/, 'zero specificity: ' + l.slice(0, 40)));
  assert.equal(C.frameCss('system', 24, '#6ea8fe'), '');
  assert.equal(C.appsOn('hub', ''), true);
  assert.equal(C.appsOn('neon', '0'), false);
  assert.equal(C.appsOn('system', ''), false);
});

test('H181: mirror pass keeps order, maps drawn keywords, copies the rest, skips url()', () => {
  const st = (v, imp) => ({ getPropertyValue: (p) => (p === 'cursor' ? v : ''), getPropertyPriority: () => (imp ? 'important' : '') });
  const rules = [
    { selectorText: '.btn', style: st('pointer') },
    { selectorText: '.canvas', style: st('crosshair') },
    { selectorText: '.plain', style: st('') },
    { selectorText: '.drag', style: st('grab', true) },
    { selectorText: '.pic', style: st('url(x.png) 2 2, auto') },
    { conditionText: '(max-width: 600px)', cssRules: [{ selectorText: '.m', style: st('ns-resize') }] },
    { styleSheet: { cssRules: [{ selectorText: '.imp', style: st('none') }] } },
    { selectorText: '.r', style: st('nw-resize') }
  ];
  const out = C.mirrorRules(rules);
  const lines = out.trim().split('\n');
  assert.deepEqual(lines, [
    '.btn { cursor: var(--hc-pointer); }',
    '.canvas { cursor: crosshair; }',
    '.drag { cursor: var(--hc-move) !important; }',
    '@media (max-width: 600px) {',
    '.m { cursor: var(--hc-ns-resize); }',
    '}',
    '.imp { cursor: none; }',
    '.r { cursor: var(--hc-nwse-resize); }'
  ]);
  assert.equal(C.mirrorDecl('var(--x)'), '');
  assert.equal(C.mirrorDecl('Not-Allowed'), 'cursor: not-allowed;');
  // a fake document: our own sheets and cross-origin (throwing) sheets are skipped
  const doc = { styleSheets: [
    { ownerNode: { id: 'hub-cursor-base' }, cssRules: [{ selectorText: 'x', style: st('pointer') }] },
    { get cssRules() { throw new Error('cross-origin'); } },
    { ownerNode: null, cssRules: [{ selectorText: '.a', style: st('text') }] }
  ] };
  assert.match(C.mirrorDoc(doc), /\n\.a \{ cursor: var\(--hc-text\); \}\n$/);
  assert.equal(C.mirrorDoc({ styleSheets: [] }), '');
});

test('H181: wired (wm_windows load hook, prefs doc, Settings switch, edge note fixed)', () => {
  assert.match(read('desktop/wm/wm_windows.js'), /window\.HubCursor\.frame\(frame\)/);
  assert.match(read('hub/core/hub_prefs.js'), /sites-hub\.cursorApps/);
  const look = read('apps/system/settings/sec_look.js');
  assert.match(look, /S\.set\('cursorApps'/);
  assert.match(look, /'Use in apps'/);
  assert.match(read('apps/system/settings/settings.css'), /#look-cursor-apps/);
  const src = read('hub/core/hub_cursor.js');
  assert.match(src, /\(before H181\) \(Chrome on Windows\) fall back near the screen edges above 32 px/);
  assert.match(src, /drops ANY custom cursor, at every size/);
  assert.match(src, /guard\(root\.document, null\)/);
});
