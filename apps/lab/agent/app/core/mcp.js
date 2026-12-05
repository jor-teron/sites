/* Agent — app/core/mcp.js: remote MCP client (AG44, AG46, AG47). HR.mcp.
   Streamable HTTP only: one JSON-RPC 2.0 message per fetch POST. No local process bridge or sockets.
   Accept is application/json, text/event-stream. A JSON body or an SSE body (data: lines) both count.
   Mcp-Session-Id from the server is sent back on later posts. Protocol starts at 2025-06-18 and, if that
   initialize is refused, tries 2025-03-26 then 2024-11-05. An optional bearer key is Authorization: Bearer,
   plus AG46 custom headers, session re-handshake recovery, approval modes (ask / readonly / always), and
   per-tool enable + approval overrides. AG47 adds resources/*, prompts/*, and image extraction (resultOf).
   Every JSON.parse goes through parseJson, which returns null instead of throwing.
   Sync registers each enabled tool on HR.tools as <serverslug>__<toolname> ([a-zA-Z0-9_-], max 64).
   available() is true only while that server is on, the tool is enabled, and this sync connected.
   HR.perms.allowed still applies inside HR.tools (same as built-ins). A server that is off, or that cannot
   be reached, is skipped: status is kept for Settings, and nothing is raised into the chat.
   Storage: localStorage 'agent.mcp'. Keys, PINs, and custom headers stay on this device. */
