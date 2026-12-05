/* Agent — app/core/mcp.js: remote MCP client (AG44, AG46, AG47, AG49). HR.mcp.
   Uses HR.mcpRpc (app/core/mcp_rpc.js) for Streamable HTTP + SSE transport.
   Manages localStorage 'agent.mcp' server configs, per-tool enable + approval overrides,
   HR.tools registration (<serverslug>__<toolname>), content extraction (resultOf/textOf),
   and resources/prompts calls. Keys, PINs, and custom headers stay on this device. */
HR.mcp = (function () {
  var KEY = 'agent.mcp', CAP = 8000, MAX_IMGS = 4, MAX_IMG_B64 = 2000000;
  var RESERVED = { 'content-type': 1, 'accept': 1, 'mcp-session-id': 1, 'mcp-protocol-version': 1, 'host': 1, 'content-length': 1, 'connection': 1, 'origin': 1 };
  var IMG_MIME = /^image\/(png|jpeg|jpg|webp|gif)$/i;
  var gen = 0, status = {}, subs = [];

  function R() { return HR.mcpRpc; }
  function parseJson(text) { return R().parseJson(text); }
  function oneLine(s, n) { return R().oneLine(s, n); }
  function capText(s) {
    s = String(s == null ? '' : s);
    return s.length <= CAP ? s : s.slice(0, CAP) + '\n…[truncated]';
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
  function flattenOk(field) {
    var out = [];
    servers().forEach(function (s) {
      if (!s.on || s.state !== 'ok') return;
      (s[field] || []).forEach(function (item) { out.push(Object.assign({ serverId: s.id, serverName: s.name }, item)); });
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
    list.forEach(function (s) { if (s.id === id) { s.mode = m; s.always = (m === 'always'); } });
    persist(list);
    emit();
  }
  function setAlways(id, always) { setMode(id, always ? 'always' : 'ask'); }
  function schemaOf(s) {
    return (s && typeof s === 'object' && !Array.isArray(s)) ? s : { type: 'object', properties: {} };
  }
  function registerServerTools(rec, rawTools, extras) {
    if (!HR.tools || !HR.tools.register) return;
    if (HR.tools.forget) HR.tools.forget(function (t) { return !!(t && t.mcp === rec.id); });
    if (!rec.on) return;
    var dis = {};
    (rec.disabledTools || []).forEach(function (n) { dis[n] = 1; });
    var used = {};
    if (HR.tools.names) HR.tools.names().forEach(function (n) { used[n] = 1; });
    function avail(name) {
      return function () {
        var live = byId(rec.id), st = status[rec.id];
        var off = live && live.disabledTools && live.disabledTools.indexOf(name) >= 0;
        return !!(live && live.on && !off && st && st.state === 'ok' && st.sess);
      };
    }
    (rawTools || []).forEach(function (tool) {
      if (!tool || !tool.name || dis[tool.name]) return;
      var regName = unique(toolName(rec.name, tool.name), used);
      used[regName] = 1;
      HR.tools.register({
        name: regName,
        mcp: rec.id,
        description: oneLine((rec.name || 'MCP') + ': ' + (tool.description || tool.name), 500),
        parameters: schemaOf(tool.inputSchema),
        available: avail(String(tool.name)),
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
        available: avail('read_resource'),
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

  async function listOptional(sess, method, field, opt) {
    try { return await R().listPaged(sess, method, field, opt); }
    catch (e) { if (e && e.code === -32601) return []; throw e; }
  }
  async function readResource(id, uri, opt) {
    var rec = byId(id), st = status[id];
    if (!rec || !rec.on || !st || st.state !== 'ok' || !st.sess) throw new Error('MCP server is not connected');
    var msg = await R().rpcSession(st.sess, 'resources/read', { uri: String(uri || '') }, opt);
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
    var msg = await R().rpcSession(st.sess, 'prompts/get', params, opt);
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
  async function approveCall(rec, meta, remoteName, args, ctx) {
    if (!needsApproval(rec, meta, remoteName)) return true;
    var info = { kind: 'mcp', server: rec.name, tool: remoteName, args: args || {}, readOnly: !!(meta && meta.readOnly), preset: rec.preset || 'custom' };
    try { info.preview = JSON.stringify(args || {}, null, 2); } catch (e) { info.preview = ''; }
    try { return ctx.approve ? !!(await ctx.approve(info)) : false; } catch (e2) { return false; }
  }
  async function runResourceTool(id, uri, ctx) {
    ctx = ctx || {};
    var rec = byId(id), st = status[id];
    if (!rec || !rec.on || !st || st.state !== 'ok' || !st.sess) return 'MCP server is not connected';
    if (rec.disabledTools && rec.disabledTools.indexOf('read_resource') >= 0) return 'Tool is disabled in Connectors';
    if (!(await approveCall(rec, { readOnly: true }, 'read_resource', { uri: uri || '' }, ctx))) return 'User denied';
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
    if (!(await approveCall(rec, meta, remoteName, args, ctx))) return 'User denied';
    try {
      var msg = await R().rpcSession(st.sess, 'tools/call', { name: remoteName, arguments: args && typeof args === 'object' && !Array.isArray(args) ? args : {} }, { signal: ctx.signal });
      var res = resultOf(msg && msg.result);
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
    await R().handshake(sess, opt);
    var raw = await R().listPaged(sess, 'tools/list', 'tools', opt), tools = [];
    raw.forEach(function (t) { if (t && typeof t.name === 'string' && t.name) tools.push(t); });
    var resList = sess.capabilities && sess.capabilities.resources ? await listOptional(sess, 'resources/list', 'resources', opt) : [];
    var promptList = sess.capabilities && sess.capabilities.prompts ? await listOptional(sess, 'prompts/list', 'prompts', opt) : [];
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
    sync: sync, servers: servers,
    resources: function () { return flattenOk('resources'); },
    prompts: function () { return flattenOk('prompts'); },
    readResource: readResource, getPrompt: getPrompt,
    get: byId, upsert: upsert, remove: remove,
    setOn: setOn, setAlways: setAlways, setMode: setMode,
    setToolEnabled: setToolEnabled, setToolApproval: setToolApproval,
    onChange: function (fn) { if (typeof fn === 'function') subs.push(fn); },
    toolName: toolName, textOf: textOf, resultOf: resultOf
  };
})();
