/* Agent — tests/ag48_hub_connectors.test.cjs: Phase 3 Hub-native connectors & Local Stdio Bridge preset.
   Node only: mocked OPFS & fetch, no browser, no network, no paid API. */
const test = require('node:test'), assert = require('node:assert'), fs = require('fs'), path = require('path'), vm = require('vm');
const { execFileSync } = require('node:child_process');
const base = path.join(__dirname, '..');
const read = f => fs.readFileSync(path.join(base, f), 'utf8');

function mockOpfsRoot() {
  const files = new Map([['notes/todo.txt', 'buy milk']]);
  function makeDir(prefix) {
    return {
      async *values() {
        const seenDirs = new Set();
        for (const k of files.keys()) {
          if (prefix && !k.startsWith(prefix + '/')) continue;
          const rest = prefix ? k.slice(prefix.length + 1) : k;
          if (!rest) continue;
          const slash = rest.indexOf('/');
          if (slash >= 0) {
            const sub = rest.slice(0, slash);
            if (!seenDirs.has(sub)) { seenDirs.add(sub); yield { kind: 'directory', name: sub }; }
          } else {
            yield { kind: 'file', name: rest };
          }
        }
      },
      async getDirectoryHandle(name) {
        return makeDir(prefix ? prefix + '/' + name : name);
      },
      async getFileHandle(name, opt) {
        const full = prefix ? prefix + '/' + name : name;
        if (!files.has(full) && !(opt && opt.create)) throw new Error('File not found: ' + full);
        return {
          async getFile() { return { async text() { return files.get(full) || ''; } }; },
          async createWritable() {
            let buf = '';
            return { async write(c) { buf = String(c); }, async close() { files.set(full, buf); } };
          }
        };
      }
    };
  }
  return { root: makeDir(''), files };
}

function boot(fetchImpl) {
  const mem = {};
  const opfs = mockOpfsRoot();
  const localStorage = {
    getItem(k) { return Object.prototype.hasOwnProperty.call(mem, k) ? mem[k] : null; },
    setItem(k, v) { mem[k] = String(v); }
  };
  const ctx = {
    HR: {
      set: { get(k) { return mem['set.' + k] || 'on'; } },
      perms: { allowed() { return true; }, auto() { return false; }, memory() { return false; } },
      fs: { ready() { return false; } },
      promptFiles: {
        'prompt_settings.txt': '## Current settings',
        'prompt_files.txt': '@@no_folder\nNo folder.',
        'prompt_memory.txt': '@@off\nMemory off.'
      }
    },
    window: { top: null },
    navigator: { storage: { async getDirectory() { return opfs.root; } } },
    localStorage, fetch: fetchImpl, AbortController, TextDecoder, TextEncoder, URL, atob: s => Buffer.from(s, 'base64').toString('binary'), console,
    setTimeout, clearTimeout, JSON, Math, Date, Object, Array, String, Number, Error, Promise, RegExp, Uint8Array, parseInt, isNaN
  };
  vm.createContext(ctx);
  vm.runInContext(read('app/core/tools.js'), ctx, { filename: 'tools.js' });
  vm.runInContext(read('app/core/connectors.js'), ctx, { filename: 'connectors.js' });
  vm.runInContext(read('app/core/hubconn.js'), ctx, { filename: 'hubconn.js' });
  vm.runInContext(read('app/core/prompt.js'), ctx, { filename: 'prompt.js' });
  ctx.opfs = opfs;
  return ctx;
}

test('AG48 files, SW precache, readme, and local_stdio preset URL building', () => {
  for (const f of ['app/core/connectors.js', 'app/core/hubconn.js', 'app/core/prompt.js', 'app/gui/mcpset.js', 'app/main.js', 'agent_sw.js'])
    execFileSync(process.execPath, ['--check', path.join(base, f)]);
  const html = read('agent.html'), sw = read('agent_sw.js');
  assert.ok(html.indexOf('src="app/core/connectors.js"') < html.indexOf('src="app/core/hubconn.js"'));
  assert.match(html, /id="hcLocalOpfs"/);
  assert.match(html, /id="hcRelayFetch"/);
  assert.match(sw, /VER = 'agent-ag49'/);
  assert.match(sw, /AG48 Legacy: VER = 'agent-ag47'/);
  assert.match(sw, /app\/core\/hubconn\.js/);
  assert.match(read('agent_readme.md'), /## AG48 — Hub-Native Connectors/);

  const ctx = boot(async () => { throw new Error('unused'); });
  const stdio = ctx.HR.connectors.buildUrl('local_stdio', 'http://127.0.0.1:8787', 'fs');
  assert.equal(stdio.error, '');
  assert.equal(stdio.url, 'http://127.0.0.1:8787/stdio-mcp/fs');
});

test('Hub Local OPFS and Hub Relay Fetch tools stay off by default and enforce approval/path guards', async () => {
  const fetchCalls = [];
  function fetchImpl(url, opt) {
    if (!opt || !opt.body) return Promise.resolve({ ok: false, status: 404, text: async () => '' });
    fetchCalls.push({ url: String(url), headers: opt.headers, body: JSON.parse(opt.body) });
    return Promise.resolve({
      ok: true,
      status: 200,
      json: async () => ({ status: 200, bodyBase64: Buffer.from('hello from relay', 'utf8').toString('base64') })
    });
  }

  const ctx = boot(fetchImpl);
  ctx.HR.hubConn.init();
  assert.deepEqual(ctx.HR.tools.schemas(), []);

  ctx.HR.hubConn.save({ localOpfs: true, localWrite: true, relayFetch: true, relayUrl: 'http://127.0.0.1:8787', relayToken: 'rel-tok' });
  const names = ctx.HR.tools.schemas().map(s => s.function.name).sort();
  assert.deepEqual(names, ['hub_local__list_dir', 'hub_local__read_file', 'hub_local__write_file', 'hub_relay__fetch']);

  const dir = await ctx.HR.tools.run('hub_local__list_dir', { path: 'notes' }, {});
  assert.match(dir, /todo\.txt/);
  const readOut = await ctx.HR.tools.run('hub_local__read_file', { path: 'notes/todo.txt' }, {});
  assert.equal(readOut, 'buy milk');
  await assert.rejects(() => ctx.HR.tools.run('hub_local__read_file', { path: '../secret' }, {}), /Invalid|not allowed/);

  const denied = await ctx.HR.tools.run('hub_local__write_file', { path: 'notes/new.txt', content: 'abc' }, { approve: () => false });
  assert.equal(denied, 'User denied');
  assert.equal(ctx.opfs.files.has('notes/new.txt'), false);

  const written = await ctx.HR.tools.run('hub_local__write_file', { path: 'notes/new.txt', content: 'abc' }, { approve: () => true });
  assert.match(written, /Wrote notes\/new\.txt/);
  assert.equal(ctx.opfs.files.get('notes/new.txt'), 'abc');

  const fetched = await ctx.HR.tools.run('hub_relay__fetch', { url: 'https://example.com/page' }, {});
  assert.match(fetched, /HTTP 200 https:\/\/example\.com\/page/);
  assert.match(fetched, /hello from relay/);
  assert.equal(fetchCalls[0].headers['X-Relay-Token'], 'rel-tok');

  const promptSettings = await ctx.HR.prompt.settings();
  assert.match(promptSettings, /Built-in Hub Connectors: Hub Local OPFS \(read\/write, writes ask\); Hub Relay Fetch\./);
});
