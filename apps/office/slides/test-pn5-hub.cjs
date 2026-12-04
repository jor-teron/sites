#!/usr/bin/env node
/* PN5 / HO19: Hub Office opens slides.html; a named #drive=&file= that
 * fails to open stays on Untitled (no last-deck restore); pptx/odp hash
 * import is awaited.
 * Run: node --test apps/office/slides/test-pn5-hub.cjs
 */
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const dir = __dirname;
const ROOT = path.resolve(dir, '../../..');
const HUB_JS = path.join(ROOT, 'apps/office/hub-office/hub_office.js');

function loadHop() {
  const ctx = { window: {}, console, URLSearchParams };
  ctx.globalThis = ctx;
  ctx.window = ctx;
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(path.join(dir, '../shared/office-native.js'), 'utf8'), ctx);
  vm.runInContext(fs.readFileSync(path.join(dir, 'slides_hop.js'), 'utf8'), ctx);
  return ctx.SlidesHop;
}

function parseHash(h) {
  const q = new URLSearchParams(String(h || '').replace(/^#/, ''));
  const drive = q.get('drive') || '';
  const name = q.get('file') || '';
  return drive && name ? { drive, path: q.get('path') || '', name } : null;
}

test('hashNamesFile is true only when the hash names a file', () => {
  const Hop = loadHop();
  assert.equal(Hop.hashNamesFile('', parseHash), false);
  assert.equal(Hop.hashNamesFile('#new', parseHash), false);
  assert.equal(Hop.hashNamesFile('#drive=local&file=Talk.hop', parseHash), true);
  assert.equal(Hop.hashNamesFile('#drive=local&file=Missing.pptx', parseHash), true);
  assert.equal(Hop.hashNamesFile('#drive=local&file=Deck.odp', parseHash), true);
  assert.equal(Hop.hashNamesFile('#drive=local', parseHash), false);
});

test('restoreLastOnBoot is false for ?new=1 and for a named hash', () => {
  const Hop = loadHop();
  assert.equal(Hop.restoreLastOnBoot({}), true);
  assert.equal(Hop.restoreLastOnBoot({ officeNew: true }), false);
  assert.equal(Hop.restoreLastOnBoot({ hashFile: true }), false);
  assert.equal(Hop.restoreLastOnBoot({ officeNew: true, hashFile: true }), false);
  assert.equal(Hop.restoreLastOnBoot({ officeNew: false, hashFile: false }), true);
});

test('Hub Office Presentation URL is slides.html', () => {
  const hub = fs.readFileSync(HUB_JS, 'utf8');
  const live = hub.replace(/\/\*[\s\S]*?\*\//g, '');
  assert.ok(live.includes("url: '../slides/slides.html'"));
  assert.ok(hub.includes("(before HO19) url: '../slides/'"));
  assert.ok(/const VERSION = 'HO19'/.test(live));
});

test('boot skips last-deck restore when the hash names a file; waits for pptx/odp import', () => {
  const app = fs.readFileSync(path.join(dir, 'slides_app.js'), 'utf8');
  assert.ok(app.indexOf('SlidesHop.hashNamesFile') !== -1);
  assert.ok(app.indexOf('SlidesHop.restoreLastOnBoot') !== -1);
  assert.ok(app.indexOf('if (!restoreLast)') !== -1);
  assert.ok(app.indexOf('(before PN5) if (isNew)') !== -1);
  assert.ok(app.indexOf('return openImportFromHash();') !== -1);
  assert.ok(app.indexOf('if (ok) return true;') !== -1);
  /* (before PN6) assert.ok(/var VERSION = 'PN5'/.test(app)); */
  assert.ok(/var VERSION = 'PN6'/.test(app));
  assert.ok(app.indexOf("/* (before PN6) var VERSION = 'PN5'; */") !== -1);
  assert.ok(app.indexOf("/* (before PN5) var VERSION = 'PN4'; */") !== -1);
});

test('title and About are PN6; script cache tags stay PN4', () => {
  const html = fs.readFileSync(path.join(dir, 'slides.html'), 'utf8');
  const live = html.replace(/<!--[\s\S]*?-->/g, '');
  /* (before PN6) assert.ok(live.indexOf('<title>Presentation PN5</title>') !== -1); */
  assert.ok(live.indexOf('<title>Presentation PN6</title>') !== -1);
  assert.ok(html.indexOf('<!-- (before PN6) <title>Presentation PN5</title> -->') !== -1);
  assert.ok(html.indexOf('<!-- (before PN5) <title>Presentation PN4</title> -->') !== -1);
  assert.ok(/<span id="ver">PN6<\/span>/.test(live));
  assert.ok(live.indexOf('src="slides_app.js?v=PN4"') !== -1);
  assert.ok(live.indexOf('src="slides_hop.js?v=PN4"') !== -1);
  assert.ok(live.indexOf('href="slides.css?v=PN4"') !== -1);
  assert.ok(live.indexOf('PN5: Hub Office opens slides.html') !== -1);
});
