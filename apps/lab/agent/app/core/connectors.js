/* Agent — app/core/connectors.js: MCP connector presets, custom header sanitization, and prompt summary (AG46, AG48). HR.connectors.
   Pure browser JS, no network calls, no secrets emitted into summaries or logs. */
HR.connectors = (function () {
  var MAX_HEADERS = 16;
  var RESERVED = {
    'content-type': 1, 'accept': 1, 'mcp-session-id': 1, 'mcp-protocol-version': 1,
    'host': 1, 'content-length': 1, 'connection': 1, 'origin': 1
  };
  var PRESETS = [
    {
      id: 'custom', label: 'Custom HTTP MCP',
      hint: 'Any remote MCP server over Streamable HTTP.',
      urlLabel: 'Server URL', placeholderUrl: 'https://example.com/mcp',
      defaultUrl: '', needsPin: false, needsKey: false, defaultHeader: '', pathPrefix: ''
    },
    {
      id: 'huggingface', label: 'Hugging Face MCP',
      hint: 'Official Hugging Face Hub MCP (works anonymously or with an HF Bearer token).',
      defaultName: 'Hugging Face',
      urlLabel: 'Server URL', placeholderUrl: 'https://hf.co/mcp',
      defaultUrl: 'https://hf.co/mcp', needsPin: false, needsKey: false, defaultHeader: '', pathPrefix: ''
    },
    {
      id: 'web_mcp', label: 'Web MCP (Browser Folder)',
      hint: 'Connects to a Hub Web MCP tab through /mcp/<PIN>.',
      urlLabel: 'Relay base URL', placeholderUrl: 'https://debian.tail94ffdb.ts.net',
      defaultUrl: 'https://debian.tail94ffdb.ts.net', needsPin: true, pinLabel: 'PIN', pinPlaceholder: 'PIN',
      needsKey: false, defaultHeader: '', pathPrefix: '/mcp/'
    },
    {
      id: 'hub_relay', label: 'Hub Relay (RL1)',
      hint: 'Local or Tailscale RL1 relay exposing /mcp/<PIN>.',
      urlLabel: 'Relay base URL', placeholderUrl: 'http://127.0.0.1:8787',
      defaultUrl: 'http://127.0.0.1:8787', needsPin: true, pinLabel: 'PIN', pinPlaceholder: 'PIN',
      needsKey: false, defaultHeader: '', pathPrefix: '/mcp/'
    },
    {
      id: 'local_stdio', label: 'Local Stdio Bridge (RL1)',
      hint: 'Connects to a local CLI MCP server bridged by RL1 (/stdio-mcp/<name>).',
      urlLabel: 'Relay base URL', placeholderUrl: 'http://127.0.0.1:8787',
      defaultUrl: 'http://127.0.0.1:8787', needsPin: true, pinLabel: 'Server slug', pinPlaceholder: 'Server slug (e.g. fs)',
      needsKey: false, defaultHeader: '', pathPrefix: '/stdio-mcp/'
    },
    {
      id: 'bearer_api', label: 'Hosted MCP (Bearer token)',
      hint: 'Remote MCP server authenticating with Authorization: Bearer.',
      urlLabel: 'Server URL', placeholderUrl: 'https://api.example.com/mcp',
      defaultUrl: '', needsPin: false, needsKey: true, defaultHeader: '', pathPrefix: ''
    },
    {
      id: 'api_key_header', label: 'Header-Key MCP',
      hint: 'Remote MCP server authenticating with a custom header (for example X-API-Key).',
      urlLabel: 'Server URL', placeholderUrl: 'https://api.example.com/mcp',
      defaultUrl: '', needsPin: false, needsKey: false, defaultHeader: 'X-API-Key', pathPrefix: ''
    }
  ];

  function list() {
    return PRESETS.map(function (p) { return Object.assign({}, p); });
  }
  function get(id) {
    var k = String(id || 'custom').trim(), i;
    for (i = 0; i < PRESETS.length; i++) if (PRESETS[i].id === k) return Object.assign({}, PRESETS[i]);
    return Object.assign({}, PRESETS[0]);
  }
  function validHttp(url) {
    if (!/^https?:\/\//i.test(url || '')) return false;
    try {
      var u = new URL(url);
      return u.protocol === 'http:' || u.protocol === 'https:';
    } catch (e) { return false; }
  }
  function escRe(s) { return String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }
  function buildUrl(presetId, urlOrBase, pin) {
    var p = get(presetId), rawUrl = String(urlOrBase || '').trim().slice(0, 2000), rawPin = String(pin || '').trim().slice(0, 128);
    if (!rawUrl) return { url: '', baseUrl: '', pin: rawPin, error: p.needsPin ? 'Add a relay base URL.' : 'URL must start with http:// or https://.' };
    if (!validHttp(rawUrl)) return { url: '', baseUrl: rawUrl, pin: rawPin, error: 'URL must start with http:// or https://.' };
    if (!p.needsPin) return { url: rawUrl, baseUrl: rawUrl, pin: '', error: '' };
    var prefix = p.pathPrefix || '/mcp/', stem = prefix.slice(0, -1);
    var u = new URL(rawUrl), path = u.pathname.replace(/\/+$/, '');
    var fullRe = new RegExp(escRe(prefix) + '[^/]+$'), stemRe = new RegExp(escRe(stem) + '$');
    if (fullRe.test(path)) {
      if (!rawPin) return { url: u.origin + path, baseUrl: u.origin + path.replace(fullRe, ''), pin: decodeURIComponent(path.split('/').pop()), error: '' };
      path = path.replace(fullRe, '');
    } else if (stemRe.test(path)) {
      path = path.slice(0, -stem.length);
    }
    var missMsg = prefix === '/stdio-mcp/' ? 'Add a server slug.' : 'Add a PIN.';
    if (!rawPin) return { url: '', baseUrl: u.origin + path, pin: '', error: missMsg };
    if (/[\r\n\s/]/.test(rawPin)) return { url: '', baseUrl: u.origin + path, pin: rawPin, error: (prefix === '/stdio-mcp/' ? 'Server slug' : 'PIN') + ' cannot contain spaces or slashes.' };
    var built = u.origin + path + prefix + encodeURIComponent(rawPin);
    if (!validHttp(built)) return { url: '', baseUrl: u.origin + path, pin: rawPin, error: 'That URL is not valid.' };
    return { url: built, baseUrl: u.origin + path, pin: rawPin, error: '' };
  }
  function parsePair(line, out, seen) {
    var s = String(line || '').trim();
    if (!s || s.charAt(0) === '#') return;
    var idx = s.indexOf(':');
    if (idx <= 0) return;
    var name = s.slice(0, idx).trim().slice(0, 128);
    var val = s.slice(idx + 1).trim().replace(/[\r\n]+/g, ' ').slice(0, 1000);
    if (!name || !val || !/^[!#$%&'*+\-.^_`|~0-9A-Za-z]+$/.test(name)) return;
    var low = name.toLowerCase();
    if (RESERVED[low]) return;
    if (seen[low]) delete out[seen[low]];
    else if (Object.keys(out).length >= MAX_HEADERS) return;
    seen[low] = name;
    out[name] = val;
  }
  function normalizeHeaders(input) {
    var out = {}, seen = {};
    if (!input) return out;
    if (typeof input === 'string') {
      input.split(/\r?\n/).forEach(function (line) { parsePair(line, out, seen); });
      return out;
    }
    if (typeof input === 'object' && !Array.isArray(input)) {
      Object.keys(input).forEach(function (k) {
        if (input[k] != null) parsePair(k + ': ' + String(input[k]), out, seen);
      });
    }
    return out;
  }
  function formatHeaders(headers) {
    var h = normalizeHeaders(headers);
    return Object.keys(h).map(function (k) { return k + ': ' + h[k]; }).join('\n');
  }
  function modeLabel(mode, always) {
    var m = mode || (always ? 'always' : 'ask');
    if (m === 'always') return 'always allow';
    if (m === 'readonly') return 'auto read-only';
    return 'ask';
  }
  function promptSummary(rows) {
    if (!Array.isArray(rows) || !rows.length) return '';
    var active = [];
    rows.forEach(function (s) {
      if (!s || !s.on || s.state !== 'ok' || !Array.isArray(s.tools)) return;
      var count = s.tools.filter(function (t) { return t && t.enabled !== false; }).length;
      if (!count) return;
      active.push(String(s.name || 'MCP') + ' (' + count + ' tool' + (count === 1 ? '' : 's') + ', ' + modeLabel(s.mode, s.always) + ')');
    });
    if (!active.length) return '';
    return 'Connected MCP / Connectors: ' + active.join('; ') + '.';
  }

  return {
    list: list, get: get, buildUrl: buildUrl, validHttp: validHttp,
    normalizeHeaders: normalizeHeaders, formatHeaders: formatHeaders,
    modeLabel: modeLabel, promptSummary: promptSummary
  };
})();
