/* AI 3D Builder — a3_dlg.js: in-app modal dialogs (no native alert/confirm/prompt). */

let allowDismiss = true;

function $(id) { return document.getElementById(id); }

export function close() {
  const dlg = $('dlg');
  if (dlg) dlg.hidden = true;
  if ($('dlgBody')) $('dlgBody').innerHTML = '';
  if ($('dlgActs')) $('dlgActs').innerHTML = '';
  if ($('dlgTitle')) $('dlgTitle').textContent = '';
  allowDismiss = true;
}

export function isOpen() {
  const dlg = $('dlg');
  return !!(dlg && !dlg.hidden);
}

export function open(opts) {
  opts = opts || {};
  const dlg = $('dlg');
  const title = $('dlgTitle');
  const body = $('dlgBody');
  const acts = $('dlgActs');
  if (!dlg || !body || !acts) return function () {};

  allowDismiss = opts.dismissable !== false;
  if (title) {
    title.textContent = opts.title || '';
    title.hidden = !opts.title;
  }
  if (opts.html != null) body.innerHTML = opts.html;
  else {
    body.textContent = '';
    if (opts.text) {
      const p = document.createElement('p');
      p.textContent = opts.text;
      body.appendChild(p);
    }
  }
  acts.innerHTML = '';
  (opts.actions || []).forEach(function (a) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'btn ' + (a.cls || 'secondary-btn');
    b.textContent = a.label;
    b.addEventListener('click', function () {
      if (a.fn && a.fn() === false) return;
      close();
    });
    acts.appendChild(b);
  });
  dlg.hidden = false;
  if (opts.onOpen) opts.onOpen();
  return close;
}

export function message(title, text, label) {
  return open({
    title: title || 'AI 3D Builder',
    text: text || '',
    actions: [{ label: label || 'OK', cls: 'primary-btn' }]
  });
}

export function boot() {
  const dlg = $('dlg');
  if (dlg) {
    dlg.addEventListener('click', function (e) {
      if (e.target === dlg && allowDismiss) close();
    });
  }
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && isOpen() && allowDismiss) {
      e.preventDefault();
      close();
    }
  });
}
