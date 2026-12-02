'use strict';
// H181: every Hub shell CSS rule that sets its own cursor (a keyword we draw) must be in hub/core/hub_cursor.js
// (RULES or SHELL, same kind). A cursor declared on an element beats the custom one it would inherit from
// html / body — that is how .wm-bar { cursor: default } kept the system arrow on every title bar in H180.
// Node only: reads the CSS files the Hub page loads (desktop/desktop.html links + sheet() calls, hub_loader.js batches).
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

// const ROOT = path.join(__dirname, '..', '..');  (before H185)
const { ROOT } = require('../_paths.cjs');
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
const C = require(path.join(ROOT, 'hub/core/hub_cursor.js'));

/** CSS files the Hub page can load (commented-out or removed paths are skipped: they do not exist). */
function shellCssFiles() {
  const set = new Set();
  const html = read('desktop/desktop.html').replace(/<!--[\s\S]*?-->/g, '');
  for (const m of html.matchAll(/(?:href="|sheet\(')([^"'?]+\.css)/g)) set.add(m[1]);
  for (const m of read('hub/core/hub_loader.js').matchAll(/'([^']+\.css)'/g)) set.add(m[1]);
  return [...set].filter((f) => fs.existsSync(path.join(ROOT, f)));
}

/** [{ file, line, selector, kw }] for every cursor declaration (comments blanked, innermost { } blocks). */
function cursorRules(file) {
  const t = read(file).replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, ' '));
  const out = [];
  const re = /([^{}]+)\{([^{}]*)\}/g;
  let m;
  while ((m = re.exec(t))) {
    const d = m[2].match(/(?:^|;)\s*cursor\s*:\s*([^;!]+)/);
    if (!d) continue;
    const line = t.slice(0, m.index + m[1].length).split('\n').length;
    m[1].split(',').map((s) => s.trim().replace(/\s+/g, ' ')).filter(Boolean)
      .forEach((selector) => out.push({ file, line, selector, kw: d[1].trim() }));
  }
  return out;
}

test('H181: the shell CSS list is found (wm.css, hub_main.css, lazy batches)', () => {
  const files = shellCssFiles();
  for (const f of ['hub/core/hub_main.css', 'desktop/wm/wm.css', 'desktop/notify/hub_notifcenter.css', 'hub/osk/osk.css', 'hub/core/hub_splash.css']) {
    assert.ok(files.includes(f), f);
  }
});

test('H181: every shell rule with its own drawn cursor keyword is covered by hub_cursor.js', () => {
  const have = new Set();
  for (const r of C.RULES) for (const s of r[1]) have.add(s.replace(/^html\.hub-cursor /, '').trim() + '|' + r[0]);
  for (const r of C.SHELL) have.add(r[0] + '|' + r[1]);
  const missing = [];
  let n = 0;
  for (const f of shellCssFiles()) {
    for (const r of cursorRules(f)) {
      const kind = C.ALIAS[r.kw];
      if (!kind) continue;   // not-allowed, crosshair, url() …: the browser draws those
      n++;
      if (!have.has(r.selector + '|' + kind)) missing.push(r.file + ':' + r.line + '  ' + r.selector + ' → ' + kind);
    }
  }
  assert.ok(n > 50, 'found the shell cursor rules (' + n + ')');
  assert.deepEqual(missing, [], 'add these to SHELL in hub/core/hub_cursor.js');
});

test('H181: SHELL has no stale entries (every selector still exists in a shell CSS file)', () => {
  const all = new Set();
  for (const f of shellCssFiles()) for (const r of cursorRules(f)) all.add(r.selector);
  const stale = C.SHELL.filter((r) => !all.has(r[0])).map((r) => r[0]);
  assert.deepEqual(stale, []);
});