HR.mcp = (function () {
  var KEY = 'agent.mcp', CAP = 8000, MAX_TOOLS = 64, MAX_PAGES = 8, MAX_IMGS = 4, MAX_IMG_B64 = 2000000;
  var PROTO = ['2025-06-18', '2025-03-26', '2024-11-05'];
  var RESERVED = { 'content-type': 1, 'accept': 1, 'mcp-session-id': 1, 'mcp-protocol-version': 1, 'host': 1, 'content-length': 1, 'connection': 1, 'origin': 1 };
  var IMG_MIME = /^image\/(png|jpeg|jpg|webp|gif)$/i;
  var nextId = 1, gen = 0, status = {}, subs = [];

  function parseJson(text) {
    if (text == null) return null;
    var s = String(text).replace(/^\uFEFF/, '').trim();
    if (!s) return null;
    try { return JSON.parse(s); } catch (e) { return null; }
  }
  function oneLine(s, n) {
    s = String(s == null ? '' : s).replace(/\s+/g, ' ').trim();
    return s.length > n ? s.slice(0, n - 1) + '…' : s;
  }
  function capText(s) {
    s = String(s == null ? '' : s);
    if (s.length <= CAP) return s;
    return s.slice(0, CAP) + '\n…[truncated]';
  }
  function piece(s, fallback) {
    var t = String(s || '').replace(/[^a-zA-Z0-9_-]+/g, '_').replace(/_+/g, '_').replace(/^_|_$/g, '');
    return t || fallback;
  }
  function toolName(server, tool) {
    var slug = piece(server, 'mcp').toLowerCase(), name = piece(tool, 'tool'), full = slug + '__' + name;
    if (full.length <= 64) return full;
    var slugLen = Math.min(slug.length, 24), nameLen = 64 - 2 - slugLen;
    if (nameLen > name.length) { nameLen = name.length; slugLen = Math.min(slug.length, 64 - 2 - nameLen); }
    if (slugLen < 1) slugLen = 1;
    if (nameLen < 1) { nameLen = 1; slugLen = Math.min(slug.length, 62); }
    full = slug.slice(0, slugLen) + '__' + name.slice(0, nameLen);
    return full.length > 64 ? full.slice(0, 64) : full;
  }
  function unique(base, used) {
    var n = base.slice(0, 64), i, suf, n2;
    if (!used[n]) return n;
    for (i = 2; i < 100; i++) {
      suf = '_' + i;
      n2 = base.slice(0, 64 - suf.length) + suf;
      if (!used[n2]) return n2;
    }
    return n;
  }
  function flag(v, def) {
    if (v === true || v === 'on' || v === 1) return true;
    if (v === false || v === 'off' || v === 0) return false;
    return def;
  }
  function normHeaders(h) {
    if (HR.connectors && HR.connectors.normalizeHeaders) return HR.connectors.normalizeHeaders(h);
    var out = {}, seen = {};
    if (!h || typeof h !== 'object' || Array.isArray(h)) return out;
    Object.keys(h).forEach(function (k) {
      var name = String(k || '').trim().slice(0, 128), val = String(h[k] == null ? '' : h[k]).trim().replace(/[\r\n]+/g, ' ').slice(0, 1000);
      var low = name.toLowerCase();
      if (!name || !val || RESERVED[low] || !/^[!#$%&'*+\-.^_`|~0-9A-Za-z]+$/.test(name)) return;
      if (seen[low]) delete out[seen[low]];
      else if (Object.keys(out).length >= 16) return;
      seen[low] = name;
      out[name] = val;
    });
    return out;
  }
  function normMode(mode, always) {
    if (mode === 'ask' || mode === 'readonly' || mode === 'always') return mode;
    return always ? 'always' : 'ask';
  }
  function normDisabled(arr) {
    if (!Array.isArray(arr)) return [];
    var out = [], seen = {};
    arr.forEach(function (n) {
      var s = String(n || '').trim().slice(0, 200);
      if (s && !seen[s] && out.length < 128) { seen[s] = 1; out.push(s); }
    });
    return out;
  }
  function normAllow(obj) {
    var out = {};
    if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return out;
    Object.keys(obj).forEach(function (k) {
      var v = obj[k];
      if ((v === 'ask' || v === 'always') && k && Object.keys(out).length < 128) out[String(k).slice(0, 200)] = v;
    });
    return out;
  }
  function norm(s) {
    s = s || {};
    var url = String(s.url || '').trim();
    if (url.length > 2000) url = url.slice(0, 2000);
    var always = flag(s.always != null ? s.always : s.allow, false);
    var mode = normMode(s.mode, always);
    if (mode === 'always') always = true;
    else if (s.mode != null) always = false;
    return {
      id: String(s.id || '').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 40),
      name: oneLine(String(s.name || '').trim() || 'MCP', 80),
      url: url,
      preset: String(s.preset || 'custom').replace(/[^a-z0-9_-]/gi, '').slice(0, 32) || 'custom',
      pin: String(s.pin || '').slice(0, 128),
      key: String(s.key || '').slice(0, 500),
      headers: normHeaders(s.headers),
      on: flag(s.on != null ? s.on : s.enabled, true),
      always: always,
      mode: mode,
      disabledTools: normDisabled(s.disabledTools),
      toolAllow: normAllow(s.toolAllow)
    };
  }
  function load() {
    var raw = null;
    try { raw = parseJson(localStorage.getItem(KEY) || ''); } catch (e) { raw = null; }
    var arr = Array.isArray(raw) ? raw : (raw && Array.isArray(raw.servers) ? raw.servers : []);
    return arr.map(norm).filter(function (s) { return s.id; });
  }
  function persist(list) {
    var out = list.slice(0, 30).map(function (s) {
      var row = {
        id: s.id, name: s.name, url: s.url, key: s.key || '',
        on: !!s.on, always: !!s.always, mode: normMode(s.mode, s.always), preset: s.preset || 'custom'
      };
      if (s.pin) row.pin = s.pin;
      if (s.headers && Object.keys(s.headers).length) row.headers = s.headers;
      if (s.disabledTools && s.disabledTools.length) row.disabledTools = s.disabledTools;
      if (s.toolAllow && Object.keys(s.toolAllow).length) row.toolAllow = s.toolAllow;
      return row;
    });
    try { localStorage.setItem(KEY, JSON.stringify(out)); } catch (e) { /* private mode: this tab only */ }
  }
  function byId(id) {
    var list = load(), i;
    for (i = 0; i < list.length; i++) if (list[i].id === id) return list[i];
    return null;
  }
  function nid() { return 'm' + Date.now().toString(36) + Math.floor(Math.random() * 1e6).toString(36); }
  function emit() { var rows = servers(); subs.forEach(function (fn) { try { fn(rows); } catch (e) {} }); }
  function decorateTools(rec, list) {
    var dis = {};
    (rec.disabledTools || []).forEach(function (n) { dis[n] = 1; });
    var allow = rec.toolAllow || {};
    return (list || []).map(function (t) {
      return {
        name: t.name,
        description: String(t.description || ''),
        readOnly: !!(t.readOnly || (t.annotations && t.annotations.readOnlyHint)),
        enabled: !dis[t.name],
        allow: allow[t.name] || 'inherit'
      };
    });
  }
  function servers() {
    return load().map(function (s) {
      var st = status[s.id];
      if (!st) st = { state: s.on ? 'wait' : 'off', reason: '', tools: [], resources: [], prompts: [] };
      var hdrNames = Object.keys(s.headers || {});
      return {
        id: s.id, name: s.name, url: s.url, preset: s.preset || 'custom',
        on: s.on, always: s.always, mode: s.mode || (s.always ? 'always' : 'ask'),
        hasKey: !!s.key, hasPin: !!s.pin, hasHeaders: hdrNames.length > 0, headerNames: hdrNames,
        state: st.state, reason: st.reason || '',
        tools: decorateTools(s, st.tools || []),
        resources: (st.resources || []).slice(),
        prompts: (st.prompts || []).slice()
      };
    });
  }
  function resources() {
    var out = [];
    servers().forEach(function (s) {
      if (!s.on || s.state !== 'ok') return;
      (s.resources || []).forEach(function (r) { out.push(Object.assign({ serverId: s.id, serverName: s.name }, r)); });
    });
    return out;
  }
  function prompts() {
    var out = [];
    servers().forEach(function (s) {
      if (!s.on || s.state !== 'ok') return;
      (s.prompts || []).forEach(function (p) { out.push(Object.assign({ serverId: s.id, serverName: s.name }, p)); });
    });
    return out;
  }
  function upsert(rec) {
    var list = load(), s = norm(rec), i, found = false;
    if (!s.id) s.id = nid();
    for (i = 0; i < list.length; i++) if (list[i].id === s.id) { list[i] = s; found = true; break; }
    if (!found) list.push(s);
    persist(list);
    return s.id;
  }
  function remove(id) { persist(load().filter(function (s) { return s.id !== id; })); delete status[id]; }
  function setOn(id, on) {
    var list = load();
    list.forEach(function (s) { if (s.id === id) s.on = !!on; });
    persist(list);
  }
  function setMode(id, mode) {
    var list = load(), m = normMode(mode, false);
    list.forEach(function (s) {
      if (s.id === id) { s.mode = m; s.always = (m === 'always'); }
    });
    persist(list);
    emit();
  }
  function setAlways(id, always) {
    setMode(id, always ? 'always' : 'ask');
  }
  function registerServerTools(rec, rawTools, extras) {
    if (!HR.tools || !HR.tools.register) return;
    if (HR.tools.forget) HR.tools.forget(function (t) { return !!(t && t.mcp === rec.id); });
    if (!rec.on) return;
    var dis = {};
    (rec.disabledTools || []).forEach(function (n) { dis[n] = 1; });
    var used = {};
    if (HR.tools.names) HR.tools.names().forEach(function (n) { used[n] = 1; });
    (rawTools || []).forEach(function (tool) {
      if (!tool || !tool.name || dis[tool.name]) return;
      var regName = unique(toolName(rec.name, tool.name), used);
      used[regName] = 1;
      HR.tools.register({
        name: regName,
        mcp: rec.id,
        description: oneLine((rec.name || 'MCP') + ': ' + (tool.description || tool.name), 500),
        parameters: schemaOf(tool.inputSchema),
        available: function () {
          var live = byId(rec.id), st = status[rec.id];
          var off = live && live.disabledTools && live.disabledTools.indexOf(String(tool.name)) >= 0;
          return !!(live && live.on && !off && st && st.state === 'ok' && st.sess);
        },
        run: function (args, ctx) { return runTool(rec.id, String(tool.name), args, ctx); }
      });
    });
    if (extras && extras.hasResources && !dis.read_resource) {
      var resTool = unique(toolName(rec.name, 'read_resource'), used);
      used[resTool] = 1;
      HR.tools.register({
        name: resTool,
        mcp: rec.id,
        description: oneLine((rec.name || 'MCP') + ': Read an MCP resource by URI.', 500),
        parameters: { type: 'object', properties: { uri: { type: 'string', description: 'Resource URI' } }, required: ['uri'] },
        available: function () {
          var live = byId(rec.id), st = status[rec.id];
          var off = live && live.disabledTools && live.disabledTools.indexOf('read_resource') >= 0;
          return !!(live && live.on && !off && st && st.state === 'ok' && st.sess);
        },
        run: function (args, ctx) { return runResourceTool(rec.id, args && args.uri, ctx); }
      });
    }
  }
  function setToolEnabled(id, remoteName, enabled) {
    var list = load(), rec = null, name = String(remoteName || '').trim();
    if (!name) return;
    list.forEach(function (s) {
      if (s.id !== id) return;
      var cur = (s.disabledTools || []).filter(function (x) { return x !== name; });
      if (!enabled) cur.push(name);
      s.disabledTools = normDisabled(cur);
      rec = s;
    });
    persist(list);
    var st = status[id];
    if (rec && st && st.raw) registerServerTools(rec, st.raw, { hasResources: !!(st.resources && st.resources.length) });
    emit();
  }
  function setToolApproval(id, remoteName, allow) {
    var list = load(), name = String(remoteName || '').trim();
    if (!name) return;
    list.forEach(function (s) {
      if (s.id !== id) return;
      var map = Object.assign({}, s.toolAllow || {});
      if (allow === 'ask' || allow === 'always') map[name] = allow;
      else delete map[name];
      s.toolAllow = normAllow(map);
    });
    persist(list);
    emit();
  }

  function safeImage(c) {
    var mime = String((c && c.mimeType) || '').trim(), data = String((c && c.data) || '').replace(/\s+/g, '');
    if (!IMG_MIME.test(mime) || !data || data.length > MAX_IMG_B64 || !/^[A-Za-z0-9+/=]+$/.test(data)) return null;
    return { mimeType: mime.toLowerCase() === 'image/jpg' ? 'image/jpeg' : mime.toLowerCase(), data: data };
  }
  function resultOf(result) {
    if (result == null) return { text: '', images: [] };
    if (typeof result === 'string') return { text: capText(result), images: [] };
    var content = result.content, parts = [], images = [], i, c, r, note, img;
    if (!Array.isArray(content)) {
      try { return { text: capText(JSON.stringify(result)), images: [] }; } catch (e) { return { text: '', images: [] }; }
    }
    for (i = 0; i < content.length; i++) {
      c = content[i] || {};
      if (c.type === 'text' || (c.text != null && c.type !== 'image' && c.type !== 'resource' && c.type !== 'resource_link')) parts.push(String(c.text));
      else if (c.type === 'image') {
        parts.push('[image ' + (c.mimeType || 'image') + ']');
        img = safeImage(c);
        if (img && images.length < MAX_IMGS) images.push(img);
      } else if (c.type === 'resource' || c.type === 'resource_link') {
        r = c.resource || c;
        note = '[resource ' + (r.uri || r.name || r.mimeType || 'resource') + ']';
        parts.push(r.text ? note + '\n' + String(r.text) : note);
      } else parts.push('[' + (c.type || 'content') + ']');
    }
    var text = parts.join('\n');
    if (result.isError) text = text ? (text.indexOf('Error') === 0 ? text : 'Error: ' + text) : 'Error';
    return { text: capText(text), images: images };
  }
  function textOf(result) { return resultOf(result).text; }
  function header(res, name) {
    try { return (res.headers && res.headers.get && (res.headers.get(name) || '')) || ''; } catch (e) { return ''; }
  }
  function link(signal, ms) {
    var ctrl = new AbortController(), timer = setTimeout(function () { try { ctrl.abort(); } catch (e) {} }, ms);
    var on = function () { try { ctrl.abort(); } catch (e) {} };
    if (signal) {
      if (signal.aborted) ctrl.abort();
      else if (signal.addEventListener) signal.addEventListener('abort', on);
    }
    return {
      signal: ctrl.signal,
      fromUser: function () { return !!(signal && signal.aborted); },
      finish: function () {
        clearTimeout(timer);
        if (signal && signal.removeEventListener) signal.removeEventListener('abort', on);
      }
    };
  }
  function httpError(res, text) {
    var j = parseJson(text), msg = '';
    if (j && j.error) msg = typeof j.error === 'string' ? j.error : (j.error.message || '');
    if (!msg && j && j.message) msg = String(j.message);
    var e = new Error(oneLine(msg || ('HTTP ' + res.status), 180) || ('HTTP ' + res.status));
    e.status = res.status;
    e.rpc = !!(j && j.error && typeof j.error === 'object' && j.error.code != null);
    return e;
  }
  function sseData(block) {
    var lines = String(block || '').split(/\r?\n/), out = [], i, line;
    for (i = 0; i < lines.length; i++) {
      line = lines[i];
      if (line.indexOf('data:') === 0) out.push(line.slice(5).replace(/^ /, ''));
    }
    return out.join('\n');
  }
  function pick(j, id) {
    if (Array.isArray(j)) {
      var i, hit = null, m;
      for (i = 0; i < j.length; i++) {
        m = j[i];
        if (!m || typeof m !== 'object') continue;
        if (id != null && String(m.id) === String(id)) return m;
        if (m.result || m.error) hit = m;
      }
      return hit || j[j.length - 1] || null;
    }
    return j && typeof j === 'object' ? j : null;
  }
  function fromSse(text, id) {
    var msgs = [], blocks = String(text || '').split(/\r?\n\r?\n/), i, data, j;
    for (i = 0; i < blocks.length; i++) {
      data = sseData(blocks[i]);
      if (!data || data === '[DONE]') continue;
      j = parseJson(data);
      if (j) msgs.push(j);
    }
    if (!msgs.length) {
      String(text || '').split(/\r?\n/).forEach(function (line) {
        var m = line.match(/^data:\s?(.*)$/), p;
        if (!m || m[1] === '[DONE]') return;
        p = parseJson(m[1]);
        if (p) msgs.push(p);
      });
    }
    return pick(msgs, id);
  }
  function decodeMessage(text, ctype, id) {
    ctype = String(ctype || '').toLowerCase();
    if (ctype.indexOf('text/event-stream') >= 0) return fromSse(text, id);
    var j = parseJson(text);
    if (j && (ctype.indexOf('json') >= 0 || j.jsonrpc || j.result || j.error || j.id != null || Array.isArray(j))) return pick(j, id);
    if (/^\s*(?:data:|event:|id:)/.test(text)) return fromSse(text, id);
    return j ? pick(j, id) : null;
  }
  function giveUp(e) {
    if (!e) return true;
    if (e.name === 'AbortError') return true;
    if (e.status === 401 || e.status === 403 || e.status === 404) return true;
    if (e.network && !e.rpc) return true;
    return false;
  }
  function sessionExpired(e, hadSession) {
    if (!hadSession || !e) return false;
    if (e.status === 404) return true;
    if ((e.status === 400 || e.rpc) && /session/i.test(e.message || '')) return true;
    return false;
  }
  async function rpc(sess, method, params, opt) {
    opt = opt || {};
    var note = !!opt.notify, id = note ? null : nextId++, body = { jsonrpc: '2.0', method: method };
    if (!note) { body.id = id; body.params = params || {}; }
    var headers = {};
    if (sess.headers) Object.keys(sess.headers).forEach(function (k) { headers[k] = sess.headers[k]; });
    headers['Content-Type'] = 'application/json';
    headers['Accept'] = 'application/json, text/event-stream';
    if (sess.sessionId) headers['Mcp-Session-Id'] = sess.sessionId;
    if (method !== 'initialize' && sess.protocolVersion) headers['MCP-Protocol-Version'] = sess.protocolVersion;
    if (sess.key) headers.Authorization = 'Bearer ' + sess.key;
    var ms = opt.timeout || (method === 'tools/call' ? 30000 : 20000);
    var gate = link(opt.signal, ms);
    try {
      var res;
      try {
        res = await fetch(sess.url, { method: 'POST', headers: headers, body: JSON.stringify(body), signal: gate.signal, credentials: 'omit', cache: 'no-store' });
      } catch (e) {
        if (e && e.name === 'AbortError') {
          var stopped = gate.fromUser();
          var a = new Error(stopped ? 'Stopped' : 'Timed out');
          a.name = 'AbortError';
          a.network = !stopped;
          a.timeout = !stopped;
          throw a;
        }
        var n = new Error('Can\'t reach server');
        n.network = true;
        throw n;
      }
      var text = '';
      try { text = await res.text(); } catch (e2) { text = ''; }
      var sid = header(res, 'mcp-session-id');
      if (sid) sess.sessionId = sid;
      if (note && (res.status === 200 || res.status === 202 || res.status === 204)) return { notification: true };
      if (!res.ok) throw httpError(res, text);
      if (note) return { notification: true };
      var msg = decodeMessage(text, header(res, 'content-type'), id);
      if (!msg) throw new Error('Bad response from MCP server');
      if (msg.error) {
        var err = new Error(oneLine((msg.error && msg.error.message) || 'MCP error', 180) || 'MCP error');
        err.rpc = true;
        err.code = msg.error && msg.error.code;
        err.status = res.status;
        throw err;
      }
      return msg;
    } finally { gate.finish(); }
  }
  async function rpcSession(sess, method, params, opt) {
    var had = !!sess.sessionId;
    try { return await rpc(sess, method, params, opt); }
    catch (e) {
      if (e && e.name === 'AbortError' && opt && opt.signal && opt.signal.aborted) throw e;
      if (!sessionExpired(e, had)) throw e;
      await handshake(sess, opt);
      return rpc(sess, method, params, opt);
    }
  }
  async function handshake(sess, opt) {
    var last, i, msg, ver;
    for (i = 0; i < PROTO.length; i++) {
      sess.sessionId = '';
      sess.protocolVersion = '';
      try {
        msg = await rpc(sess, 'initialize', {
          protocolVersion: PROTO[i],
          capabilities: {},
          clientInfo: { name: 'Agent', version: 'AG47' }
        }, opt);
        ver = (msg.result && msg.result.protocolVersion) || PROTO[i];
        sess.protocolVersion = String(ver);
        sess.capabilities = (msg.result && msg.result.capabilities) || {};
        try { await rpc(sess, 'notifications/initialized', null, { notify: true, signal: opt && opt.signal, timeout: opt && opt.timeout }); }
        catch (e) { if (giveUp(e)) throw e; }
        return msg.result || {};
      } catch (e2) {
        last = e2;
        if (giveUp(e2) || i === PROTO.length - 1) throw e2;
      }
    }
    throw last || new Error('Initialize failed');
  }
  async function listPaged(sess, method, field, opt) {
    var all = [], cursor = '', guard = 0, msg, result, rows, i;
    do {
      msg = await rpc(sess, method, cursor ? { cursor: cursor } : {}, opt);
      result = (msg && msg.result) || {};
      rows = Array.isArray(result[field]) ? result[field] : [];
      for (i = 0; i < rows.length && all.length < MAX_TOOLS; i++) all.push(rows[i]);
      cursor = result.nextCursor ? String(result.nextCursor) : '';
      guard++;
    } while (cursor && guard < MAX_PAGES && all.length < MAX_TOOLS);
    return all;
  }
  async function listTools(sess, opt) { return listPaged(sess, 'tools/list', 'tools', opt); }
  async function listResources(sess, opt) {
    try { return await listPaged(sess, 'resources/list', 'resources', opt); }
    catch (e) { if (e && e.code === -32601) return []; throw e; }
  }
  async function listPrompts(sess, opt) {
    try { return await listPaged(sess, 'prompts/list', 'prompts', opt); }
    catch (e) { if (e && e.code === -32601) return []; throw e; }
  }
  async function callTool(sess, name, args, opt) {
    var msg = await rpcSession(sess, 'tools/call', { name: name, arguments: args && typeof args === 'object' && !Array.isArray(args) ? args : {} }, opt);
    return resultOf(msg && msg.result);
  }
  async function readResource(id, uri, opt) {
    var rec = byId(id), st = status[id];
    if (!rec || !rec.on || !st || st.state !== 'ok' || !st.sess) throw new Error('MCP server is not connected');
    var msg = await rpcSession(st.sess, 'resources/read', { uri: String(uri || '') }, opt);
    var contents = (msg && msg.result && Array.isArray(msg.result.contents)) ? msg.result.contents : [];
    var parts = [], images = [];
    contents.forEach(function (c) {
      if (!c) return;
      if (c.text != null) parts.push(String(c.text));
      else if (c.blob && c.mimeType && IMG_MIME.test(c.mimeType)) {
        var img = safeImage({ mimeType: c.mimeType, data: c.blob });
        if (img && images.length < MAX_IMGS) images.push(img);
        parts.push('[image ' + c.mimeType + ']');
      } else if (c.blob) parts.push('[binary ' + (c.mimeType || 'data') + ']');
    });
    return { uri: String(uri || ''), text: capText(parts.join('\n')), images: images };
  }
  async function getPrompt(id, name, args, opt) {
    var rec = byId(id), st = status[id];
    if (!rec || !rec.on || !st || st.state !== 'ok' || !st.sess) throw new Error('MCP server is not connected');
    var params = { name: String(name || '') };
    if (args && typeof args === 'object' && Object.keys(args).length) params.arguments = args;
    var msg = await rpcSession(st.sess, 'prompts/get', params, opt);
    var res = (msg && msg.result) || {}, msgs = Array.isArray(res.messages) ? res.messages : [], lines = [];
    msgs.forEach(function (m) {
      if (!m || !m.content) return;
      var c = m.content;
      if (typeof c === 'string') lines.push(c);
      else if (c.type === 'text' && c.text != null) lines.push(String(c.text));
      else if (c.resource && c.resource.text) lines.push(String(c.resource.text));
    });
    return { description: String(res.description || ''), messages: msgs, text: capText(lines.join('\n\n')) };
  }
  function schemaOf(s) {
    if (s && typeof s === 'object' && !Array.isArray(s)) return s;
    return { type: 'object', properties: {} };
  }
  function toolMetaOf(st, remoteName) {
    var list = (st && st.tools) || [], i;
    for (i = 0; i < list.length; i++) if (list[i] && list[i].name === remoteName) return list[i];
    return null;
  }
  function needsApproval(rec, meta, remoteName) {
    var override = rec.toolAllow && rec.toolAllow[remoteName];
    if (override === 'always') return false;
    if (override === 'ask') return true;
    var mode = normMode(rec.mode, rec.always);
    if (mode === 'always') return false;
    if (mode === 'readonly' && meta && meta.readOnly) return false;
    return true;
  }
  async function runResourceTool(id, uri, ctx) {
    ctx = ctx || {};
    var rec = byId(id), st = status[id];
    if (!rec || !rec.on || !st || st.state !== 'ok' || !st.sess) return 'MCP server is not connected';
    if (rec.disabledTools && rec.disabledTools.indexOf('read_resource') >= 0) return 'Tool is disabled in Connectors';
    if (needsApproval(rec, { readOnly: true }, 'read_resource')) {
      var yes = false;
      try { yes = ctx.approve ? await ctx.approve({ kind: 'mcp', server: rec.name, tool: 'read_resource', args: { uri: uri || '' }, readOnly: true, preset: rec.preset || 'custom' }) : false; } catch (e) { yes = false; }
      if (!yes) return 'User denied';
    }
    try {
      var res = await readResource(id, uri, { signal: ctx.signal });
      if (res.images.length && ctx.media) ctx.media(res.images);
      return res.text || ('[empty resource ' + (uri || '') + ']');
    } catch (e2) {
      if (e2 && e2.name === 'AbortError' && ctx.signal && ctx.signal.aborted) throw e2;
      return 'Error: ' + oneLine((e2 && e2.message) || 'Resource read failed', 300);
    }
  }
  async function runTool(id, remoteName, args, ctx) {
    ctx = ctx || {};
    var rec = byId(id), st = status[id];
    if (!rec || !rec.on || !st || st.state !== 'ok' || !st.sess) return 'MCP server is not connected';
    if (rec.disabledTools && rec.disabledTools.indexOf(remoteName) >= 0) return 'Tool is disabled in Connectors';
    var meta = toolMetaOf(st, remoteName);
    if (needsApproval(rec, meta, remoteName)) {
      var info = { kind: 'mcp', server: rec.name, tool: remoteName, args: args || {}, readOnly: !!(meta && meta.readOnly), preset: rec.preset || 'custom' };
      try { info.preview = JSON.stringify(args || {}, null, 2); } catch (e) { info.preview = ''; }
      var yes = false;
      try { yes = ctx.approve ? await ctx.approve(info) : false; } catch (e2) { yes = false; }
      if (!yes) return 'User denied';
    }
    try {
      var res = await callTool(st.sess, remoteName, args || {}, { signal: ctx.signal });
      if (res.images && res.images.length && ctx.media) ctx.media(res.images);
      return res.text;
    } catch (e3) {
      if (e3 && e3.name === 'AbortError' && ctx.signal && ctx.signal.aborted) throw e3;
      if (e3 && (e3.network || e3.timeout)) {
        st.state = 'err';
        st.reason = oneLine(e3.message || 'Not connected', 140);
        st.sess = null;
        emit();
      }
      return 'Error: ' + oneLine((e3 && e3.message) || 'MCP call failed', 300);
    }
  }
  async function connect(rec, opt) {
    var sess = { url: rec.url, key: rec.key || '', headers: normHeaders(rec.headers), sessionId: '', protocolVersion: '', capabilities: {} };
    await handshake(sess, opt);
    var raw = await listTools(sess, opt), tools = [];
    raw.forEach(function (t) { if (t && typeof t.name === 'string' && t.name) tools.push(t); });
    var resList = sess.capabilities && sess.capabilities.resources ? await listResources(sess, opt) : [];
    var promptList = sess.capabilities && sess.capabilities.prompts ? await listPrompts(sess, opt) : [];
    return {
      sess: sess,
      raw: tools,
      tools: tools.map(function (t) {
        return { name: t.name, description: String(t.description || ''), readOnly: !!(t.annotations && t.annotations.readOnlyHint) };
      }),
      resources: resList.filter(function (r) { return r && r.uri; }).map(function (r) {
        return { uri: String(r.uri), name: String(r.name || r.uri), description: String(r.description || ''), mimeType: String(r.mimeType || '') };
      }),
      prompts: promptList.filter(function (p) { return p && p.name; }).map(function (p) {
        return { name: String(p.name), description: String(p.description || ''), arguments: Array.isArray(p.arguments) ? p.arguments : [] };
      })
    };
  }
  function httpUrl(url) { return /^https?:\/\//i.test(url || ''); }
  async function sync(opt) {
    var my = ++gen;
    opt = opt || {};
    var list = load(), known = {};
    list.forEach(function (s) { known[s.id] = 1; });
    Object.keys(status).forEach(function (id) { if (!known[id]) delete status[id]; });
    if (HR.tools && HR.tools.forget) HR.tools.forget(function (t) { return !!(t && t.mcp); });
    list.forEach(function (s) {
      if (!s.on) { status[s.id] = { state: 'off', reason: '', tools: [], raw: [], resources: [], prompts: [] }; return; }
      if (!httpUrl(s.url)) { status[s.id] = { state: 'err', reason: 'URL must start with http:// or https://', tools: [], raw: [], resources: [], prompts: [] }; return; }
      var prev = status[s.id];
      status[s.id] = { state: 'wait', reason: '', tools: (prev && prev.tools) || [], raw: [], resources: [], prompts: [], sess: null };
    });
    emit();
    var jobs = list.map(function (rec) {
      if (!rec.on || !httpUrl(rec.url)) return Promise.resolve(null);
      return connect(rec, opt).then(function (got) {
        if (my !== gen) return null;
        status[rec.id] = { state: 'ok', reason: '', tools: got.tools, raw: got.raw, resources: got.resources, prompts: got.prompts, sess: got.sess };
        return { rec: rec, tools: got.raw, hasResources: got.resources.length > 0 };
      }).catch(function (e) {
        if (my !== gen) return null;
        if (e && e.name === 'AbortError' && opt.signal && opt.signal.aborted) {
          status[rec.id] = { state: 'err', reason: 'Stopped', tools: [], raw: [], resources: [], prompts: [] };
          return null;
        }
        status[rec.id] = { state: 'err', reason: oneLine((e && e.message) || 'Not connected', 140), tools: [], raw: [], resources: [], prompts: [] };
        return null;
      });
    });
    var got = await Promise.all(jobs);
    if (my !== gen) return servers();
    got.forEach(function (g) {
      if (!g) return;
      registerServerTools(g.rec, g.tools, { hasResources: g.hasResources });
    });
    emit();
    return servers();
  }

  return {
    sync: sync, servers: servers, resources: resources, prompts: prompts,
    readResource: readResource, getPrompt: getPrompt,
    get: byId, upsert: upsert, remove: remove,
    setOn: setOn, setAlways: setAlways, setMode: setMode,
    setToolEnabled: setToolEnabled, setToolApproval: setToolApproval,
    onChange: function (fn) { if (typeof fn === 'function') subs.push(fn); },
    toolName: toolName, textOf: textOf, resultOf: resultOf
  };
})();
