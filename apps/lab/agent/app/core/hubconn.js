/* Agent — app/core/hubconn.js: Built-in Hub-native connectors (AG48). HR.hubConn.
   Opt-in connectors (off by default, saved in localStorage 'agent.hubconn'):
   1) Hub Local (OPFS / FsDrives 'local'): hub_local__list_dir, hub_local__read_file, hub_local__write_file (writes ask).
   2) Hub Relay Fetch (RL1 POST /fetch): hub_relay__fetch (CORS-free fetch via user's RL1 relay, optional X-Relay-Token). */
HR.hubConn = (function () {
  var KEY = 'agent.hubconn', CAP = 20000, FETCH_CAP = 8000, registered = false;
  var DEF = { localOpfs: false, localWrite: false, relayFetch: false, relayUrl: 'http://127.0.0.1:8787', relayToken: '' };

  function load() {
    var raw = null;
    try { raw = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch (e) { raw = null; }
    var cfg = Object.assign({}, DEF, raw && typeof raw === 'object' ? raw : {});
    cfg.localOpfs = !!cfg.localOpfs;
    cfg.localWrite = !!cfg.localWrite;
    cfg.relayFetch = !!cfg.relayFetch;
    cfg.relayUrl = String(cfg.relayUrl || DEF.relayUrl).trim().slice(0, 2000);
    cfg.relayToken = String(cfg.relayToken || '').slice(0, 512);
    return cfg;
  }
  function save(patch) {
    var next = Object.assign(load(), patch || {});
    try { localStorage.setItem(KEY, JSON.stringify(next)); } catch (e) {}
    return next;
  }
  function validHttp(u) {
    if (!/^https?:\/\//i.test(u || '')) return false;
    try { var p = new URL(u); return p.protocol === 'http:' || p.protocol === 'https:'; } catch (e) { return false; }
  }
  function hasOpfs() {
    try {
      if (typeof window !== 'undefined' && window.top && window.top.FsDrives && window.top.FsDrives.hasLocal) return true;
    } catch (e) {}
    return !!(typeof navigator !== 'undefined' && navigator.storage && typeof navigator.storage.getDirectory === 'function');
  }
  async function opfsRoot() {
    try {
      if (typeof window !== 'undefined' && window.top && window.top.FsDrives && window.top.FsDrives.handle) {
        var h = await window.top.FsDrives.handle('local');
        if (h) return h;
      }
    } catch (e) {}
    if (typeof navigator !== 'undefined' && navigator.storage && navigator.storage.getDirectory) {
      return navigator.storage.getDirectory();
    }
    throw new Error('Hub Local (OPFS) storage is not available in this browser');
  }
  function cleanParts(raw) {
    var p = String(raw || '').trim().replace(/^\/+|\/+$/g, '');
    if (!p) return [];
    if (p.indexOf('\\') >= 0 || /[\x00-\x1f]/.test(p)) throw new Error('Invalid path');
    var parts = p.split('/').filter(Boolean);
    for (var i = 0; i < parts.length; i++) {
      if (parts[i] === '.' || parts[i] === '..') throw new Error('Relative .. paths are not allowed');
    }
    return parts;
  }
  async function dirAt(root, parts, create) {
    var cur = root, i;
    for (i = 0; i < parts.length; i++) cur = await cur.getDirectoryHandle(parts[i], { create: !!create });
    return cur;
  }
  async function listDir(args) {
    var root = await opfsRoot(), parts = cleanParts(args && args.path), dir = await dirAt(root, parts, false);
    var out = [];
    for await (var entry of dir.values()) {
      out.push((entry.kind === 'directory' ? '📁 ' : '📄 ') + entry.name);
      if (out.length >= 200) { out.push('…[more]'); break; }
    }
    return out.length ? out.sort().join('\n') : '(empty directory)';
  }
  async function readFile(args) {
    var parts = cleanParts(args && args.path);
    if (!parts.length) throw new Error('path is required');
    var name = parts.pop(), dir = await dirAt(await opfsRoot(), parts, false);
    var fh = await dir.getFileHandle(name, { create: false }), file = await fh.getFile();
    var text = await file.text();
    return text.length > CAP ? text.slice(0, CAP) + '\n…[truncated at ' + CAP + ' chars]' : text;
  }
  async function writeFile(args, ctx) {
    var parts = cleanParts(args && args.path), content = String((args && args.content) == null ? '' : args.content);
    if (!parts.length) throw new Error('path is required');
    var rel = parts.join('/');
    var yes = false;
    try { yes = ctx && ctx.approve ? await ctx.approve({ kind: 'mcp', server: 'Hub Local (OPFS)', tool: 'write_file', args: { path: rel, bytes: content.length }, preview: content.slice(0, 1500) }) : false; } catch (e) { yes = false; }
    if (!yes) return 'User denied';
    var name = parts.pop(), dir = await dirAt(await opfsRoot(), parts, true);
    var fh = await dir.getFileHandle(name, { create: true }), w = await fh.createWritable();
    await w.write(content);
    await w.close();
    return 'Wrote ' + rel + ' (' + content.length + ' chars)';
  }
  function decodeB64Utf8(b64) {
    if (!b64) return '';
    var bin = atob(b64), bytes = new Uint8Array(bin.length), i;
    for (i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return typeof TextDecoder !== 'undefined' ? new TextDecoder('utf-8', { fatal: false }).decode(bytes) : bin;
  }
  async function relayFetch(args, ctx) {
    var cfg = load(), target = String((args && args.url) || '').trim();
    if (!validHttp(target)) throw new Error('url must start with http:// or https://');
    if (!validHttp(cfg.relayUrl)) throw new Error('Hub Relay URL is invalid');
    var endpoint = cfg.relayUrl.replace(/\/+$/, '') + '/fetch';
    var headers = { 'Content-Type': 'application/json' };
    if (cfg.relayToken) headers['X-Relay-Token'] = cfg.relayToken;
    var res = await fetch(endpoint, {
      method: 'POST', headers: headers, signal: ctx && ctx.signal,
      body: JSON.stringify({ url: target, method: 'GET' })
    });
    var j = await res.json().catch(function () { return null; });
    if (!res.ok) throw new Error((j && j.error) || ('Relay HTTP ' + res.status));
    var body = j && j.bodyBase64 ? decodeB64Utf8(j.bodyBase64) : '';
    if (body.length > FETCH_CAP) body = body.slice(0, FETCH_CAP) + '\n…[truncated]';
    return 'HTTP ' + (j && j.status ? j.status : res.status) + ' ' + target + '\n\n' + body;
  }

  function register() {
    if (registered || !HR.tools || !HR.tools.register) return;
    registered = true;
    HR.tools.register({
      name: 'hub_local__list_dir', hubConn: true,
      description: 'Hub Local (OPFS): List files and folders in browser OPFS Hub Local storage.',
      parameters: { type: 'object', properties: { path: { type: 'string', description: 'Optional relative folder path (default root)' } } },
      available: function () { var c = load(); return !!(c.localOpfs && hasOpfs()); },
      run: function (a) { return listDir(a); }
    });
    HR.tools.register({
      name: 'hub_local__read_file', hubConn: true,
      description: 'Hub Local (OPFS): Read a text file from browser OPFS Hub Local storage.',
      parameters: { type: 'object', properties: { path: { type: 'string', description: 'Relative file path' } }, required: ['path'] },
      available: function () { var c = load(); return !!(c.localOpfs && hasOpfs()); },
      run: function (a) { return readFile(a); }
    });
    HR.tools.register({
      name: 'hub_local__write_file', hubConn: true,
      description: 'Hub Local (OPFS): Write a text file to browser OPFS Hub Local storage (asks first).',
      parameters: { type: 'object', properties: { path: { type: 'string', description: 'Relative file path' }, content: { type: 'string', description: 'File contents' } }, required: ['path', 'content'] },
      available: function () { var c = load(); return !!(c.localOpfs && c.localWrite && hasOpfs()); },
      run: function (a, ctx) { return writeFile(a, ctx); }
    });
    HR.tools.register({
      name: 'hub_relay__fetch', hubConn: true,
      description: 'Hub Relay (RL1): Fetch an allowlisted http(s) URL through the local RL1 relay (zero Tavily credits).',
      parameters: { type: 'object', properties: { url: { type: 'string', description: 'Full http(s) URL' } }, required: ['url'] },
      available: function () { var c = load(); return !!(c.relayFetch && validHttp(c.relayUrl)); },
      run: function (a, ctx) { return relayFetch(a, ctx); }
    });
  }
  function promptSummary() {
    var c = load(), parts = [];
    if (c.localOpfs && hasOpfs()) parts.push('Hub Local OPFS (' + (c.localWrite ? 'read/write, writes ask' : 'read-only') + ')');
    if (c.relayFetch && validHttp(c.relayUrl)) parts.push('Hub Relay Fetch');
    return parts.length ? ('Built-in Hub Connectors: ' + parts.join('; ') + '.') : '';
  }
  function init() { register(); }
  function status() {
    var c = load();
    return { hasOpfs: hasOpfs(), localOpfs: c.localOpfs, localWrite: c.localWrite, relayFetch: c.relayFetch, relayUrl: c.relayUrl, hasRelayToken: !!c.relayToken };
  }
  return { init: init, register: register, status: status, save: save, promptSummary: promptSummary };
})();
