/* Agent — app/gui/mcpdlg.js: Add / Edit Connector & MCP dialog (#mcpDlg, AG44, AG46, AG48, AG49). HR.mcpDlg.
   Handles preset selection, relay base + PIN URL assembly, masked preview, approval mode / Always allow sync,
   custom headers, validation, and saving via HR.mcp.upsert(). */
HR.mcpDlg = (function () {
  var editing = '', lastDefUrl = '', lastDefName = '';
  function conn() { return HR.connectors || null; }
  function $(id) { return document.getElementById(id); }
  function close() {
    var d = $('mcpDlg');
    try { if (d && d.open) d.close(); } catch (e) {}
  }
  function syncAlwaysUi(mode) {
    var sw = $('mcpAlways'), sel = $('mcpMode');
    if (sel && sel.value !== mode) sel.value = mode;
    if (sw) sw.setAttribute('aria-checked', mode === 'always' ? 'true' : 'false');
  }
  function updateUrlPreview() {
    var pEl = $('mcpPreset'), urlEl = $('mcpUrl'), pinEl = $('mcpPin'), prevEl = $('mcpUrlPreview');
    if (!pEl || !urlEl || !prevEl || !conn()) return;
    var p = conn().get(pEl.value);
    if (!p.needsPin) { prevEl.textContent = ''; return; }
    var res = conn().buildUrl(p.id, urlEl.value, pinEl ? pinEl.value : '');
    if (res.url) {
      var prefix = p.pathPrefix || '/mcp/';
      var masked = prefix === '/mcp/' && res.pin ? res.url.replace('/mcp/' + encodeURIComponent(res.pin), '/mcp/••••') : res.url;
      prevEl.textContent = 'Endpoint: ' + masked;
    } else prevEl.textContent = res.error || '';
  }
  function applyPresetUi(fillDefault) {
    var pEl = $('mcpPreset'), nameEl = $('mcpName'), urlEl = $('mcpUrl'), pinRow = $('mcpPinRow');
    var pinEl = $('mcpPin'), hintEl = $('mcpPresetHint'), hdrEl = $('mcpHeaders');
    if (!pEl || !conn()) return;
    var p = conn().get(pEl.value);
    if (hintEl) hintEl.textContent = p.hint || '';
    if (nameEl) {
      var curName = nameEl.value.trim();
      if (fillDefault && (!curName || curName === lastDefName)) nameEl.value = p.defaultName || '';
      lastDefName = p.defaultName || '';
    }
    if (urlEl) {
      urlEl.placeholder = p.placeholderUrl || 'https://example.com/mcp';
      urlEl.setAttribute('aria-label', p.urlLabel || 'Server URL');
      var cur = urlEl.value.trim();
      if (fillDefault && (!cur || cur === lastDefUrl)) urlEl.value = p.defaultUrl || '';
      lastDefUrl = p.defaultUrl || '';
    }
    if (pinEl) {
      pinEl.placeholder = p.pinPlaceholder || 'PIN';
      pinEl.setAttribute('aria-label', p.pinLabel || 'Connector PIN');
      pinEl.type = p.pathPrefix === '/stdio-mcp/' ? 'text' : 'password';
    }
    if (pinRow) pinRow.hidden = !p.needsPin;
    if (hdrEl && !hdrEl.value.trim() && p.defaultHeader) hdrEl.placeholder = p.defaultHeader + ': your-key';
    updateUrlPreview();
  }
  function populatePresets() {
    var pEl = $('mcpPreset');
    if (!pEl || pEl.options.length || !conn()) return;
    conn().list().forEach(function (p) {
      var opt = document.createElement('option');
      opt.value = p.id;
      opt.textContent = p.label;
      pEl.appendChild(opt);
    });
  }
  function open(s) {
    var d = $('mcpDlg'); if (!d) return;
    populatePresets();
    editing = s ? s.id : '';
    var full = s && HR.mcp.get ? HR.mcp.get(s.id) : null;
    var presetId = (full && full.preset) || (s && s.preset) || 'custom';
    var pEl = $('mcpPreset');
    if (pEl) pEl.value = conn() ? conn().get(presetId).id : 'custom';
    $('mcpTitle').textContent = s ? 'Edit connector' : 'Add connector';
    $('mcpName').value = s ? s.name : '';
    var urlVal = full ? full.url : (s ? s.url : '');
    var pinVal = full && full.pin ? full.pin : '';
    if (conn() && conn().get(presetId).needsPin && urlVal) {
      var parsed = conn().buildUrl(presetId, urlVal, pinVal);
      if (parsed.baseUrl) urlVal = parsed.baseUrl;
      if (parsed.pin && !pinVal) pinVal = parsed.pin;
    }
    $('mcpUrl').value = urlVal;
    var pinEl = $('mcpPin');
    if (pinEl) pinEl.value = pinVal;
    $('mcpKey').value = full && full.key ? full.key : '';
    var hdrEl = $('mcpHeaders'), hdrBox = $('mcpHeadersBox');
    var hdrText = full && full.headers && conn() ? conn().formatHeaders(full.headers) : '';
    if (hdrEl) hdrEl.value = hdrText;
    if (hdrBox) hdrBox.open = !!hdrText;
    syncAlwaysUi((full && full.mode) || (full && full.always ? 'always' : 'ask'));
    $('mcpFormHint').textContent = '';
    lastDefUrl = conn() ? (conn().get(presetId).defaultUrl || '') : '';
    lastDefName = conn() ? (conn().get(presetId).defaultName || '') : '';
    applyPresetUi(!s);
    d.showModal();
    $('mcpName').focus();
  }
  function save(e) {
    if (e && e.preventDefault) e.preventDefault();
    var pEl = $('mcpPreset'), presetId = pEl ? pEl.value : 'custom';
    var name = $('mcpName').value.trim(), rawUrl = $('mcpUrl').value.trim();
    var pinEl = $('mcpPin'), rawPin = pinEl ? pinEl.value.trim() : '';
    var key = $('mcpKey').value.trim(), hdrEl = $('mcpHeaders'), hint = $('mcpFormHint');
    if (!name) { hint.textContent = 'Add a name.'; return; }
    var url = rawUrl, savedPin = '';
    if (conn()) {
      var built = conn().buildUrl(presetId, rawUrl, rawPin);
      if (built.error) { hint.textContent = built.error; return; }
      url = built.url;
      savedPin = built.pin || '';
    } else {
      if (!/^https?:\/\//i.test(url)) { hint.textContent = 'URL must start with http:// or https://.'; return; }
      try {
        var u = new URL(url);
        if (u.protocol !== 'http:' && u.protocol !== 'https:') throw new Error('bad');
      } catch (err) { hint.textContent = 'That URL is not valid.'; return; }
    }
    var prev = editing && HR.mcp.get ? HR.mcp.get(editing) : null;
    var modeEl = $('mcpMode'), always = $('mcpAlways').getAttribute('aria-checked') === 'true';
    var mode = modeEl ? modeEl.value : (always ? 'always' : 'ask');
    if (mode !== 'always' && always) mode = 'always';
    var headers = hdrEl && conn() ? conn().normalizeHeaders(hdrEl.value) : (prev && prev.headers) || {};
    HR.mcp.upsert({
      id: editing || '', name: name, url: url, preset: presetId, pin: savedPin,
      key: key, headers: headers, on: prev ? prev.on : true,
      always: mode === 'always', mode: mode,
      disabledTools: prev ? prev.disabledTools : [],
      toolAllow: prev ? prev.toolAllow : {}
    });
    close();
    HR.mcp.sync();
  }
  function init() {
    var dlg = $('mcpDlg');
    if (!dlg) return;
    populatePresets();
    $('mcpForm').onsubmit = save;
    $('mcpCancel').onclick = close;
    var pEl = $('mcpPreset');
    if (pEl) pEl.onchange = function () { applyPresetUi(true); };
    var urlEl = $('mcpUrl'), pinEl = $('mcpPin');
    if (urlEl) urlEl.oninput = updateUrlPreview;
    if (pinEl) pinEl.oninput = updateUrlPreview;
    var modeEl = $('mcpMode');
    if (modeEl) modeEl.onchange = function () { syncAlwaysUi(modeEl.value); };
    $('mcpAlways').onclick = function () {
      var b = $('mcpAlways');
      syncAlwaysUi(b.getAttribute('aria-checked') === 'true' ? 'ask' : 'always');
    };
    dlg.addEventListener('click', function (ev) { if (ev.target === dlg) close(); });
  }
  return { init: init, open: open, close: close };
})();
