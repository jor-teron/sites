/* Agent — app/gui/mcpset.js: Settings → Connectors & MCP list (AG44, AG46, AG47, AG49). HR.mcpSet.
   Renders the server list, status dot, per-tool enable + approval selectors, and HR.confirm delete prompts.
   Delegates #mcpDlg form handling to HR.mcpDlg and #hubConnBox to HR.hubConnSet. */
HR.mcpSet = (function () {
  var listEl, openId = '';
  function el(tag, cls, txt) { var e = document.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; }
  function modeLabel(s) {
    if (HR.connectors && HR.connectors.modeLabel) return HR.connectors.modeLabel(s.mode, s.always);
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
    edit.onclick = function () { if (HR.mcpDlg) HR.mcpDlg.open(s); };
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
  function init() {
    listEl = document.getElementById('mcpList');
    if (!listEl || !HR.mcp) return;
    if (HR.mcpDlg) HR.mcpDlg.init();
    if (HR.hubConnSet) HR.hubConnSet.init();
    document.getElementById('btnMcpAdd').onclick = function () { if (HR.mcpDlg) HR.mcpDlg.open(null); };
    document.getElementById('btnMcpRefresh').onclick = function () {
      var b = document.getElementById('btnMcpRefresh');
      b.disabled = true;
      Promise.resolve(HR.mcp.sync()).then(function () { b.disabled = false; }, function () { b.disabled = false; });
    };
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
