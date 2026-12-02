// H179: lighter return visits.
//   1. hub_sw.js defers the stale-while-revalidate refresh of cached shell files until the page posts
//      {type:'hub-idle'} (hub_loader.js, after boot) or a 30 s fallback; a cache miss still fetches at once.
//   2. hub_update.js latest() reads hub/build.txt (line 1) instead of all of desktop/desktop.html.
//   3. hub_loader.js loads shared/vendor/qrcode.js with the menu batch only when home tiles (or the
//      boot lock screen) need it; otherwise with the connect batch, or on demand when tiles are turned on.
// Static source checks plus a small vm run of the service worker with mocked caches / fetch (no browser).
// Run: node --test hub/tests/boot/hub_h179_idle.test.cjs
// (before H185) Run: node --test hub/tests/hub_h179_idle.test.cjs
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

// const ROOT = path.join(__dirname, '..', '..');  (before H185)
const { ROOT } = require('../_paths.cjs');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
const strip = (src) => src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
const SCOPE = 'https://hub.test/';

/** Load hub_sw.js in a sandbox. cached = shell paths already in the shell cache. */
function loadSw(cached) {
  const listeners = {};
  const fetches = [];
  const timers = [];
  const store = new Map(cached.map((p) => [SCOPE + p, 'old:' + p]));
  const mkRes = (body) => ({
    status: 200, type: 'basic', ok: true, headers: { get: () => '' },
    clone() { return mkRes(body); },
    arrayBuffer: async () => new TextEncoder().encode(body).buffer,
    json: async () => JSON.parse(body), body
  });
  const cache = {
    match: async (k) => { const key = typeof k === 'string' ? k : k.url; return store.has(key) ? mkRes(store.get(key)) : undefined; },
    put: async (k, res) => { store.set(typeof k === 'string' ? k : k.url, res.body); },
    delete: async () => true, keys: async () => []
  };
  class Request { constructor(url, o) { this.url = url; Object.assign(this, o || {}); this.headers = { has: () => false }; } }
  const self = {
    registration: { scope: SCOPE, active: {} }, location: { origin: 'https://hub.test' },
    addEventListener: (t, fn) => { listeners[t] = fn; }, skipWaiting() {}, clients: { claim() {} }
  };
  const sandbox = {
    self, Request, URL, TextEncoder, console: { warn() {}, log() {} },
    caches: { open: async () => cache, match: async (k) => cache.match(k), keys: async () => [], delete: async () => true },
    fetch: (req) => { fetches.push(typeof req === 'string' ? req : req.url); return Promise.resolve(mkRes('new')); },
    setTimeout: (fn, ms) => { timers.push({ fn, ms }); return timers.length; },
    clearTimeout: () => {}, Response: class { constructor(b) { this.body = b; } }
  };
  sandbox.self.importScripts = () => {};
  vm.createContext(sandbox);
  vm.runInContext(read('hub/update/hub_sw.js'), sandbox, { filename: 'hub_sw.js' });
  function fetchEvent(p, mode) {
    const waits = [];
    let resp = null;
    const e = {
      request: { method: 'GET', url: SCOPE + p, mode: mode || 'no-cors', cache: 'default', destination: mode === 'navigate' ? 'document' : 'script', headers: { has: () => false } },
      respondWith: (pr) => { resp = pr; }, waitUntil: (pr) => { waits.push(pr); }
    };
    listeners.fetch(e);
    return { resp, waits };
  }
  const message = (data) => listeners.message({ data, waitUntil() {}, source: null });
  const tick = () => new Promise((r) => setImmediate(r));
  return { fetchEvent, message, fetches, timers, store, tick };
}

test('H179 SW: a cached shell hit answers from cache and waits for hub-idle before re-fetching', async () => {
  const sw = loadSw(['hub/core/hub.js']);
  const { resp } = sw.fetchEvent('hub/core/hub.js');
  const res = await resp;
  assert.equal(res.body, 'old:hub/core/hub.js', 'served from the cache');
  for (let i = 0; i < 5; i++) await sw.tick();
  assert.equal(sw.fetches.length, 0, 'no network re-fetch during boot');
  assert.ok(sw.timers.some((t) => t.ms === 30000), '30 s fallback timer armed');
  sw.message({ type: 'hub-idle' });
  for (let i = 0; i < 10; i++) await sw.tick();
  assert.deepEqual(sw.fetches, [SCOPE + 'hub/core/hub.js'], 're-fetched once after hub-idle');
  assert.equal(sw.store.get(SCOPE + 'hub/core/hub.js'), 'new', 'changed copy stored for the next load');
});

