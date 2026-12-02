// H184: old Photo Editor v2 id / path carry over to Hub Photo Editor.
// Offline Node checks only (no browser, no network). Run: node --test hub/tests/catalog/hub_h184_alias.test.cjs
// (before H185) Offline Node checks only (no browser, no network). Run: node --test hub/tests/hub_h184_alias.test.cjs
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

// const ROOT = path.join(__dirname, '..', '..');  (before H185)
const { ROOT } = require('../_paths.cjs');
const SRC = fs.readFileSync(path.join(ROOT, 'hub/core/hub_aliases.js'), 'utf8');
const FAV_SRC = fs.readFileSync(path.join(ROOT, 'shared/favorites/favorites.js'), 'utf8');


function fromVm(v) { return JSON.parse(JSON.stringify(v)); }

function memoryStore(init) {
  const m = new Map(Object.entries(init || {}));
  return {
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => { m.set(String(k), String(v)); },
    removeItem: (k) => { m.delete(k); },
    get map() { return m; }
  };
}

function loadAliases(store) {
  const ctx = { window: {}, localStorage: store || memoryStore(), console };
  ctx.window.localStorage = ctx.localStorage;
  vm.createContext(ctx);
  vm.runInContext(SRC, ctx, { filename: 'hub_aliases.js' });
  return ctx;
}

test('H184: id and path map photo-editor-v2 to hub-photo-editor', () => {
  const A = loadAliases().window.HubAliases;
  assert.equal(A.id('photo-editor-v2'), 'hub-photo-editor');
  assert.equal(A.id('HUB-PHOTO-EDITOR'), 'HUB-PHOTO-EDITOR');
  assert.equal(A.id('hub-photo-editor'), 'hub-photo-editor');
  assert.equal(A.id('snake'), 'snake');
  assert.equal(A.id(''), '');
  assert.equal(A.path('apps/media/photo-editor-v2/'), 'apps/media/hub-photo-editor/');
  assert.equal(A.path('apps/media/photo-editor-v2'), 'apps/media/hub-photo-editor/');
  assert.equal(A.path('apps/media/photo-editor-v2/index.html'), 'apps/media/hub-photo-editor/index.html');
  assert.equal(A.path('apps/media/photo-editor-v2/photo-editor-v2.html#crop'), 'apps/media/hub-photo-editor/hub-photo-editor.html#crop');
  assert.equal(A.path('apps/media/photo-editor-v2/photo-editor-v2_icon.png'), 'apps/media/hub-photo-editor/hub-photo-editor_icon.png');
  assert.equal(A.path('apps/media/hub-photo-editor/'), 'apps/media/hub-photo-editor/');
  assert.equal(A.path('apps/games/snake/'), 'apps/games/snake/');
});

test('H184: ids() and list() rewrite and drop duplicates when both old and new are present', () => {
  const A = loadAliases().window.HubAliases;
  assert.deepEqual(fromVm(A.ids(['snake', 'photo-editor-v2', 'hub-photo-editor', 'tv'])), ['snake', 'hub-photo-editor', 'tv']);
  const rows = A.list([
    { name: 'Snake', path: 'apps/games/snake/', icon: '', newTab: false },
    { name: 'Photo Editor v2', path: 'apps/media/photo-editor-v2/', icon: 'apps/media/photo-editor-v2/photo-editor-v2_icon.png', newTab: false },
    { name: 'Hub Photo Editor', path: 'apps/media/hub-photo-editor/', icon: 'apps/media/hub-photo-editor/hub-photo-editor_icon.png', newTab: false }
  ]);
  assert.equal(rows.length, 2);
  assert.equal(rows[0].path, 'apps/games/snake/');
  assert.equal(rows[1].name, 'Hub Photo Editor');
  assert.equal(rows[1].path, 'apps/media/hub-photo-editor/');
  assert.equal(rows[1].icon, 'apps/media/hub-photo-editor/hub-photo-editor_icon.png');
});

test('H184: session() rewrites window keys/urls/focused and drops a duplicate inst', () => {
  const A = loadAliases().window.HubAliases;
  const out = A.session({
    v: 1,
    focused: 'apps/media/photo-editor-v2/',
    focusedInst: 1,
    ws: 1,
    wins: [
      { key: 'apps/media/photo-editor-v2/', inst: 1, url: 'apps/media/photo-editor-v2/index.html', name: 'Photo Editor v2', x: 10, y: 20, w: 800, h: 600 },
      { key: 'apps/media/hub-photo-editor/', inst: 1, url: 'apps/media/hub-photo-editor/', name: 'Hub Photo Editor', x: 40, y: 50, w: 800, h: 600 },
      { key: 'apps/games/snake/', inst: 1, url: 'apps/games/snake/', name: 'Snake' }
    ]
  });
  assert.equal(out.wins.length, 2);
  assert.equal(out.wins[0].key, 'apps/media/hub-photo-editor/');
  assert.equal(out.wins[0].url, 'apps/media/hub-photo-editor/index.html');
  assert.equal(out.wins[0].name, 'Hub Photo Editor');
  assert.equal(out.wins[1].key, 'apps/games/snake/');
  assert.equal(out.focused, 'apps/media/hub-photo-editor/');
});

