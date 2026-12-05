/* Agent — tests/ag46_connectors.test.cjs: Phase 1 MCP connectors, headers, per-tool controls, session recovery & prompt summary.
   Node only: mocked fetch, no browser, no network, no paid API. */
const test = require('node:test'), assert = require('node:assert'), fs = require('fs'), path = require('path'), vm = require('vm');
const { execFileSync } = require('node:child_process');
const base = path.join(__dirname, '..');
const read = f => fs.readFileSync(path.join(base, f), 'utf8');

function reply(status, body, headers) {
  const h = {};
  Object.keys(headers || {}).forEach(k => { h[k.toLowerCase()] = headers[k]; });
  const text = typeof body === 'string' ? body : JSON.stringify(body);
  return {
    ok: status >= 200 && status < 300,
    status: status,
    headers: { get(name) { return h[String(name).toLowerCase()] || ''; } },
    text: async () => text
  };
}

function boot(fetchImpl, extra) {
  const mem = Object.assign({}, extra || {});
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
    localStorage, fetch: fetchImpl, AbortController, TextDecoder, TextEncoder, URL, console,
    setTimeout, clearTimeout, JSON, Math, Date, Object, Array, String, Number, Error, Promise, RegExp, parseInt, isNaN
  };
  vm.createContext(ctx);
  vm.runInContext(read('app/core/tools.js'), ctx, { filename: 'tools.js' });
  vm.runInContext(read('app/core/connectors.js'), ctx, { filename: 'connectors.js' });
  vm.runInContext(read('app/core/mcp_rpc.js'), ctx, { filename: 'mcp_rpc.js' });
  vm.runInContext(read('app/core/mcp.js'), ctx, { filename: 'mcp.js' });
  vm.runInContext(read('app/core/prompt.js'), ctx, { filename: 'prompt.js' });
  ctx.mem = mem;
  return ctx;
}