test('H179 SW: without a hub-idle message the fallback timer still runs the refresh', async () => {
  const sw = loadSw(['hub/core/hub.js', 'hub/core/hub_loader.js']);
  await sw.fetchEvent('hub/core/hub.js').resp;
  await sw.fetchEvent('hub/core/hub_loader.js').resp;
  await sw.fetchEvent('hub/core/hub.js').resp;   // same key again: one refresh only
  for (let i = 0; i < 5; i++) await sw.tick();
  assert.equal(sw.fetches.length, 0);
  const fb = sw.timers.filter((t) => t.ms === 30000);
  assert.equal(fb.length, 1, 'one fallback timer per wait');
  fb[0].fn();
  for (let i = 0; i < 10; i++) await sw.tick();
  assert.equal(sw.fetches.length, 2, 'each queued key re-fetched once');
});

test('H179 SW: a cache miss still goes to the network at once', async () => {
  const sw = loadSw([]);
  const res = await sw.fetchEvent('hub/core/hub.js').resp;
  assert.equal(res.body, 'new');
  assert.equal(sw.fetches.length, 1);
});

test('H179 SW: source keeps the before-H179 refresh as comments and handles hub-idle', () => {
  const src = read('hub/update/hub_sw.js');
  assert.match(src, /\/\/ \(before H179\)/);
  assert.match(src, /\/\/   const net = fetch\(req, \{ cache: 'no-cache' \}\)/);
  const live = strip(src);
  assert.match(live, /e\.data\.type === 'hub-idle'\) openIdle\(\)/);
  assert.match(live, /const IDLE_FALLBACK_MS = 30000;/);
  assert.match(live, /nav && shellKey && req\.destination !== 'iframe'\) bootStarted\(\)/);
});

test('H179 loader: posts hub-idle to the controlling worker after the staged batches', () => {
  const src = read('hub/core/hub_loader.js');
  const live = strip(src);
  assert.match(live, /load\('saver'\)\)\s*\.then\(signalSwIdle, signalSwIdle\)/);
  assert.match(live, /c\.postMessage\(\{ type: 'hub-idle' \}\)/);
});

test('H179 update: latest() reads hub/build.txt first, desktop.html only as fallback', () => {
  const src = read('hub/update/hub_update.js');
  const i = src.indexOf('async function latest()');
  const j = src.indexOf('async function check(');
  const live = strip(src.slice(i, j));
  const iB = live.indexOf("'hub/build.txt'");
  const iD = live.indexOf("'desktop/desktop.html'");
  assert.ok(iB > 0 && iD > iB, 'build.txt before the desktop.html fallback');
  assert.match(live, /if \(!build\) \{/);
  const m = src.match(/function parseBuild\(text\) \{[\s\S]*?\n  \}/);
  assert.ok(m, 'parseBuild present');
  const parseBuild = new Function(m[0] + '; return parseBuild;')();
  assert.equal(parseBuild(read('hub/build.txt')), read('hub/build.txt').split('\n')[0].trim());
  assert.equal(parseBuild('20261201a\nhub-shell-v200\n'), '20261201a');
  assert.equal(parseBuild('<!doctype html>'), '');
  assert.equal(parseBuild(''), '');
});

test('H179 loader: qrcode.js leaves the menu batch unless tiles / boot lock want it', () => {
  const src = read('hub/core/hub_loader.js');
  const live = strip(src);
  assert.match(live, /const QR = 'shared\/vendor\/qrcode\.js';/);
  assert.match(live, /if \(name === 'menu' && !qrEarly\(\)\) return BATCHES\.menu\.filter\(\(f\) => f !== QR\);/);
  assert.match(live, /if \(name === 'connect'\) return \[QR\]\.concat\(BATCHES\.connect\);/);
  assert.match(live, /function qrEarly\(\) \{ return wantTiles\(\) \|\| wantLock\(\); \}/);
  assert.match(live, /localStorage\.getItem\('sites-hub\.showTiles'\) === '1'/);
  assert.match(live, /lock: \[QR, 'hub\/core\/hub_lock\.css'/);
  assert.match(live, /qr: \[QR\]/);
  assert.match(live, /if \(wantTiles\(\)\) ensure\('qr'\);/);
  assert.match(live, /new CustomEvent\('hub-qr-ready'\)/);
  assert.match(src, /\/\/ \(before H179\) 'shared\/vendor\/qrcode\.js' was always here/);
  const hub = strip(read('hub/core/hub.js'));
  assert.match(hub, /addEventListener\('hub-qr-ready'/);
});
