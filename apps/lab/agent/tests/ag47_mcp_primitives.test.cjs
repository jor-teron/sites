/* Agent — tests/ag47_mcp_primitives.test.cjs: Phase 2 MCP resources, prompts & image outputs.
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

function boot(fetchImpl) {
  const mem = {};
  const localStorage = {
    getItem(k) { return Object.prototype.hasOwnProperty.call(mem, k) ? mem[k] : null; },
    setItem(k, v) { mem[k] = String(v); }
  };
  const ctx = {
    HR: {}, localStorage, fetch: fetchImpl, AbortController, TextDecoder, TextEncoder, URL, console,
    setTimeout, clearTimeout, JSON, Math, Date, Object, Array, String, Number, Error, Promise, RegExp, parseInt, isNaN
  };
  vm.createContext(ctx);
  vm.runInContext(read('app/core/tools.js'), ctx, { filename: 'tools.js' });
  vm.runInContext(read('app/core/connectors.js'), ctx, { filename: 'connectors.js' });
  vm.runInContext(read('app/core/mcp_rpc.js'), ctx, { filename: 'mcp_rpc.js' });
  vm.runInContext(read('app/core/mcp.js'), ctx, { filename: 'mcp.js' });
  return ctx;
}

test('AG47 wiring, syntax, SW precache and readme', () => {
  for (const f of ['app/core/mcp.js', 'app/core/loop.js', 'app/gui/chat.js', 'app/gui/bubbles.js', 'app/gui/mcpset.js', 'app/gui/mcpattach.js', 'app/main.js', 'agent_sw.js'])
    execFileSync(process.execPath, ['--check', path.join(base, f)]);
  const html = read('agent.html'), sw = read('agent_sw.js');
  assert.match(html, /id="btnMcpCtx"/);
  assert.match(html, /id="mcpCtxRow"/);
  assert.match(html, /id="mcpCtxDlg"/);
  assert.ok(html.indexOf('src="app/gui/mcpattach.js"') < html.indexOf('src="app/main.js"'));
  assert.match(sw, /VER = 'agent-ag49'/);
  assert.match(sw, /AG47 Legacy: VER = 'agent-ag46'/);
  assert.match(sw, /app\/gui\/mcpattach\.js/);
  assert.match(read('agent_readme.md'), /## AG47 — MCP Resources/);
});

test('resources/list, prompts/list, readResource, getPrompt, read_resource tool, and image result extraction', async () => {
  const PNG_B64 = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';
  let sid = 0;
  function fetchImpl(url, opt) {
    const body = JSON.parse(opt.body);
    if (body.method === 'initialize') {
      sid++;
      return Promise.resolve(reply(200, {
        jsonrpc: '2.0', id: body.id,
        result: { protocolVersion: '2025-06-18', capabilities: { tools: {}, resources: {}, prompts: {} } }
      }, { 'content-type': 'application/json', 'mcp-session-id': 's-' + sid }));
    }
    if (body.method === 'notifications/initialized') return Promise.resolve(reply(202, ''));
    if (body.method === 'tools/list') {
      return Promise.resolve(reply(200, {
        jsonrpc: '2.0', id: body.id,
        result: { tools: [{ name: 'chart', description: 'Draw chart', inputSchema: { type: 'object' } }] }
      }, { 'content-type': 'application/json' }));
    }
    if (body.method === 'resources/list') {
      return Promise.resolve(reply(200, {
        jsonrpc: '2.0', id: body.id,
        result: { resources: [{ uri: 'file:///notes.md', name: 'notes.md', mimeType: 'text/markdown' }] }
      }, { 'content-type': 'application/json' }));
    }
    if (body.method === 'prompts/list') {
      return Promise.resolve(reply(200, {
        jsonrpc: '2.0', id: body.id,
        result: { prompts: [{ name: 'summarize', description: 'Summarize topic', arguments: [{ name: 'topic', required: true }] }] }
      }, { 'content-type': 'application/json' }));
    }
    if (body.method === 'resources/read') {
      return Promise.resolve(reply(200, {
        jsonrpc: '2.0', id: body.id,
        result: { contents: [{ uri: body.params.uri, text: 'Notes body', mimeType: 'text/markdown' }] }
      }, { 'content-type': 'application/json' }));
    }
    if (body.method === 'prompts/get') {
      return Promise.resolve(reply(200, {
        jsonrpc: '2.0', id: body.id,
        result: {
          description: 'Summarize',
          messages: [{ role: 'user', content: { type: 'text', text: 'Summarize: ' + body.params.arguments.topic } }]
        }
      }, { 'content-type': 'application/json' }));
    }
    if (body.method === 'tools/call' && body.params.name === 'chart') {
      return Promise.resolve(reply(200, {
        jsonrpc: '2.0', id: body.id,
        result: {
          content: [
            { type: 'text', text: 'Chart ready' },
            { type: 'image', mimeType: 'image/png', data: PNG_B64 },
            { type: 'image', mimeType: 'image/svg+xml', data: 'PHN2Zz48L3N2Zz4=' }
          ]
        }
      }, { 'content-type': 'application/json' }));
    }
    return Promise.resolve(reply(500, { error: 'unexpected' }));
  }

  const ctx = boot(fetchImpl);
  const id = ctx.HR.mcp.upsert({ name: 'Docs', url: 'https://docs.example/mcp', mode: 'readonly', on: true });
  const rows = await ctx.HR.mcp.sync();
  assert.equal(rows[0].resources.length, 1);
  assert.equal(rows[0].prompts.length, 1);
  assert.equal(ctx.HR.mcp.resources()[0].uri, 'file:///notes.md');
  assert.equal(ctx.HR.mcp.prompts()[0].name, 'summarize');

  // Auto-registered read_resource tool works and is auto-approved in readonly mode
  assert.ok(ctx.HR.tools.schemas().some(s => s.function.name === 'docs__read_resource'));
  let asked = 0;
  const resText = await ctx.HR.tools.run('docs__read_resource', { uri: 'file:///notes.md' }, { approve() { asked++; return false; } });
  assert.equal(asked, 0);
  assert.equal(resText, 'Notes body');

  const directRes = await ctx.HR.mcp.readResource(id, 'file:///notes.md');
  assert.equal(directRes.text, 'Notes body');

  const promptOut = await ctx.HR.mcp.getPrompt(id, 'summarize', { topic: 'MCP' });
  assert.equal(promptOut.text, 'Summarize: MCP');

  // Image extraction accepts safe PNG and skips SVG
  const media = [];
  const callOut = await ctx.HR.tools.run('docs__chart', {}, {
    approve() { return true; },
    media(imgs) { media.push(...imgs); }
  });
  assert.match(callOut, /Chart ready/);
  assert.equal(media.length, 1);
  assert.equal(media[0].mimeType, 'image/png');
  assert.equal(media[0].data, PNG_B64);
});