test('AG46 files pass syntax checks and agent.html / agent_sw.js wire connectors.js', () => {
  for (const f of ['app/core/connectors.js', 'app/core/mcp.js', 'app/gui/mcpset.js', 'app/core/prompt.js', 'app/gui/approve.js', 'agent_sw.js'])
    execFileSync(process.execPath, ['--check', path.join(base, f)]);
  const html = read('agent.html'), sw = read('agent_sw.js');
  assert.ok(html.indexOf('src="app/core/tools.js"') < html.indexOf('src="app/core/connectors.js"'));
  assert.ok(html.indexOf('src="app/core/connectors.js"') < html.indexOf('src="app/core/mcp.js"'));
  assert.match(html, /id="mcpPreset"/);
  assert.match(html, /id="mcpPin"/);
  assert.match(html, /id="mcpMode"/);
  assert.match(html, /id="mcpHeaders"/);
  assert.match(sw, /VER = 'agent-ag50'/);
  assert.match(sw, /AG46 Legacy: VER = 'agent-ag45'/);
  assert.match(sw, /app\/core\/connectors\.js/);
  assert.match(read('agent_readme.md'), /## AG46 — Connectors/);
});

test('connector presets build PIN URLs and sanitize custom headers', () => {
  const ctx = boot(async () => { throw new Error('unused'); });
  const c = ctx.HR.connectors;
  assert.ok(c.list().length >= 6);
  const hf = c.get('huggingface');
  assert.equal(hf.defaultName, 'Hugging Face');
  assert.equal(hf.defaultUrl, 'https://hf.co/mcp');
  assert.equal(c.buildUrl('huggingface', hf.defaultUrl, '').url, 'https://hf.co/mcp');

  const web = c.buildUrl('web_mcp', 'https://debian.tail94ffdb.ts.net/mcp/', '42ab');
  assert.equal(web.error, '');
  assert.equal(web.url, 'https://debian.tail94ffdb.ts.net/mcp/42ab');
  assert.equal(web.baseUrl, 'https://debian.tail94ffdb.ts.net');
  assert.equal(web.pin, '42ab');

  const missingPin = c.buildUrl('hub_relay', 'http://127.0.0.1:8787', '');
  assert.match(missingPin.error, /PIN/);

  const hdrs = c.normalizeHeaders([
    'X-API-Key: secret-1',
    'Content-Type: text/plain',
    'Accept: text/html',
    'Mcp-Session-Id: fake',
    'Bad Header Name: nope',
    'x-api-key: secret-2'
  ].join('\n'));
  const crlf = c.normalizeHeaders({ 'X-Custom': 'ok\r\nInjected: bad', 'Content-Type': 'text/plain' });
  assert.deepEqual(hdrs, { 'x-api-key': 'secret-2' });
  assert.deepEqual(crlf, { 'X-Custom': 'ok Injected: bad' });
  assert.match(c.formatHeaders(hdrs), /x-api-key: secret-2/);
});

test('custom headers, per-tool enable/approval, readonly mode, session recovery, and prompt summary', async () => {
  const calls = [];
  let sidCounter = 0;
  function fetchImpl(url, opt) {
    if (!opt || !opt.body) return Promise.resolve(reply(404, ''));
    const body = JSON.parse(opt.body);
    calls.push({ url: String(url), headers: Object.assign({}, opt.headers), body: body });
    if (body.method === 'initialize') {
      sidCounter++;
      return Promise.resolve(reply(200, {
        jsonrpc: '2.0', id: body.id,
        result: { protocolVersion: '2025-06-18', capabilities: { tools: {} }, serverInfo: { name: 'relay', version: '1' } }
      }, { 'content-type': 'application/json', 'mcp-session-id': 'sess-' + sidCounter }));
    }
    if (body.method === 'notifications/initialized') return Promise.resolve(reply(202, ''));
    if (body.method === 'tools/list') {
      return Promise.resolve(reply(200, {
        jsonrpc: '2.0', id: body.id,
        result: {
          tools: [
            { name: 'list_dir', description: 'List files', annotations: { readOnlyHint: true }, inputSchema: { type: 'object' } },
            { name: 'write_file', description: 'Write file', annotations: { readOnlyHint: false }, inputSchema: { type: 'object' } },
            { name: 'delete_path', description: 'Delete file', inputSchema: { type: 'object' } }
          ]
        }
      }, { 'content-type': 'application/json' }));
    }
    if (body.method === 'tools/call') {
      if (body.params.name === 'list_dir' && opt.headers['Mcp-Session-Id'] === 'sess-1') {
        return Promise.resolve(reply(404, { error: 'Unknown session' }, { 'content-type': 'application/json' }));
      }
      return Promise.resolve(reply(200, {
        jsonrpc: '2.0', id: body.id,
        result: { content: [{ type: 'text', text: body.params.name + '@' + opt.headers['Mcp-Session-Id'] }] }
      }, { 'content-type': 'application/json' }));
    }
    return Promise.resolve(reply(500, { error: 'unexpected' }));
  }

  const ctx = boot(fetchImpl);
  const id = ctx.HR.mcp.upsert({
    name: 'Hub Relay',
    preset: 'hub_relay',
    url: 'http://127.0.0.1:8787/mcp/1234',
    pin: '1234',
    headers: { 'X-Relay-Token': 'tok-99', 'Content-Type': 'text/plain' },
    mode: 'readonly',
    disabledTools: ['delete_path'],
    toolAllow: { write_file: 'always' },
    on: true
  });

  const rows = await ctx.HR.mcp.sync();
  assert.equal(rows.length, 1);
  assert.equal(rows[0].state, 'ok');
  assert.equal(rows[0].hasHeaders, true);
  assert.deepEqual(rows[0].headerNames, ['X-Relay-Token']);
  assert.equal(rows[0].key, undefined);
  assert.equal(rows[0].pin, undefined);
  assert.equal(rows[0].headers, undefined);

  // delete_path is disabled -> absent from schemas
  const names = ctx.HR.tools.schemas().map(s => s.function.name).sort();
  assert.deepEqual(names, ['hub_relay__list_dir', 'hub_relay__write_file']);

  // Custom header was sent, Content-Type stayed application/json
  assert.equal(calls[0].headers['X-Relay-Token'], 'tok-99');
  assert.equal(calls[0].headers['Content-Type'], 'application/json');

  // Prompt settings mentions connected connector without leaking URL/token/PIN
  const settingsPrompt = await ctx.HR.prompt.settings();
  assert.match(settingsPrompt, /Connected MCP \/ Connectors: Hub Relay \(2 tools, auto read-only\)\./);
  assert.equal(settingsPrompt.indexOf('tok-99'), -1);
  assert.equal(settingsPrompt.indexOf('1234'), -1);

  // readOnly tool auto-approved + 404 expired session recovers via single re-handshake
  let asked = 0;
  const outRead = await ctx.HR.tools.run('hub_relay__list_dir', {}, { approve() { asked++; return false; } });
  assert.equal(asked, 0);
  assert.equal(outRead, 'list_dir@sess-2');

  // write_file overridden to 'always' -> skips approve card; switching to 'ask' prompts
  const outWrite = await ctx.HR.tools.run('hub_relay__write_file', {}, { approve() { asked++; return false; } });
  assert.equal(asked, 0);
  assert.equal(outWrite, 'write_file@sess-2');

  ctx.HR.mcp.setToolApproval(id, 'write_file', 'ask');
  const seen = [];
  const denied = await ctx.HR.tools.run('hub_relay__write_file', {}, {
    approve(info) { seen.push(info); return false; }
  });
  assert.equal(denied, 'User denied');
  assert.equal(seen.length, 1);
  assert.equal(seen[0].readOnly, false);

  // Re-enabling delete_path registers it without needing a network sync
  ctx.HR.mcp.setToolEnabled(id, 'delete_path', true);
  assert.ok(ctx.HR.tools.schemas().some(s => s.function.name === 'hub_relay__delete_path'));
});
