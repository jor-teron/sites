/* RL1 stdio_mcp bridge tests: spawns a tiny Node mock stdio MCP server (no network, no npm). */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { startServer } = require('../hub-relay.js');
const { request } = require('./helpers.cjs');

const MOCK_SERVER = `
const rl = require('readline').createInterface({ input: process.stdin });
rl.on('line', line => {
  if (!line.trim()) return;
  const msg = JSON.parse(line);
  if (msg.id == null) return;
  if (msg.method === 'initialize') {
    process.stdout.write(JSON.stringify({
      jsonrpc: '2.0', id: msg.id,
      result: { protocolVersion: '2025-06-18', capabilities: { tools: {} }, serverInfo: { name: 'mock-stdio', version: '1.0' } }
    }) + '\\n');
    return;
  }
  if (msg.method === 'tools/list') {
    process.stdout.write(JSON.stringify({
      jsonrpc: '2.0', id: msg.id,
      result: { tools: [{ name: 'echo', description: 'Echo text', inputSchema: { type: 'object', properties: { text: { type: 'string' } } } }] }
    }) + '\\n');
    return;
  }
  if (msg.method === 'tools/call') {
    process.stdout.write(JSON.stringify({
      jsonrpc: '2.0', id: msg.id,
      result: { content: [{ type: 'text', text: 'stdio:' + (msg.params && msg.params.arguments && msg.params.arguments.text || '') }] }
    }) + '\\n');
  }
});
`;

test('stdio_mcp denies unconfigured slugs and bridges allowlisted stdio MCP servers', async t => {
  const started = await startServer({
    PORT: 0,
    WS_PING_MS: 0,
    MODULES: ['stdio_mcp'],
    STDIO_MCP_SERVERS: {
      demo: { command: process.execPath, args: ['-e', MOCK_SERVER] }
    }
  });
  t.after(() => started.close());

  const missing = await request(started.port, '/stdio-mcp/unknown', {
    method: 'POST',
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'initialize', params: {} })
  });
  assert.equal(missing.status, 404);

  const init = await request(started.port, '/stdio-mcp/demo', {
    method: 'POST',
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18' } })
  });
  assert.equal(init.status, 200);
  assert.ok(init.headers['mcp-session-id']);
  assert.equal(JSON.parse(init.text).result.serverInfo.name, 'mock-stdio');

  const note = await request(started.port, '/stdio-mcp/demo', {
    method: 'POST',
    body: JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' })
  });
  assert.equal(note.status, 202);

  const call = await request(started.port, '/stdio-mcp/demo', {
    method: 'POST',
    body: JSON.stringify({ jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: 'echo', arguments: { text: 'hi' } } })
  });
  assert.equal(call.status, 200);
  assert.equal(JSON.parse(call.text).result.content[0].text, 'stdio:hi');
});
