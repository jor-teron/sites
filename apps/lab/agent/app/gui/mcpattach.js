/* Agent — app/gui/mcpattach.js: Composer MCP Resource & Prompt picker (AG47). HR.mcpAttach.
   Shows #btnMcpCtx when any connected MCP server exposes resources or prompts.
   Tapping a resource reads it via HR.mcp.readResource() and attaches a removable chip above the composer.
   Tapping a prompt fetches it via HR.mcp.getPrompt() (asking for arguments via UiDialog.ask when needed) and inserts text. */
HR.mcpAttach = (function () {
  var btn, row, dlg, listEl, hintEl, items = [];
  function el(tag, cls, txt) { var e = document.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; }
  function hasAny() {
    if (!HR.mcp) return false;
    var r = HR.mcp.resources ? HR.mcp.resources() : [], p = HR.mcp.prompts ? HR.mcp.prompts() : [];
    return r.length > 0 || p.length > 0;
  }
  function refreshBtn() {
    if (!btn) return;
    btn.hidden = !hasAny();
    if (row) row.hidden = !items.length;
  }
  function paintChips() {
    if (!row) return;
    row.innerHTML = '';
    row.hidden = !items.length;
    items.forEach(function (it, i) {
      var chip = el('span', 'ctx-chip', '📄 ' + (it.name || it.uri));
      var x = el('button', 'hb', '✕');
      x.type = 'button';
      x.setAttribute('aria-label', 'Remove ' + (it.name || it.uri));
      x.onclick = function () { items.splice(i, 1); paintChips(); };
      chip.appendChild(x);
      row.appendChild(chip);
    });
  }
  function peekText() {
    if (!items.length) return '';
    return items.map(function (it) {
      return '<resource server="' + String(it.serverName || 'MCP') + '" uri="' + String(it.uri || '') + '">\n' + String(it.text || '') + '\n</resource>';
    }).join('\n\n');
  }
  function clear() { items = []; paintChips(); }
  function close() { try { if (dlg && dlg.open) dlg.close(); } catch (e) {} }
  async function pickResource(r) {
    if (hintEl) hintEl.textContent = 'Reading ' + (r.name || r.uri) + '…';
    try {
      var res = await HR.mcp.readResource(r.serverId, r.uri);
      items.push({ serverId: r.serverId, serverName: r.serverName, uri: r.uri, name: r.name || r.uri, text: res.text || '[empty]' });
      paintChips();
      close();
    } catch (e) {
      if (hintEl) hintEl.textContent = (e && e.message) || 'Could not read resource.';
    }
  }
  async function pickPrompt(p) {
    var args = {}, i, arg, val;
    var list = Array.isArray(p.arguments) ? p.arguments : [];
    for (i = 0; i < list.length; i++) {
      arg = list[i];
      if (!arg || !arg.name) continue;
      if (window.UiDialog && UiDialog.ask) {
        val = await UiDialog.ask({
          title: p.name,
          label: arg.name + (arg.required ? ' (required)' : ' (optional)') + (arg.description ? ' — ' + arg.description : ''),
          value: ''
        });
        if (val == null) return;
        if (String(val).trim()) args[arg.name] = String(val);
      }
    }
    if (hintEl) hintEl.textContent = 'Loading prompt ' + p.name + '…';
    try {
      var got = await HR.mcp.getPrompt(p.serverId, p.name, args);
      var input = document.getElementById('input');
      if (input && got && got.text) {
        input.value = input.value ? (input.value.trimEnd() + '\n\n' + got.text) : got.text;
        input.dispatchEvent(new Event('input'));
        input.focus();
      }
      close();
    } catch (e) {
      if (hintEl) hintEl.textContent = (e && e.message) || 'Could not load prompt.';
    }
  }
  function open() {
    if (!dlg || !listEl || !HR.mcp) return;
    listEl.innerHTML = '';
    if (hintEl) hintEl.textContent = '';
    var res = HR.mcp.resources ? HR.mcp.resources() : [], pr = HR.mcp.prompts ? HR.mcp.prompts() : [];
    if (!res.length && !pr.length) {
      listEl.appendChild(el('p', 'hint', 'No MCP resources or prompts available from connected servers.'));
    }
    if (pr.length) {
      listEl.appendChild(el('h3', null, 'Prompts'));
      pr.forEach(function (p) {
        var b = el('button', 'mcp-ctx-row');
        b.type = 'button';
        var left = el('div', null);
        left.appendChild(el('div', 'mcp-name', p.name));
        left.appendChild(el('div', 'mcp-ctx-meta', p.serverName + (p.description ? ' · ' + p.description : '')));
        b.append(left, el('span', 'mcp-badge', 'Prompt'));
        b.onclick = function () { pickPrompt(p); };
        listEl.appendChild(b);
      });
    }
    if (res.length) {
      listEl.appendChild(el('h3', null, 'Resources'));
      res.forEach(function (r) {
        var b = el('button', 'mcp-ctx-row');
        b.type = 'button';
        var left = el('div', null);
        left.appendChild(el('div', 'mcp-name', r.name || r.uri));
        left.appendChild(el('div', 'mcp-ctx-meta', r.serverName + ' · ' + r.uri));
        b.append(left, el('span', 'mcp-badge', r.mimeType || 'Resource'));
        b.onclick = function () { pickResource(r); };
        listEl.appendChild(b);
      });
    }
    dlg.showModal();
  }
  function init() {
    btn = document.getElementById('btnMcpCtx');
    row = document.getElementById('mcpCtxRow');
    dlg = document.getElementById('mcpCtxDlg');
    listEl = document.getElementById('mcpCtxList');
    hintEl = document.getElementById('mcpCtxHint');
    if (!btn || !dlg) return;
    btn.onclick = open;
    var x = document.getElementById('mcpCtxClose');
    if (x) x.onclick = close;
    dlg.addEventListener('click', function (ev) { if (ev.target === dlg) close(); });
    if (HR.mcp && HR.mcp.onChange) HR.mcp.onChange(refreshBtn);
    refreshBtn();
    paintChips();
  }
  return { init: init, peekText: peekText, clear: clear, refresh: refreshBtn };
})();
