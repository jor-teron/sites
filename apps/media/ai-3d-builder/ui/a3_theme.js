/* AI 3D Builder — a3_theme.js: Auto / Light / Dark synced with Hub sites-hub.theme. */

const KEY = 'ai3dbuilder.theme';
const P = 'sites-hub.';

let mode = 'auto';
const fns = [];

function read(k) {
  try { return localStorage.getItem(k) || ''; } catch (e) { return ''; }
}

export function loadMode() {
  try {
    const s = JSON.parse(read(KEY) || '{}');
    if (s && (s.theme === 'light' || s.theme === 'dark' || s.theme === 'auto')) {
      mode = s.theme;
      return mode;
    }
  } catch (e) { /* ok */ }
  mode = 'auto';
  return mode;
}

function saveMode(m) {
  mode = (m === 'light' || m === 'dark') ? m : 'auto';
  try { localStorage.setItem(KEY, JSON.stringify({ theme: mode })); } catch (e) { /* ok */ }
  return mode;
}

export function resolve() {
  if (mode === 'dark' || mode === 'light') return mode;
  const auto = read(P + 'themeAuto') === '1';
  if (!auto) {
    const t = read(P + 'theme');
    if (t === 'dark' || t === 'light') return t;
  }
  try {
    if (window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches) return 'dark';
  } catch (e) { /* ok */ }
  return 'light';
}

export function apply() {
  const eff = resolve();
  const el = document.documentElement;
  el.dataset.theme = eff;
  el.classList.toggle('light', eff === 'light');
  el.classList.toggle('dark', eff === 'dark');
  el.style.colorScheme = eff;
  const seg = document.getElementById('themeSeg');
  if (seg) {
    seg.querySelectorAll('button').forEach(function (b) {
      b.classList.toggle('on', b.getAttribute('data-v') === mode);
    });
  }
  fns.forEach(function (fn) { try { fn(eff, mode); } catch (e) { /* ok */ } });
  return eff;
}

export function setMode(m) {
  saveMode(m);
  return apply();
}

export function onChange(fn) {
  if (typeof fn === 'function') fns.push(fn);
}

export function boot() {
  loadMode();
  apply();
  const seg = document.getElementById('themeSeg');
  if (seg) {
    seg.addEventListener('click', function (e) {
      const b = e.target && e.target.closest && e.target.closest('button');
      if (b) setMode(b.getAttribute('data-v'));
    });
  }
  try {
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    if (mq.addEventListener) mq.addEventListener('change', apply);
    else if (mq.addListener) mq.addListener(apply);
  } catch (e) { /* ok */ }
  window.addEventListener('storage', function (e) {
    if (!e.key || e.key.indexOf(P) === 0 || e.key === KEY) {
      if (e.key === KEY) loadMode();
      apply();
    }
  });
  window.addEventListener('message', function (e) {
    if (e.data && e.data.type === 'hub-prefs') apply();
  });
  window.addEventListener('focus', apply);
}
