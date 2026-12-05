#!/usr/bin/env node
/* PN6: File > Close and the "no presentation open" state (Writer DW18, Spreadsheet SH40).
   Pure checks (no browser): menu order, slides_empty.js transitions, Close writes only a
   bound .hop, boot decision, New while empty, source wiring.
   Run: node --test apps/office/slides/test-pn6-close.cjs */
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const DIR = path.resolve(__dirname);
const ROOT = path.resolve(DIR, '../../..');
const read = (rel) => fs.readFileSync(path.join(DIR, rel), 'utf8');
const EMPTY = read('slides_empty.js');
const APP = read('slides_app.js');
const HTML = read('slides.html');
const CSS = read('slides_empty.css');
const FSREF = fs.readFileSync(path.join(ROOT, 'shared/fs/fs_ref.js'), 'utf8');

function live(src) {
  return src
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/(^|\s)\/\/[^\n]*/g, '$1');
}

const E = require(path.join(DIR, 'slides_empty.js'));

function fsParse() {
  const ctx = { window: {}, URLSearchParams, encodeURIComponent, decodeURIComponent };
  ctx.window = ctx;
  vm.createContext(ctx);
  vm.runInContext(FSREF, ctx, { filename: 'fs_ref.js' });
  return ctx.FsRef.parse;
}

/* ---------- menu + panel ---------- */
test('File menu has Close after Save As', () => {
  const html = live(HTML);
  const start = html.indexOf('id="menu-deck"');
  const menu = html.slice(start, html.indexOf('id="menu-slide"'));
  assert.ok(/data-a="saveas">/.test(menu));
  assert.ok(/data-a="close" id="btn-close">/.test(menu));
  assert.ok(menu.indexOf('data-a="saveas"') < menu.indexOf('data-a="close"'));
  assert.ok(menu.indexOf('data-a="close"') < menu.indexOf('data-a="import"'));
});

