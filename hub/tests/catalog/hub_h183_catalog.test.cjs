// H183: Hub catalog / appindex regen (Lab & Scan Report + Photo Collage).
// Offline Node checks only (no browser, no network). Run: node --test hub/tests/catalog/hub_h183_catalog.test.cjs
// (before H185) Offline Node checks only (no browser, no network). Run: node --test hub/tests/hub_h183_catalog.test.cjs
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

// const ROOT = path.join(__dirname, '..', '..');  (before H185)
const { ROOT } = require('../_paths.cjs');

function load(rel) {
  const ctx = { window: {} };
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(path.join(ROOT, rel), 'utf8'), ctx);
  return ctx.window;
}

const APPS = [
  {
    id: 'lab-report',
    catalogCat: 'Learn',
    name: 'Lab & Scan Report',
    csvPath: 'lab-report/',
    entry: 'apps/learn/lab-report/',
    icon: 'apps/learn/lab-report/lab-report_icon.png',
    category: 'Learn'
  },
  {
    id: 'photo-collage',
    catalogCat: 'Media',
    name: 'Photo Collage',
    csvPath: 'photo-collage/',
    entry: 'apps/media/photo-collage/',
    icon: 'apps/media/photo-collage/photo-collage_icon.png',
    category: 'Media'
  }
];

test('H183: catalog includes Lab & Scan Report and Photo Collage', () => {
  const cat = load('hub/core/hub_catalog.js').SITES_CSV;
  APPS.forEach((app) => {
    const csv = cat && cat[app.catalogCat];
    assert.equal(typeof csv, 'string', app.catalogCat + ' catalog CSV');
    const re = new RegExp('^' + app.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\s*,', 'm');
    const line = String(csv).split(/\r?\n/).find((l) => re.test(l));
    assert.ok(line, app.catalogCat + ' catalog must have a ' + app.name + ' row');
    const cells = line.split(',').map((c) => c.trim());
    assert.equal(cells[1], app.csvPath, app.id + ' catalog path');
  });
  assert.equal(String(cat.Learn).includes('Lab & Scan Explainer'), false, 'stale Explainer name must be gone');
  assert.equal(String(cat.Learn).includes('lab-tests/'), false, 'stale lab-tests/ path must be gone');
});

test('H183: appindex includes lab-report and photo-collage', () => {
  const idx = load('hub/core/hub_appindex.js').HUB_APP_INDEX;
  APPS.forEach((app) => {
    const row = idx && idx[app.id];
    assert.ok(Array.isArray(row), 'HUB_APP_INDEX.' + app.id + ' must exist');
    assert.equal(row[0], app.category);
    assert.equal(row[1], app.entry);
    assert.equal(row[2], app.name);
    assert.equal(row[3], app.icon);
    assert.equal(row[4], 0);
  });
  assert.equal(idx['lab-tests'], undefined, 'old lab-tests id must stay absent');
});
