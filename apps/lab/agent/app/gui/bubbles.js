/* Agent — app/gui/bubbles.js: chat views (HR.view). bubble(m) -> {paint(live), el} for user / assistant messages:
   plain text with ``` code blocks, folded Thinking box (<think>…</think> or Ollama 'thinking'), stats line, tool-call chips.
   tool(m) -> {done(ok,text,ms)}: folded 🔧 chip with args + result preview. note(text, cls), hello() (+ folder hint, HR4), errorCard(e) (Ollama help; HR6 online provider key / URL errors;
   AG2 kind 'download' -> the Browser model card, HR.bcard). AG5: each user / assistant bubble gets HR.edit actions. AG9: Show thinking live (thinkLive) keeps the Thinking box open
   while thinking streams and folds it when the answer starts (a tap on it leaves it to the user).
   AG7: tool(m).live(text) streams shell output into the chip; write_file chips get ↶ Undo write (undoBtn, HR.trash).
   AG11: m.images (photo thumbs) / m.image (made picture + ⬇ Download) above the text.
   AG10: inside the Hub, key / URL errors say Hub › API Keys and get an Open button (hubBtn). */
HR.view = (function () {
  var log;
  function el(tag, cls, txt) { var e = document.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; }
  function rich(box, text) {
    box.innerHTML = '';
    String(text || '').split(/```/).forEach(function (part, i) {
      if (i % 2) { var nl = part.indexOf('\n'), pre = el('pre', 'code'); pre.appendChild(el('code', null, nl >= 0 ? part.slice(nl + 1) : part)); box.appendChild(pre); }
      else if (part) box.appendChild(el('div', 'txt', part));
    });
  }
  function bottom(force) { if (force || log.scrollHeight - log.scrollTop - log.clientHeight < 140) log.scrollTop = log.scrollHeight; }
  function short(v, n) { var s = typeof v === 'string' ? v : JSON.stringify(v); return s.length > n ? s.slice(0, n) + '…' : s; }
  function bubble(m) {
    var b = el('div', 'msg ' + m.role), think = el('details', 'think'), sum = el('summary', null, 'Thinking'),
      tb = el('div', 'think-body'), body = el('div', 'body'), calls = el('div', 'calls'), stat = el('div', 'stat');
    think.append(sum, tb); think.hidden = true;
    var auto = 0, user = false;   /* AG9 thinkLive: 1 = we opened it while thinking streams; a tap on the summary hands control to the user */
    sum.addEventListener('click', function () { user = true; });
    if (m.role === 'assistant') b.append(think);
    var pics = (m.images || []).concat(m.image ? [m.image] : []);   /* AG11: photo thumbs (user) or the made picture (assistant) */
    if (pics.length) { var pr = el('div', 'pics' + (m.image ? ' big' : '')); pics.forEach(function (x) { var im = new Image(); im.src = 'data:image/jpeg;base64,' + x; im.alt = m.image ? 'Made picture' : 'Photo'; pr.appendChild(im); });
      if (m.image) { var dl = el('a', 'hb wide dl', '⬇ Download'); dl.href = 'data:image/jpeg;base64,' + m.image; dl.download = 'agent-image-' + Date.now() + '.jpg'; pr.appendChild(dl); }
      b.append(pr); }
    b.append(body, calls, stat); log.appendChild(b);
    function paint(live) {
      var sp = HR.msgs.splitThink(m.raw != null ? m.raw : m.content);
      var th = [m.thinkField != null ? m.thinkField : (m.raw == null ? m.thinking : ''), sp.thinking].filter(Boolean).join('\n');
      if (m.role === 'assistant') { m.content = sp.content; m.thinking = th; }
      var thinkingNow = !!live && (sp.open || (!!m.thinkField && !sp.content));
      think.hidden = !th; tb.textContent = th; think.classList.toggle('live', thinkingNow);
      sum.textContent = thinkingNow ? 'Thinking…' : 'Thinking · ' + th.length + ' chars';
      if (HR.set.get('thinkLive') !== 'off' && !user) {
        if (thinkingNow && !think.open) { think.open = true; auto = 1; }
        else if (!thinkingNow && auto) { think.open = false; auto = 0; }
        if (thinkingNow) tb.scrollTop = tb.scrollHeight;
      }
      var tc = m.tool_calls || [];
      rich(body, m.content || (live || tc.length ? '' : '(empty reply)'));
      if (live && !m.content && !th) body.appendChild(el('span', 'dots', '•••'));
      calls.innerHTML = ''; tc.forEach(function (c) { var f = c.function || {}; calls.appendChild(el('span', 'call', '🔧 ' + f.name + '(' + short(f.arguments || {}, 60) + ')')); });
      var s = m.stats; stat.textContent = s ? [s.tokens ? s.tokens + ' tokens' : '', s.tps ? s.tps.toFixed(1) + ' tok/s' : '', s.sec ? s.sec.toFixed(1) + ' s' : '', s.note || ''].filter(Boolean).join(' · ') : '';
      stat.hidden = !stat.textContent;
    }
    paint(false); bottom(m.role === 'user'); if (HR.edit) HR.edit.attach(m, b, body);   /* AG5 actions */
    return { paint: paint, el: b };
  }
  function tool(m) {
    var d = el('details', 'tool run'), s = el('summary', null, '🔧 ' + m.tool_name + ' · running…'), pre = el('pre', 'tool-body'), imgs = el('div', 'tool-imgs');
    imgs.hidden = true; d.append(s, pre, imgs); log.appendChild(d);
    function paintImages() {
      imgs.innerHTML = '';
      var arr = Array.isArray(m.images) ? m.images : [];
      imgs.hidden = !arr.length;
      arr.forEach(function (x, i) {
        if (!x || !x.data || !x.mimeType) return;
        var im = new Image(); im.className = 'tool-img';
        im.src = 'data:' + x.mimeType + ';base64,' + x.data;
        im.alt = 'Tool output image ' + (i + 1);
        imgs.appendChild(im);
      });
    }
    function live(text) {   /* AG7 live shell output */
      var t = String(text || ''), lastLine = t.trimEnd().split('\n').pop() || '';
      s.textContent = '🔧 ' + m.tool_name + ' · running… ' + short(lastLine, 60); pre.textContent = t.length > 4000 ? '…' + t.slice(-4000) : t; d.classList.add('live');
      if (!d.open && t) d.open = true; pre.scrollTop = pre.scrollHeight; bottom();
    }
    function done(ok, text, ms, auto) {
      d.className = 'tool ' + (ok ? 'ok' : 'err'); d.open = !!(m.images && m.images.length);
      s.textContent = '🔧 ' + m.tool_name + ' ' + (ok ? '✓' : '✕') + ' · ' + Math.round(ms) + ' ms' + (auto ? ' · auto' : '') + ' · ' + short(text.replace(/\s+/g, ' '), 70);
      pre.textContent = 'args: ' + JSON.stringify(m.args || {}) + '\n\n' + short(text, 2000);
      paintImages();
      if (m.undo) undoBtn(d, m.undo);
      bottom();
    }
    if (m.content != null && m.ok != null) done(m.ok, m.content, m.ms || 0);
    bottom();
    return { done: done, live: live };
  }
  /* AG7: Undo for a write_file (HR.trash); the tool message keeps .undo so it survives a reload */
  function undoBtn(host, u) {
    if (host._undo) host._undo.remove();   /* a chip (<details>) gets it right below, so it shows while folded */
    var b = el('button', 'hb wide undo', u.done ? 'Undone ✓' : '↶ Undo write'); b.type = 'button'; b.disabled = !!u.done;
    b.title = u.backup ? 'Put back the old ' + u.path + ' (from ' + u.backup + ')' : 'Remove ' + u.path + ' (it was new; a copy goes to agent/trash/)';
    b.onclick = function (e) {
      e.preventDefault(); e.stopPropagation(); if (!HR.fs.ready()) { note('Connect the folder first (📁) to undo.'); return; }
      b.disabled = true;
      HR.trash.undo(u).then(function (t) { b.textContent = 'Undone ✓'; HR.msgs.save(); HR.steps.note('↶ ' + t); HR.logs.note('↶ Undo: ' + t); [].forEach.call(document.querySelectorAll('.undo'), function (x) { if (x !== b && x._u === u) { x.textContent = 'Undone ✓'; x.disabled = true; } }); },
        function (err) { b.disabled = false; note('Undo failed: ' + (err && err.message || err), 'err'); });
    };
    b._u = u; host._undo = b; if (host.tagName === 'DETAILS') host.insertAdjacentElement('afterend', b); else host.appendChild(b); return b;
  }
  function note(text, cls) { var n = el('div', 'note' + (cls ? ' ' + cls : ''), text); log.appendChild(n); bottom(); return n; }
  function hello() {
    var h = el('div', 'hello');
    /* (before AG45) h.append(el('div', 'hello-ico', '🧪'), el('div', 'hello-t', 'Agent'), el('div', 'hello-s', 'Chat with Ollama, an online provider, or the built-in Browser model. Models can call tools; every model and tool call shows in Steps.')); */
    var ico = el('img', 'hello-ico'); ico.src = 'agent_icon.png'; ico.alt = ''; ico.width = 44; ico.height = 44;
    h.append(ico, el('div', 'hello-t', 'Agent'), el('div', 'hello-s', 'Chat with Ollama, an online provider, or the built-in Browser model. Models can call tools; every model and tool call shows in Steps.'));
    h.appendChild(el('div', 'hello-f')); log.appendChild(h); folderHint();
  }
  function folderHint() {
    var f = log.querySelector('.hello-f'), s = HR.fs.state(); if (!f) return;
    f.textContent = s === 'ready' ? '📁 ' + HR.fs.name() + ': chats saved to agent/chats/, memory in agent/memory/, system prompt in agent/prompts/system.md.'
      : s === 'unsupported' ? 'History stays in this tab. Folder logs and memory need desktop Chrome or Edge.'
      : 'No folder: history stays in this tab only. Pick a folder (📁) to save daily chat logs, memory notes and an editable system prompt.';
  }
  function clearErrors() { [].forEach.call(log.querySelectorAll('.ecard'), function (c) { c.remove(); }); }
  function code(t) { return el('code', null, t); }
  /* AG10: inside the Hub, key / base errors point to Hub › API Keys with an Open button */
  function inHub() { return !!(HR.hubKeys && HR.hubKeys.inHub()); }
  function where(local) { return inHub() ? 'Agent › API & Providers' : local; }   /* AG37: Agent's own page */
  function hubBtn(row, name) {
    if (!inHub() || !name) return; var b = el('button', 'hb wide hub-open', name === 'add-provider' ? 'Add provider' : 'Open API & Providers'); b.type = 'button';
    b.onclick = function () { HR.hubKeys.open(name); }; row.appendChild(b);
  }
  function infoCard(title, text, hubName) {   /* AG6: tool-side error card (e.g. Tavily 401 / 429 / out of credits) */
    var c = el('div', 'ecard'), x = el('button', 'hb', '✕'), row = el('div', 'ec-row'); x.type = 'button'; x.setAttribute('aria-label', 'Dismiss'); x.onclick = function () { c.remove(); };
    hubBtn(row, hubName); row.appendChild(x); c.append(el('div', 'ec-t', title), el('div', 'ec-b', text), row); log.appendChild(c); bottom(); return c;
  }
  function errorCard(e) {
    if (e && e.kind === 'download') { if (HR.bcard) HR.bcard.show(); return; }
    clearErrors(); var h = log.querySelector('.hello'); if (h) h.remove();
    var base = HR.models.base('ollama'), origin = location.origin === 'null' ? '*' : location.origin;
    var c = el('div', 'ecard'), t = el('div', 'ec-t'), p = el('div', 'ec-b');
    var prov = HR.models.id(), lab = HR.models.current().label, hubName = '';
    if (prov !== 'ollama' && e.kind !== 'abort') {
      var cb = HR.models.base(), kn = HR.hubKeys ? HR.models.hubName(prov, cb) : '';
      if (inHub() && !kn) kn = 'add-provider';
      if (e.kind === 'nokey' || e.kind === 'key') { hubName = kn; t.textContent = '🔑 ' + lab + ' needs an API key'; p.textContent = inHub() && kn ? kn === 'add-provider' ? 'Add a provider in Agent › API & Providers.' : 'Check the provider in Agent › API & Providers.' : 'Add it in Settings ⚙ → Model. It is stored only in this browser on this device.'; }
      else if (e.kind === 'unreachable') { t.textContent = '🔌 Can\'t reach ' + cb; p.textContent = 'Check the base URL (' + where('Settings ⚙ → Model') + ') and your connection. The provider must allow browser (CORS) requests; OpenAI, Groq, OpenRouter and Gemini do. ' + (e.message || ''); }
      else if (e.kind === 'empty') { t.textContent = '📦 No models listed'; p.textContent = 'Type a model name in Settings ⚙ → Model.'; }
      else {
        var bad = e.status === 401 || e.status === 403; if (bad) hubName = kn;
        t.textContent = (bad ? '🔑 API key rejected' : '⚠️ ' + lab + ' error') + (e.status ? ' (' + e.status + ')' : '');
        p.textContent = (bad ? 'Check the key in ' + where('Settings ⚙ → Model') + '. ' : '') + (e.message || String(e));
      }
    } else if (e.kind === 'unreachable') {
      t.textContent = '🔌 Can\'t reach Ollama at ' + base; hubName = 'ollama_url';
      var ol = el('ol'), li1 = el('li', null, 'Make sure Ollama is running: '), li2 = el('li', null, 'Allow this page\'s origin. Ollama blocks browser pages unless OLLAMA_ORIGINS includes ');
      li1.appendChild(code('ollama serve')); li2.appendChild(code(origin));
      ['Linux / macOS (terminal): OLLAMA_ORIGINS="' + origin + '" ollama serve', 'macOS app: launchctl setenv OLLAMA_ORIGINS "' + origin + '"  then restart Ollama',
        'Linux service: systemctl edit ollama  →  Environment="OLLAMA_ORIGINS=' + origin + '"  then restart', 'Windows: setx OLLAMA_ORIGINS "' + origin + '"  then quit and reopen Ollama']
        .forEach(function (x) { li2.appendChild(el('div', 'ec-cmd', x)); });
      ol.append(li1, li2, el('li', null, 'Check the Ollama URL in ' + where('Settings ⚙ → Model') + '. An https page can only reach http://localhost (not a LAN IP over http).')); p.appendChild(ol);
    } else if (e.kind === 'empty') { t.textContent = '📦 Ollama has no models'; p.append('Pull one in a terminal, e.g. ', code('ollama pull qwen3:4b'), ' then tap ↻.'); }
    else { t.textContent = '⚠️ Ollama error' + (e.status ? ' (' + e.status + ')' : ''); p.textContent = e.message || String(e); }
    var row = el('div', 'ec-row'), retry = el('button', 'hb wide', 'Retry'), x = el('button', 'hb', '✕');
    retry.type = x.type = 'button'; retry.onclick = function () { HR.model.load(); };
    x.setAttribute('aria-label', 'Dismiss'); x.onclick = function () { c.remove(); };
    row.appendChild(retry); hubBtn(row, hubName); row.appendChild(x); c.append(t, p, row); log.appendChild(c); bottom(true);
  }
  function init(l) { log = l; }
  return { init: init, el: el, undoBtn: undoBtn, infoCard: infoCard, bubble: bubble, tool: tool, note: note, hello: hello, folderHint: folderHint, errorCard: errorCard, clearErrors: clearErrors, bottom: bottom };
})();
