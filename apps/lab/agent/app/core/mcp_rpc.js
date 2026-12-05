/* Agent — app/core/mcp_rpc.js: Streamable HTTP + SSE JSON-RPC 2.0 transport for MCP (AG44, AG49). HR.mcpRpc.
   One JSON-RPC 2.0 message per fetch POST. No local process bridge or sockets.
   Supports JSON and text/event-stream responses, Mcp-Session-Id tracking, protocol version fallback
   (2025-06-18 -> 2025-03-26 -> 2024-11-05), single-retry expired-session recovery, and paged lists. */
HR.mcpRpc = (function () {
  var MAX_TOOLS = 64, MAX_PAGES = 8;
  var PROTO = ['2025-06-18', '2025-03-26', '2024-11-05'];
  var nextId = 1;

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
  async function handshake(sess, opt) {
    var last, i, msg, ver;
    for (i = 0; i < PROTO.length; i++) {
      sess.sessionId = '';
      sess.protocolVersion = '';
      try {
        msg = await rpc(sess, 'initialize', {
          protocolVersion: PROTO[i],
          capabilities: {},
          clientInfo: { name: 'Agent', version: 'AG49' }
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

  return {
    parseJson: parseJson, oneLine: oneLine,
    rpc: rpc, rpcSession: rpcSession, handshake: handshake, listPaged: listPaged
  };
})();
