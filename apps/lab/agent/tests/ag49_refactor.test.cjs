/* Agent — tests/ag49_refactor.test.cjs: AG49 MCP & connector module split checks.
   Node only: verifies syntax, script load order, SW precache, line budgets, and no stdio/socket in mcp_rpc/mcp. */
const test = require('node:test'), assert = require('node:assert'), fs = require('fs'), path = require('path');
const { execFileSync } = require('node:child_process');
const base = path.join(__dirname, '..');
const read = f => fs.readFileSync(path.join(base, f), 'utf8');
const lines = f => read(f).split(/\r?\n/).length;

test('AG49 refactored modules pass syntax, wiring, SW precache, and size checks', () => {
  const files = ['app/core/mcp_rpc.js', 'app/core/mcp.js', 'app/gui/mcpdlg.js', 'app/gui/hubconnset.js', 'app/gui/mcpset.js', 'agent_sw.js'];
  for (const f of files) execFileSync(process.execPath, ['--check', path.join(base, f)]);

  const html = read('agent.html'), sw = read('agent_sw.js');
  assert.ok(html.indexOf('src="app/core/mcp_rpc.js"') < html.indexOf('src="app/core/mcp.js"'));
  assert.ok(html.indexOf('src="app/gui/mcpdlg.js"') < html.indexOf('src="app/gui/mcpset.js"'));
  assert.ok(html.indexOf('src="app/gui/hubconnset.js"') < html.indexOf('src="app/gui/mcpset.js"'));

  assert.match(sw, /VER = 'agent-ag50'/);
  assert.match(sw, /AG50 Legacy: VER = 'agent-ag49'/);
  assert.match(sw, /AG49 Legacy: VER = 'agent-ag48'/);
  assert.match(sw, /app\/core\/mcp_rpc\.js/);
  assert.match(sw, /app\/gui\/mcpdlg\.js/);
  assert.match(sw, /app\/gui\/hubconnset\.js/);
  assert.match(read('agent_readme.md'), /## AG49 — MCP & Connector Module Refactoring/);

  // Line-count guardrails after split
  assert.ok(lines('app/core/mcp.js') < 500, 'mcp.js lines: ' + lines('app/core/mcp.js'));
  assert.ok(lines('app/core/mcp_rpc.js') < 280, 'mcp_rpc.js lines: ' + lines('app/core/mcp_rpc.js'));
  assert.ok(lines('app/gui/mcpset.js') < 160, 'mcpset.js lines: ' + lines('app/gui/mcpset.js'));
  assert.ok(lines('app/gui/mcpdlg.js') < 180, 'mcpdlg.js lines: ' + lines('app/gui/mcpdlg.js'));
  assert.ok(lines('app/gui/hubconnset.js') < 80, 'hubconnset.js lines: ' + lines('app/gui/hubconnset.js'));

  // Preserve AG44 no-stdio/socket invariant across both core MCP files
  for (const f of ['app/core/mcp_rpc.js', 'app/core/mcp.js']) {
    const live = read(f).replace(/\/\*[\s\S]*?\*\//g, '').split('\n').filter(l => !/^\s*\/\//.test(l)).join('\n');
    assert.equal(/child_process|stdio|WebSocket|new Worker/.test(live), false, f);
  }
});
