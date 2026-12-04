#!/usr/bin/env node
/* HO18: OfficeNative.start — a named #drive=&file= that fails to open
 * stays empty (no last-Documents restore). ?new=1 still blanks; no hash
 * still restores the newest file.
 * Run with: node --test apps/office/shared/tests/ho18-hash-start.test.cjs
 */
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.resolve(__dirname, '../../../..');
const NATIVE = fs.readFileSync(path.join(ROOT, 'apps/office/shared/office-native.js'), 'utf8');
const DOCNAME = fs.readFileSync(path.join(ROOT, 'apps/office/shared/office-docname.js'), 'utf8');

function bootNative(files, search, hash) {
  const ctx = {
    console, Blob, Promise, URLSearchParams, encodeURIComponent, decodeURIComponent,
    location: { search: search || '', origin: 'https://hub.test', hash: hash || '' },
    document: { body: { classList: { contains: (c) => c === 'in-hub' } } },
    addEventListener: () => {}
  };
  const docs = {
    getFileHandle(name, opts) {
      if (!files.has(name) && !(opts && opts.create)) return Promise.reject(new Error('NotFound'));
      return Promise.resolve({
        createWritable() {
          let text = '';
          return Promise.resolve({
            write(b) { return b.text().then((t) => { text = t; }); },
            close() { files.set(name, text); return Promise.resolve(); },
            abort() { return Promise.resolve(); }
          });
        }
      });
    },
    removeEntry(name) { files.delete(name); return Promise.resolve(); }
  };
  const root = { getDirectoryHandle: () => Promise.resolve(docs) };
  ctx.FsDrives = { hasLocal: true, handle: () => Promise.resolve(root) };
  ctx.FsOps = {
    exists: (dir, n) => Promise.resolve(files.has(n)),
    list: () => Promise.resolve(Array.from(files.keys()).map((name) => ({ kind: 'file', name, modified: 0 }))),
    uniqueName: (dir, n) => Promise.resolve(n.replace(/\.hos$/, ' (2).hos'))
  };
  ctx.window = ctx;
  ctx.globalThis = ctx;
  ctx.parent = { postMessage() {} };
  ctx.OfficeNewDoc = {
    isNewDocLaunch: (s) => new URLSearchParams(String(s != null ? s : ctx.location.search).replace(/^\?/, '')).get('new') === '1'
  };
  vm.createContext(ctx);
  vm.runInContext(DOCNAME, ctx, { filename: 'office-docname.js' });
  vm.runInContext(NATIVE, ctx, { filename: 'office-native.js' });
  ctx.FsRef = {
    parse(h) {
      const q = new URLSearchParams(String(h || '').replace(/^#/, ''));
      const drive = q.get('drive') || '', name = q.get('file') || '';
      return drive && name ? { drive, path: q.get('path') || '', name } : null;
    },
    hash(r) {
      return 'drive=' + encodeURIComponent(r.drive) + (r.path ? '&path=' + encodeURIComponent(r.path) : '') + '&file=' + encodeURIComponent(r.name);
    },
    resolve() {
      return Promise.reject(Object.assign(new Error('missing'), { code: 'missing', userMessage: 'not found' }));
    }
  };
  let name = 'Sheet';
  const N = ctx.OfficeNative.create({
    ext: 'hos', fallback: 'Sheet',
    capture: () => ({ name, cells: [1] }),
    pack: (doc) => ({ name: doc.name, cells: doc.cells, created: doc.created || 1 }),
    parse: (t) => JSON.parse(t),
    apply: () => {},
    currentName: () => name,
    setName: (n) => { name = n; },
    clash: () => Promise.resolve(null)
  });
  return { N, name: () => name };
}

test('hashNamesFile is true only when the hash names a file', () => {
  assert.equal(bootNative(new Map()).N.hashNamesFile(), false);
  assert.equal(bootNative(new Map(), '', '#drive=local&file=Missing.hos').N.hashNamesFile(), true);
  assert.equal(bootNative(new Map(), '', '#drive=local&file=Book.xlsx').N.hashNamesFile(), true);
  assert.equal(bootNative(new Map(), '', '#new').N.hashNamesFile(), false);
});

test('OfficeNative.start: no hash still restores the newest file', async () => {
  const files = new Map([['Newest.hos', '{}']]);
  const a = bootNative(files);
  const names = [];
  a.N.openName = (n, o) => { names.push([n, !!(o && o.quiet)]); return Promise.resolve(true); };
  assert.equal(await a.N.start(), true);
  assert.deepEqual(names, [['Newest.hos', true]]);
});

test('OfficeNative.start: ?new=1 blanks and does not restore', async () => {
  const files = new Map([['Newest.hos', '{}']]);
  const a = bootNative(files, '?new=1');
  const names = [];
  a.N.openName = (n) => { names.push(n); return Promise.resolve(true); };
  assert.equal(await a.N.start(), false);
  assert.deepEqual(names, []);
  assert.equal(a.name(), 'Untitled 1');
});

test('OfficeNative.start: missing #drive=&file= does not restore newest', async () => {
  const files = new Map([['Newest.hos', '{}']]);
  const a = bootNative(files, '', '#drive=local&file=Missing.hos');
  const names = [];
  a.N.openName = (n) => { names.push(n); return Promise.resolve(true); };
  assert.equal(await a.N.start(), false);
  assert.deepEqual(names, []);
});

test('OfficeNative.start: a named .xlsx hash does not restore the newest .hos', async () => {
  const files = new Map([['Newest.hos', '{}']]);
  const a = bootNative(files, '', '#drive=local&file=Missing.xlsx');
  const names = [];
  a.N.openName = (n) => { names.push(n); return Promise.resolve(true); };
  assert.equal(await a.N.start(), false);
  assert.deepEqual(names, []);
});
