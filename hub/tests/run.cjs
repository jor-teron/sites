'use strict';
// H185: run Hub tests by group from the repo root.
//   node hub/tests/run.cjs           every group, with a pass/fail count per group and a total
//   node hub/tests/run.cjs lock      one group
// Also: node --test 'hub/tests/**/*.test.cjs'  (Node 24: a bare directory arg is not walked).
// (before H185) node --test hub/tests/*.test.cjs
const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const { ROOT } = require('./_paths.cjs');

const GROUPS = ['boot', 'lock', 'search', 'look', 'catalog', 'api', 'misc'];
const TESTS_DIR = path.join(ROOT, 'hub', 'tests');

function usage(msg) {
  if (msg) console.error(msg);
  console.error('Usage: node hub/tests/run.cjs [group]');
  console.error('Groups: ' + GROUPS.join(', '));
  process.exit(msg ? 1 : 0);
}

const arg = process.argv[2];
if (arg === '-h' || arg === '--help') usage();
if (arg && !GROUPS.includes(arg)) usage('Unknown group: ' + arg);

const groups = arg ? [arg] : GROUPS;

function parseCounts(text) {
  const pick = (name) => {
    const re = new RegExp('(?:ℹ|info)\\s+' + name + '\\s+(\\d+)');
    const m = text.match(re);
    return m ? Number(m[1]) : null;
  };
  return { tests: pick('tests'), pass: pick('pass'), fail: pick('fail') };
}

let totalPass = 0, totalFail = 0, totalTests = 0, failed = false;

for (const g of groups) {
  const dir = path.join(TESTS_DIR, g);
  if (!fs.existsSync(dir)) {
    console.error('Missing group folder: ' + dir);
    process.exit(1);
  }
  // Node 24 treats a bare directory argument as a module, not a tree to walk
  // (the same as `node --test hub/tests/` on main before H185). Pass a glob.
  const pattern = path.join('hub', 'tests', g, '*.test.cjs');
  const r = spawnSync(process.execPath, ['--test', pattern], {
    cwd: ROOT,
    encoding: 'utf8',
    maxBuffer: 10 * 1024 * 1024,
  });
  const out = (r.stdout || '') + (r.stderr || '');
  process.stdout.write(out);
  const c = parseCounts(out);
  const pass = c.pass ?? 0;
  const fail = c.fail ?? (r.status === 0 ? 0 : 1);
  const tests = c.tests ?? (pass + fail);
  totalPass += pass;
  totalFail += fail;
  totalTests += tests;
  if (r.status !== 0) failed = true;
  console.log('-- group ' + g + ': ' + pass + ' pass, ' + fail + ' fail (' + tests + ' tests)');
}

console.log('-- total: ' + totalPass + ' pass, ' + totalFail + ' fail (' + totalTests + ' tests)');
process.exit(failed || totalFail > 0 ? 1 : 0);
