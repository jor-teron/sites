/* Agent — app/gui/mcpset.js: Settings → Connectors & MCP (AG44, AG46). HR.mcpSet.
   Add / edit / delete a connector or remote MCP server (preset, URL/PIN, optional bearer key & custom headers),
   an on/off switch, a status dot, server approval mode (ask / read-only / always), and per-tool enable + approval.
   Refresh and the on/off switch call HR.mcp.sync(). Delete asks with HR.confirm (app/gui/confirm.js).
   Keys, PINs, and headers stay only in localStorage with the server list. No browser alert, confirm or prompt. */
HR.mcpSet = (function () {
  var listEl, editing = '', openId = '', lastDefUrl = '';
  function el(tag, cls, txt) { var e = document.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; }
  function conn() { return HR.connectors || null; }
  function modeLabel(s) {
    if (conn() && conn().modeLabel) return conn().modeLabel(s.mode, s.always);
    return s.always ? 'always allow' : s.mode === 'readonly' ? 'auto read-only' : 'ask';
  }
  function subText(s) {
    if (!s.on || s.state === 'off') return 'Off';
    if (s.state === 'wait') return 'Checking…';
    if (s.state === 'err') return s.reason || 'Not connected';
    var total = (s.tools && s.tools.length) || 0;
    var active = (s.tools || []).filter(function (t) { return t && t.enabled !== false; }).length;
    var countText = active === total ? (total + ' tool' + (total === 1 ? '' : 's')) : (active + '/' + total + ' tools');
    var extra = [modeLabel(s)];
    var rc = (s.resources && s.resources.length) || 0, pc = (s.prompts && s.prompts.length) || 0;
    if (rc) extra.push(rc + ' resource' + (rc === 1 ? '' : 's'));
    if (pc) extra.push(pc + ' prompt' + (pc === 1 ? '' : 's'));
    if (s.hasHeaders) extra.push('custom headers');
    return 'Connected · ' + countText + ' · ' + extra.join(' · ');
  }
  function toolsBox(s) {
    var box = el('div', 'mcp-tools');
    if (!s.tools || !s.tools.length) {
      box.appendChild(el('p', 'hint', s.state === 'ok' ? 'This connector has no tools.' : 'No tool list yet.'));
      return box;
    }
    var ul = document.createElement('ul');
    s.tools.forEach(function (t) {
      var li = el('li', 'mcp-trow');
      var cb = document.createElement('input');
      cb.type = 'checkbox';
      cb.className = 'mcp-tchk';
      cb.checked = t.enabled !== false;
      cb.setAttribute('aria-label', 'Enable ' + (t.name || 'tool'));
      cb.onchange = function () { if (HR.mcp.setToolEnabled) HR.mcp.setToolEnabled(s.id, t.name, cb.checked); };
      var body = el('div', 'mcp-tbody');
      var b = document.createElement('b');
      b.textContent = t.name || '';
      body.appendChild(b);
      if (t.readOnly) body.appendChild(el('span', 'mcp-badge', 'read-only'));
      if (t.description) body.appendChild(document.createTextNode(' — ' + t.description));
      var sel = el('select', 'mcp-tmode');
      sel.setAttribute('aria-label', 'Approval for ' + (t.name || 'tool'));
      [['inherit', 'Inherit'], ['ask', 'Ask'], ['always', 'Auto']].forEach(function (pair) {
        var opt = document.createElement('option');
        opt.value = pair[0];
        opt.textContent = pair[1];
        sel.appendChild(opt);
      });
      sel.value = (t.allow === 'ask' || t.allow === 'always') ? t.allow : 'inherit';
      sel.onchange = function () { if (HR.mcp.setToolApproval) HR.mcp.setToolApproval(s.id, t.name, sel.value); };
      li.append(cb, body, sel);
      ul.appendChild(li);
    });
    box.appendChild(ul);
    if (s.resources && s.resources.length) {
      box.appendChild(el('p', 'hint', 'Resources (' + s.resources.length + '): ' + s.resources.map(function (r) { return r.name || r.uri; }).join(', ')));
    }
    if (s.prompts && s.prompts.length) {
      box.appendChild(el('p', 'hint', 'Prompts (' + s.prompts.length + '): ' + s.prompts.map(function (p) { return p.name; }).join(', ')));
    }
    return box;
  }
  function askDel(s) {
    if (!HR.confirm) return;
    HR.confirm('Delete connector "' + s.name + '"?', { danger: true, okText: 'Delete' }).then(function (yes) {
      if (!yes) return;
      if (openId === s.id) openId = '';
      HR.mcp.remove(s.id);
      HR.mcp.sync();
    });
  }
  function row(s) {
    var wrap = el('div', 'mcp-item'), line = el('div', 'mcp-row');
    var dot = el('span', 'mcp-dot' + (s.state === 'ok' ? ' ok' : s.state === 'err' ? ' err' : ''));
    dot.title = s.state === 'ok' ? 'Connected' : s.state === 'err' ? (s.reason || 'Error') : s.state === 'wait' ? 'Checking' : 'Off';
    var main = el('button', 'mcp-main');
    main.type = 'button';
    main.appendChild(el('div', 'mcp-name', s.name));
    main.appendChild(el('div', 'mcp-sub', subText(s)));
    main.setAttribute('aria-expanded', openId === s.id ? 'true' : 'false');
    main.onclick = function () { openId = openId === s.id ? '' : s.id; paint(); };
    var sw = el('button', 'tg');
    sw.type = 'button';
    sw.setAttribute('role', 'switch');
    sw.setAttribute('aria-checked', s.on ? 'true' : 'false');
    sw.setAttribute('aria-label', (s.on ? 'Turn off ' : 'Turn on ') + s.name);
    sw.onclick = function () { HR.mcp.setOn(s.id, !s.on); HR.mcp.sync(); };
    var edit = el('button', 'hb', 'Edit');
    edit.type = 'button';
    edit.onclick = function () { openForm(s); };
    var del = el('button', 'hb', 'Delete');
    del.type = 'button';
    del.onclick = function () { askDel(s); };
    line.append(dot, main, sw, edit, del);
    wrap.appendChild(line);
    if (openId === s.id) wrap.appendChild(toolsBox(s));
    return wrap;
  }
  function paint() {
    if (!listEl || !HR.mcp) return;
    var rows = HR.mcp.servers();
    while (listEl.firstChild) listEl.removeChild(listEl.firstChild);
    var stat = document.getElementById('mcpStat');
    if (!rows.length) {
      if (stat) stat.textContent = 'No connectors yet. Add Web MCP, Hub Relay, or a remote MCP server. Chat works normally with none.';
      return;
    }
    if (stat) stat.textContent = 'Enabled tools join the agent while connected. Expand a connector to toggle tools or set per-tool approval.';
    rows.forEach(function (s) { listEl.appendChild(row(s)); });
  }
  function close() {
    var d = document.getElementById('mcpDlg');
    try { if (d && d.open) d.close(); } catch (e) {}
  }
  function syncAlwaysUi(mode) {
    var sw = document.getElementById('mcpAlways'), sel = document.getElementById('mcpMode');
    if (sel && sel.value !== mode) sel.value = mode;
    if (sw) sw.setAttribute('aria-checked', mode === 'always' ? 'true' : 'false');
  }
  function updateUrlPreview() {
    var pEl = document.getElementById('mcpPreset'), urlEl = document.getElementById('mcpUrl'), pinEl = document.getElementById('mcpPin'), prevEl = document.getElementById('mcpUrlPreview');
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
    var pEl = document.getElementById('mcpPreset'), urlEl = document.getElementById('mcpUrl'), pinRow = document.getElementById('mcpPinRow');
    var pinEl = document.getElementById('mcpPin'), hintEl = document.getElementById('mcpPresetHint'), hdrEl = document.getElementById('mcpHeaders');
    if (!pEl || !conn()) return;
    var p = conn().get(pEl.value);
    if (hintEl) hintEl.textContent = p.hint || '';
    if (urlEl) {
      urlEl.placeholder = p.placeholderUrl || 'https://example.com/mcp';
      urlEl.setAttribute('aria-label', p.urlLabel || 'Server URL');
      var cur = urlEl.value.trim();
      if (fillDefault && (!cur || cur === lastDefUrl) && p.defaultUrl) urlEl.value = p.defaultUrl;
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
    var pEl = document.getElementById('mcpPreset');
    if (!pEl || pEl.options.length || !conn()) return;
    conn().list().forEach(function (p) {
      var opt = document.createElement('option');
      opt.value = p.id;
      opt.textContent = p.label;
      pEl.appendChild(opt);
    });
  }
  function openForm(s) {
    var d = document.getElementById('mcpDlg'); if (!d) return;
    populatePresets();
    editing = s ? s.id : '';
    var full = s && HR.mcp.get ? HR.mcp.get(s.id) : null;
    var presetId = (full && full.preset) || (s && s.preset) || 'custom';
    var pEl = document.getElementById('mcpPreset');
    if (pEl) pEl.value = conn() ? conn().get(presetId).id : 'custom';
    document.getElementById('mcpTitle').textContent = s ? 'Edit connector' : 'Add connector';
    document.getElementById('mcpName').value = s ? s.name : '';
    var urlVal = full ? full.url : (s ? s.url : '');
    var pinVal = full && full.pin ? full.pin : '';
    if (conn() && conn().get(presetId).needsPin && urlVal) {
      var parsed = conn().buildUrl(presetId, urlVal, pinVal);
      if (parsed.baseUrl) urlVal = parsed.baseUrl;
      if (parsed.pin && !pinVal) pinVal = parsed.pin;
    }
    document.getElementById('mcpUrl').value = urlVal;
    var pinEl = document.getElementById('mcpPin');
    if (pinEl) pinEl.value = pinVal;
    document.getElementById('mcpKey').value = full && full.key ? full.key : '';
    var hdrEl = document.getElementById('mcpHeaders');
    var hdrBox = document.getElementById('mcpHeadersBox');
    var hdrText = full && full.headers && conn() ? conn().formatHeaders(full.headers) : '';
    if (hdrEl) hdrEl.value = hdrText;
    if (hdrBox) hdrBox.open = !!hdrText;
    var mode = (full && full.mode) || (full && full.always ? 'always' : 'ask');
    syncAlwaysUi(mode);
    document.getElementById('mcpFormHint').textContent = '';
    lastDefUrl = conn() ? (conn().get(presetId).defaultUrl || '') : '';
    applyPresetUi(!s);
    d.showModal();
    document.getElementById('mcpName').focus();
  }
  function save(e) {
    if (e && e.preventDefault) e.preventDefault();
    var pEl = document.getElementById('mcpPreset');
    var presetId = pEl ? pEl.value : 'custom';
    var name = document.getElementById('mcpName').value.trim();
    var rawUrl = document.getElementById('mcpUrl').value.trim();
    var pinEl = document.getElementById('mcpPin');
    var rawPin = pinEl ? pinEl.value.trim() : '';
    var key = document.getElementById('mcpKey').value.trim();
    var hdrEl = document.getElementById('mcpHeaders');
    var hint = document.getElementById('mcpFormHint');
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
    var modeEl = document.getElementById('mcpMode');
    var always = document.getElementById('mcpAlways').getAttribute('aria-checked') === 'true';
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
  function paintHubConn() {
    if (!HR.hubConn) return;
    var st = HR.hubConn.status();
    var opfsBtn = document.getElementById('hcLocalOpfs'), wrBtn = document.getElementById('hcLocalWrite'), wrRow = document.getElementById('hcLocalWriteRow');
    var rfBtn = document.getElementById('hcRelayFetch'), rfBox = document.getElementById('hcRelayBox');
    var rfUrl = document.getElementById('hcRelayUrl'), rfTok = document.getElementById('hcRelayTok'), stat = document.getElementById('hcStat');
    if (opfsBtn) { opfsBtn.setAttribute('aria-checked', st.localOpfs ? 'true' : 'false'); opfsBtn.disabled = !st.hasOpfs; }
    if (wrRow) wrRow.hidden = !st.localOpfs || !st.hasOpfs;
    if (wrBtn) wrBtn.setAttribute('aria-checked', st.localWrite ? 'true' : 'false');
    if (rfBtn) rfBtn.setAttribute('aria-checked', st.relayFetch ? 'true' : 'false');
    if (rfBox) rfBox.hidden = !st.relayFetch;
    if (rfUrl && rfUrl.value !== st.relayUrl) rfUrl.value = st.relayUrl;
    if (rfTok && !rfTok.value && st.hasRelayToken) rfTok.placeholder = 'Saved (type to replace)';
    if (stat) stat.textContent = st.hasOpfs ? (HR.hubConn.promptSummary() || 'Off by default. Toggle on to expose Hub Local OPFS or RL1 Relay Fetch tools.') : 'Hub Local OPFS is unavailable in this browser.';
  }
  function initHubConn() {
    if (!HR.hubConn) return;
    var opfsBtn = document.getElementById('hcLocalOpfs'), wrBtn = document.getElementById('hcLocalWrite');
    var rfBtn = document.getElementById('hcRelayFetch'), rfUrl = document.getElementById('hcRelayUrl'), rfTok = document.getElementById('hcRelayTok');
    if (opfsBtn) opfsBtn.onclick = function () { HR.hubConn.save({ localOpfs: !HR.hubConn.status().localOpfs }); paintHubConn(); };
    if (wrBtn) wrBtn.onclick = function () { HR.hubConn.save({ localWrite: !HR.hubConn.status().localWrite }); paintHubConn(); };
    if (rfBtn) rfBtn.onclick = function () { HR.hubConn.save({ relayFetch: !HR.hubConn.status().relayFetch }); paintHubConn(); };
    if (rfUrl) rfUrl.oninput = function () { HR.hubConn.save({ relayUrl: rfUrl.value }); paintHubConn(); };
    if (rfTok) rfTok.oninput = function () { HR.hubConn.save({ relayToken: rfTok.value }); paintHubConn(); };
    paintHubConn();
  }
  function init() {
    listEl = document.getElementById('mcpList');
    if (!listEl || !HR.mcp) return;
    populatePresets();
    initHubConn();
    document.getElementById('btnMcpAdd').onclick = function () { openForm(null); };
    document.getElementById('btnMcpRefresh').onclick = function () {
      var b = document.getElementById('btnMcpRefresh');
      b.disabled = true;
      Promise.resolve(HR.mcp.sync()).then(function () { b.disabled = false; }, function () { b.disabled = false; });
    };
    document.getElementById('mcpForm').onsubmit = save;
    document.getElementById('mcpCancel').onclick = close;
    var pEl = document.getElementById('mcpPreset');
    if (pEl) pEl.onchange = function () { applyPresetUi(true); };
    var urlEl = document.getElementById('mcpUrl'), pinEl = document.getElementById('mcpPin');
    if (urlEl) urlEl.oninput = updateUrlPreview;
    if (pinEl) pinEl.oninput = updateUrlPreview;
    var modeEl = document.getElementById('mcpMode');
    if (modeEl) modeEl.onchange = function () { syncAlwaysUi(modeEl.value); };
    document.getElementById('mcpAlways').onclick = function () {
      var b = document.getElementById('mcpAlways');
      var next = b.getAttribute('aria-checked') === 'true' ? 'ask' : 'always';
      syncAlwaysUi(next);
    };
    var dlg = document.getElementById('mcpDlg');
    dlg.addEventListener('click', function (ev) { if (ev.target === dlg) close(); });
    HR.mcp.onChange(function () {
      var b = document.getElementById('btnMcpRefresh');
      if (b) b.disabled = false;
      paint();
    });
    var btn = document.getElementById('btnSet');
    if (btn) btn.addEventListener('click', paint);
    paint();
    HR.mcp.sync();
  }
  return { init: init, paint: paint };
})();
