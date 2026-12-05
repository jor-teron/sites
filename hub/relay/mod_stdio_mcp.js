/* RL1 optional stdio MCP bridge: POST /stdio-mcp/<name>.
 * Bridges Streamable HTTP JSON-RPC 2.0 requests to explicitly allowlisted local stdio MCP processes.
 * Fail closed: empty STDIO_MCP_SERVERS rejects all requests; shell execution is always off. */
'use strict';
const { spawn } = require('node:child_process');
const SLUG_RE = /^[a-zA-Z0-9_-]{1,40}$/;

function parseSlug(pathname) {
  const cleaned = String(pathname || '/').replace(/\/+$/, '') || '/';
  const m = cleaned.match(/^\/stdio-mcp\/([^/]+)$/);
  if (!m) return null;
  try {
    const s = decodeURIComponent(m[1]);
    return SLUG_RE.test(s) ? s : null;
  } catch { return null; }
}

function createStdioMcpModule() {
  const sessions = new Map();
  let cfg = null;

  function drop(slug) {
    const entry = sessions.get(slug);
    if (!entry) return;
    sessions.delete(slug);
    if (entry.idleTimer) clearTimeout(entry.idleTimer);
    for (const [, w] of entry.pending) {
      clearTimeout(w.timer);
      w.reject(new Error('MCP process closed'));
    }
    entry.pending.clear();
    try { entry.proc.kill('SIGTERM'); } catch { /* ok */ }
  }

  function touch(entry) {
    if (entry.idleTimer) clearTimeout(entry.idleTimer);
    const ms = (cfg && cfg.IDLE_TIMEOUT_MS) || 300000;
    entry.idleTimer = setTimeout(() => drop(entry.slug), ms);
    if (entry.idleTimer.unref) entry.idleTimer.unref();
  }

  function ensureProc(slug, spec) {
    const cur = sessions.get(slug);
    if (cur && cur.proc && cur.proc.exitCode === null && !cur.proc.killed) {
      touch(cur);
      return cur;
    }
    if (cur) drop(slug);
    const proc = spawn(spec.command, Array.isArray(spec.args) ? spec.args : [], {
      cwd: spec.cwd || process.cwd(),
      env: spec.env ? { ...process.env, ...spec.env } : process.env,
      stdio: ['pipe', 'pipe', 'pipe'],
      shell: false,
      windowsHide: true
    });
    const entry = { slug, proc, buf: '', pending: new Map(), idleTimer: null, sid: slug + '-' + Date.now().toString(36) };
    sessions.set(slug, entry);
    touch(entry);

    proc.stdout.setEncoding('utf8');
    proc.stdout.on('data', chunk => {
      entry.buf += chunk;
      let nl;
      while ((nl = entry.buf.indexOf('\n')) >= 0) {
        const line = entry.buf.slice(0, nl).trim();
        entry.buf = entry.buf.slice(nl + 1);
        if (!line) continue;
        let msg;
        try { msg = JSON.parse(line); } catch { continue; }
        if (msg && msg.id != null) {
          const wait = entry.pending.get(String(msg.id));
          if (wait) {
            entry.pending.delete(String(msg.id));
            clearTimeout(wait.timer);
            wait.resolve(msg);
          }
        }
      }
    });
    proc.on('error', () => drop(slug));
    proc.on('close', () => drop(slug));
    return entry;
  }

  function sendRpc(entry, msg, timeoutMs) {
    return new Promise((resolve, reject) => {
      if (msg.id == null) {
        try { entry.proc.stdin.write(JSON.stringify(msg) + '\n'); resolve(null); }
        catch (err) { reject(err); }
        return;
      }
      const key = String(msg.id);
      if (entry.pending.size >= ((cfg && cfg.RPC_MAX_PENDING) || 128)) {
        reject(new Error('Too many pending MCP requests'));
        return;
      }
      const timer = setTimeout(() => {
        entry.pending.delete(key);
        reject(new Error('MCP request timed out'));
      }, timeoutMs);
      if (timer.unref) timer.unref();
      entry.pending.set(key, { resolve, reject, timer });
      try { entry.proc.stdin.write(JSON.stringify(msg) + '\n'); }
      catch (err) {
        entry.pending.delete(key);
        clearTimeout(timer);
        reject(err);
      }
    });
  }

  return {
    name: 'stdio_mcp',
    register(api) {
      cfg = api.cfg;
      api.addHttpRoute(
        pathname => parseSlug(pathname) !== null,
        async ctx => {
          const reply = (status, value, sid) => {
            if (sid) ctx.res.setHeader('Mcp-Session-Id', sid);
            ctx.send(ctx.req, ctx.res, status, value == null ? '' : JSON.stringify(value), null, ctx.origin);
          };
          if (ctx.method !== 'POST') { reply(405, { error: 'use POST /stdio-mcp/<name>' }); return; }
          const slug = parseSlug(ctx.pathname);
          const map = (api.cfg && api.cfg.STDIO_MCP_SERVERS) || {};
          const spec = slug && Object.prototype.hasOwnProperty.call(map, slug) ? map[slug] : null;
          if (!spec || !spec.command) { reply(404, { error: 'Stdio MCP server not configured' }); return; }
          const raw = await api.readBody(ctx.req, api.cfg.MAX_BODY);
          let msg;
          try { msg = JSON.parse(raw.toString('utf8')); } catch { reply(400, { error: 'invalid JSON' }); return; }
          if (!msg || typeof msg !== 'object' || Array.isArray(msg) || typeof msg.method !== 'string') {
            reply(400, { error: 'expected JSON-RPC 2.0 object' }); return;
          }
          try {
            const entry = ensureProc(slug, spec);
            const res = await sendRpc(entry, msg, (api.cfg && api.cfg.RPC_TIMEOUT_MS) || 60000);
            if (res === null) { reply(202, null, entry.sid); return; }
            reply(200, res, entry.sid);
          } catch (err) {
            reply(502, { jsonrpc: '2.0', id: msg.id ?? null, error: { code: -32000, message: err && err.message ? err.message : 'Stdio MCP error' } });
          }
        }
      );
    },
    shutdown() {
      for (const slug of [...sessions.keys()]) drop(slug);
    }
  };
}

module.exports = { createStdioMcpModule, parseSlug };