test('empty panel, script and stylesheet are in slides.html', () => {
  const html = live(HTML);
  ['empty-panel', 'empty-new', 'empty-open', 'empty-recent'].forEach((id) => {
    assert.ok(html.indexOf('id="' + id + '"') !== -1, id);
  });
  assert.ok(/<section class="slides-empty-panel" id="empty-panel"[^>]*hidden>/.test(html));
  assert.ok(html.indexOf('slides_empty.js') !== -1);
  assert.ok(html.indexOf('slides_hop.js') < html.indexOf('slides_empty.js'));
  assert.ok(html.indexOf('slides_empty.js') < html.indexOf('slides_app.js'));
  assert.ok(html.indexOf('slides_empty.css') !== -1);
  assert.ok(/body\.slides-empty #main/.test(CSS));
  assert.ok(/min-height: 44px/.test(CSS), 'touch size');
});

test('VERSION is PN6; cache tags stay PN4', () => {
  const html = live(HTML);
  assert.ok(html.indexOf('<title>Presentation PN6</title>') !== -1);
  assert.ok(/<span id="ver">PN6<\/span>/.test(html));
  assert.ok(/var VERSION = 'PN6'/.test(APP));
  assert.ok(APP.indexOf("/* (before PN6) var VERSION = 'PN5'; */") !== -1);
  assert.ok(html.indexOf('src="slides_app.js?v=PN4"') !== -1);
  assert.ok(html.indexOf('href="slides.css?v=PN4"') !== -1);
  assert.ok(html.indexOf('PN6: File → Close') !== -1);
});

/* ---------- pure rules ---------- */
test('empty-state transitions and canEdit / canWrite', () => {
  let s = { empty: false };
  s = E.next(s, 'close'); assert.equal(s.empty, true);
  assert.equal(E.canEdit(s), false); assert.equal(E.canWrite(s), false);
  s = E.next(s, 'something-else'); assert.equal(s.empty, true, 'unknown action keeps the state');
  s = E.next(s, 'new'); assert.equal(s.empty, false);
  s = E.next(s, 'delete'); assert.equal(s.empty, true);
  s = E.next(s, 'open'); assert.equal(s.empty, false);
  assert.equal(E.next(null, 'boot-empty').empty, true);
  assert.equal(E.next({ empty: true }, 'blank').empty, false);
  assert.equal(E.canEdit({ empty: false }), true);
  assert.equal(E.canWrite(null), true);
});

test('keys while empty: New / Open run, Save / Print toast, edit keys blocked, others pass', () => {
  const on = { empty: true };
  assert.equal(E.keyAction({ empty: false }, { ctrlKey: true, key: 's' }), null);
  assert.equal(E.keyAction(on, { ctrlKey: true, key: 'n' }), 'new');
  assert.equal(E.keyAction(on, { metaKey: true, key: 'O' }), 'open');
  assert.equal(E.keyAction(on, { ctrlKey: true, key: 's' }), 'toast');
  assert.equal(E.keyAction(on, { ctrlKey: true, key: 'p' }), 'toast');
  assert.equal(E.keyAction(on, { ctrlKey: true, key: 'z' }), 'block');
  assert.equal(E.keyAction(on, { ctrlKey: true, key: 'Enter' }), 'block');
  assert.equal(E.keyAction(on, { key: 'a' }), null, 'plain typing is not touched');
  assert.equal(E.keyAction(on, { ctrlKey: true, key: 'r' }), null, 'browser reload still works');
  assert.equal(E.keyAction(on, { ctrlKey: true, altKey: true, key: 's' }), null);
});

test('Close asks only when the flush cannot keep the edits', () => {
  assert.equal(E.flushWrites({ destKind: 'handle' }), true);
  assert.equal(E.flushWrites({ destKind: 'hub' }), true);
  assert.equal(E.flushWrites({}), false, 'no dest does not create a .hop');
  assert.equal(E.flushWrites({ destKind: 'download' }), false);
  assert.equal(E.closeNeedsConfirm({ willWrite: true, changed: true }), false);
  assert.equal(E.closeNeedsConfirm({ willWrite: false, blank: true, changed: true }), false);
  assert.equal(E.closeNeedsConfirm({ willWrite: false, blank: false, changed: false }), false);
  assert.equal(E.closeNeedsConfirm({ willWrite: false, blank: false, changed: true }), true);
  assert.equal(E.closeDecision({ dirty: false }), 'close');
  assert.equal(E.closeDecision({ dirty: true, canSaveBack: true }), 'close');
  assert.equal(E.closeDecision({ dirty: true, canSaveBack: false }), 'confirm');
});

test('boot decision: Hub Office new → blank, file link → file, last deck → last, else empty', () => {
  assert.equal(E.bootMode({}), 'empty');
  assert.equal(E.bootMode({ officeNew: true }), 'blank');
  assert.equal(E.bootMode({ officeNew: true, hashFile: true }), 'blank');
  assert.equal(E.bootMode({ hashFile: true }), 'file');
  assert.equal(E.bootMode({ hasLast: true }), 'last');
  assert.equal(E.bootMode({ hasLast: true, hashFile: true }), 'file');
  const parse = fsParse();
  assert.equal(E.hashHasFile('#drive=local&path=Documents&file=Talk.hop', parse), true);
  assert.equal(E.hashHasFile('#drive=local&file=Deck.pptx', parse), true);
  assert.equal(E.hashHasFile('#drive=local&file=Talk.odp', parse), true);
  assert.equal(E.hashHasFile('#drive=local&file=photo.png', parse), false);
  assert.equal(E.hashHasFile('#new', parse), false);
  assert.equal(E.hashHasFile('', parse), false);
  assert.equal(E.hashHasFile('#drive=local&file=a.hop', null), false);
});

test('recentRows: newest first, at most 8, labels without .hop', () => {
  const rows = [];
  for (let i = 0; i < 10; i++) rows.push({ name: 'Talk ' + i + '.hop' });
  const out = E.recentRows(rows);
  assert.equal(out.length, 8);
  assert.deepEqual(out[0], { name: 'Talk 0.hop', label: 'Talk 0' });
  assert.deepEqual(E.recentRows(null), []);
});

test('deckBlank: 0–1 empty slides only', () => {
  assert.equal(E.deckBlank(null), true);
  assert.equal(E.deckBlank({ slides: [] }), true);
  assert.equal(E.deckBlank({ slides: [{}] }), true);
  assert.equal(E.deckBlank({ slides: [{ title: '', body: '', notes: '' }] }), true);
  assert.equal(E.deckBlank({ slides: [{ title: { paragraphs: [{ runs: [{ text: 'Hi' }] }] } }] }), false);
  assert.equal(E.deckBlank({ slides: [{ title: 'Hi' }] }), false);
  assert.equal(E.deckBlank({ slides: [{ notes: 'speak' }] }), false);
  assert.equal(E.deckBlank({ slides: [{ pics: [{ id: 'p' }] }] }), false);
  assert.equal(E.deckBlank({ slides: [{}, {}] }), false);
});

/* ---------- source wiring ---------- */
test('app wires empty.leave in showDeck, empty.enter in close, New while empty', () => {
  assert.ok(APP.indexOf("SLEmpty.leave('open')") !== -1, 'showDeck leaves empty');
  assert.ok(APP.indexOf("SLEmpty.enter('close')") !== -1, 'close enters empty');
  assert.ok(APP.indexOf("SLEmpty.enter('delete')") !== -1, 'delete enters empty');
  assert.ok(APP.indexOf("SLEmpty.enter('boot-empty')") !== -1, 'boot empty');
  assert.ok(APP.indexOf('function newHere()') !== -1);
  assert.ok(APP.indexOf('function closeDeck()') !== -1);
  assert.ok(APP.indexOf("if (window.SLEmpty && SLEmpty.isEmpty()) return newHere()") !== -1);
  assert.ok(APP.indexOf('if (noDeck()) return Promise.resolve({ wrote: false, empty: true })') !== -1
    || APP.indexOf('wrote: false, empty: true') !== -1, 'saveHop skips while empty');
  assert.ok(APP.indexOf('if (deck && deck.slides)') !== -1, 'gc guards missing deck');
});