test('H184: migrate() rewrites lastApp, favorites and wmSession once', () => {
  const store = memoryStore({
    'sites-hub.lastApp': 'photo-editor-v2',
    'sites-hub.favorites': JSON.stringify([
      { name: 'Photo Editor v2', path: 'apps/media/photo-editor-v2/', icon: 'apps/media/photo-editor-v2/photo-editor-v2_icon.png', newTab: false },
      { name: 'Hub Photo Editor', path: 'apps/media/hub-photo-editor/', icon: '', newTab: false }
    ]),
    'sites-hub.wmSession': JSON.stringify({
      v: 1, focused: 'apps/media/photo-editor-v2/', wins: [
        { key: 'apps/media/photo-editor-v2/', inst: 1, url: 'apps/media/photo-editor-v2/' }
      ]
    })
  });
  const ctx = loadAliases(store);
  assert.equal(store.getItem('sites-hub.lastApp'), 'hub-photo-editor');
  const favs = JSON.parse(store.getItem('sites-hub.favorites'));
  assert.equal(favs.length, 1);
  assert.equal(favs[0].path, 'apps/media/hub-photo-editor/');
  assert.equal(favs[0].name, 'Hub Photo Editor');
  const sess = JSON.parse(store.getItem('sites-hub.wmSession'));
  assert.equal(sess.wins[0].key, 'apps/media/hub-photo-editor/');
  assert.equal(sess.focused, 'apps/media/hub-photo-editor/');
  const before = JSON.stringify([...store.map.entries()].sort());
  ctx.window.HubAliases.migrate();
  assert.equal(JSON.stringify([...store.map.entries()].sort()), before, 'second migrate is a no-op');
});

test('H184: favorites.js read() applies the alias map and rewrites the key', () => {
  const store = memoryStore({
    'sites-hub.favorites': JSON.stringify([
      { name: 'Photo Editor v2', path: 'apps/media/photo-editor-v2/', icon: '', newTab: false }
    ])
  });
  const ctx = {
    window: {},
    localStorage: store,
    document: { currentScript: { src: 'https://example.test/shared/favorites/favorites.js' } },
    CustomEvent: class CustomEvent { constructor(type, init) { this.type = type; this.detail = init && init.detail; } },
    console
  };
  ctx.window.localStorage = store;
  ctx.addEventListener = () => {};
  ctx.window.addEventListener = () => {};
  ctx.window.dispatchEvent = () => true;
  ctx.URL = URL;
  vm.createContext(ctx);
  vm.runInContext(SRC, ctx, { filename: 'hub_aliases.js' });
  // migrate already rewrote it; reset to the old value and read through HubFavorites
  store.setItem('sites-hub.favorites', JSON.stringify([
    { name: 'Photo Editor v2', path: 'apps/media/photo-editor-v2/', icon: '', newTab: false }
  ]));
  vm.runInContext(FAV_SRC, ctx, { filename: 'favorites.js' });
  const list = ctx.window.HubFavorites.list();
  assert.equal(list.length, 1);
  assert.equal(list[0].path, 'apps/media/hub-photo-editor/');
  assert.equal(list[0].name, 'Hub Photo Editor');
  const saved = JSON.parse(store.getItem('sites-hub.favorites'));
  assert.equal(saved[0].path, 'apps/media/hub-photo-editor/');
  assert.equal(ctx.window.HubFavorites.has('apps/media/hub-photo-editor/'), true);
});

test('H184: loader menu batch and SW SHELL list hub_aliases.js before hub.js', () => {
  const loader = fs.readFileSync(path.join(ROOT, 'hub/core/hub_loader.js'), 'utf8');
  const iMenu = loader.indexOf('menu:');
  const iConn = loader.indexOf('connect:');
  const block = loader.slice(iMenu, iConn);
  assert.ok(block.includes("'hub/core/hub_aliases.js'"), 'aliases in menu batch');
  assert.ok(block.indexOf("'hub/core/hub_aliases.js'") < block.indexOf("'hub/core/hub.js'"), 'aliases before hub.js');

  const sw = fs.readFileSync(path.join(ROOT, 'hub/update/hub_sw.js'), 'utf8');
  const shell = sw.slice(sw.indexOf('const SHELL = ['), sw.indexOf('];', sw.indexOf('const SHELL = [')));
  const live = shell.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
  assert.ok(live.includes("'hub/core/hub_aliases.js'"), 'aliases in live SHELL');
  assert.ok(live.indexOf("'hub/core/hub_aliases.js'") < live.indexOf("'hub/core/hub.js'"), 'SHELL aliases before hub.js');
});

test('H184: link README names Hub Photo Editor and keeps the old wording as a comment', () => {
  const md = fs.readFileSync(path.join(ROOT, 'shared/link/README.md'), 'utf8');
  assert.match(md, /Hub Photo Editor \(Send\)/);
  assert.match(md, /\(before H184\).*Photo Editor v2 \(Send\)/);
  const live = md.replace(/<!--[\s\S]*?-->/g, '');
  assert.equal(live.includes('Photo Editor v2 (Send)'), false, 'old name is only in the before-H184 comment');
});
