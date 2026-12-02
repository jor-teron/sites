/*
 * App id aliases (hub/core/hub_aliases.js) — H184.
 *
 * Old saved hash ids and folder paths (last app, window session, Favourites)
 * map to the current id / folder so a rename keeps the user's place.
 * Add a row to IDS when an app's hash id (usually the folder name) changes;
 * PATHS lists the old folder → new folder (trailing slash). Both can grow later.
 *
 * API window.HubAliases:
 *   IDS, PATHS
 *   id(s)          old or current hash id → current id
 *   path(s)        old or current entry / icon path → current path (query / hash kept)
 *   ids(arr)       map a list of ids, drop duplicates (first stays)
 *   list(arr)      map Favorites rows {name, path, icon, newTab}, drop duplicate paths
 *   session(data)  map a sites-hub.wmSession object (keys, urls, focused); drop
 *                  duplicate windows with the same key+inst
 *   migrate()      rewrite the known localStorage keys once (idempotent)
 */
(function (root) {
  'use strict';
  if (root.HubAliases) return;

  // H184: PE-R2 renamed Photo Editor v2. Add further renames here.
  const IDS = {
    'photo-editor-v2': 'hub-photo-editor'
  };
  const PATHS = {
    'apps/media/photo-editor-v2/': 'apps/media/hub-photo-editor/'
  };

  function escapeRe(s) {
    return String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  }

  function id(s) {
    const raw = String(s == null ? '' : s);
    if (!raw) return raw;
    const lower = raw.toLowerCase();
    return Object.prototype.hasOwnProperty.call(IDS, lower) ? IDS[lower] : raw;
  }

  function path(s) {
    const raw = String(s == null ? '' : s);
    if (!raw) return raw;
    const u = raw.replace(/\\/g, '/');
    const m = /^([^?#]*)([?#].*)?$/.exec(u);
    const body = m[1], rest = m[2] || '';
    const keys = Object.keys(PATHS);
    for (let i = 0; i < keys.length; i++) {
      const from = keys[i], to = PATHS[from];
      const fromBare = from.replace(/\/+$/, '');
      const toBare = to.replace(/\/+$/, '');
      let next = null;
      if (body === fromBare || body === from) next = to;
      else if (body.indexOf(from) === 0) next = to + body.slice(from.length);
      else if (body.indexOf(fromBare + '/') === 0) next = to + body.slice(fromBare.length + 1);
      if (next == null) continue;
      const oldId = fromBare.split('/').pop();
      const newId = toBare.split('/').pop();
      if (oldId && newId && oldId !== newId) {
        next = next.replace(new RegExp('(^|/)' + escapeRe(oldId) + '(?=/|\\.|_|$)', 'g'), '$1' + newId);
      }
      return next + rest;
    }
    return raw;
  }

  function ids(arr) {
    const out = [];
    const seen = Object.create(null);
    (Array.isArray(arr) ? arr : []).forEach((x) => {
      const n = id(x);
      if (!n) return;
      const k = String(n).toLowerCase();
      if (seen[k]) return;
      seen[k] = 1;
      out.push(n);
    });
    return out;
  }

  function list(arr) {
    const out = [];
    const seen = Object.create(null);
    (Array.isArray(arr) ? arr : []).forEach((a) => {
      if (!a || typeof a !== 'object') return;
      const p = path(a.path || '');
      const icon = a.icon ? path(a.icon) : (a.icon || '');
      const name = a.name === 'Photo Editor v2' ? 'Hub Photo Editor' : a.name;
      const k = String(p).toLowerCase();
      if (!p || seen[k]) return;
      seen[k] = 1;
      const row = { name: name, path: p, icon: icon, newTab: !!a.newTab };
      out.push(row);
    });
    return out;
  }

  function same(a, b) {
    try { return JSON.stringify(a) === JSON.stringify(b); } catch (_) { return false; }
  }

  function session(data) {
    if (!data || typeof data !== 'object' || !Array.isArray(data.wins)) return data;
    const wins = [];
    const seen = Object.create(null);
    data.wins.forEach((e) => {
      if (!e || typeof e !== 'object') return;
      const key = path(e.key || '');
      const inst = Math.max(1, Math.min(99, +(e.inst) || 1));
      const k = String(key).toLowerCase() + '#' + inst;
      if (!key || seen[k]) return;
      seen[k] = 1;
      const row = Object.assign({}, e, { key: key, inst: inst });
      if (e.url != null) row.url = path(e.url);
      if (row.name === 'Photo Editor v2') row.name = 'Hub Photo Editor';
      wins.push(row);
    });
    const out = Object.assign({}, data, { wins: wins });
    if (typeof out.focused === 'string' && out.focused) out.focused = path(out.focused);
    return out;
  }

  function lsGet(k) {
    try { return root.localStorage ? root.localStorage.getItem(k) : null; } catch (_) { return null; }
  }
  function lsSet(k, v) {
    try { if (root.localStorage) root.localStorage.setItem(k, v); } catch (_) { /* blocked */ }
  }
  function lsDel(k) {
    try { if (root.localStorage) root.localStorage.removeItem(k); } catch (_) { /* blocked */ }
  }

  /** Rewrite lastApp, favorites and wmSession if they still hold an old id / path. */
  function migrate() {
    const last = lsGet('sites-hub.lastApp');
    if (last) {
      const n = id(last);
      if (n !== last) {
        if (n) lsSet('sites-hub.lastApp', n);
        else lsDel('sites-hub.lastApp');
      }
    }
    try {
      const raw = lsGet('sites-hub.favorites');
      if (raw) {
        const cur = JSON.parse(raw);
        if (Array.isArray(cur)) {
          const next = list(cur);
          if (!same(cur, next)) lsSet('sites-hub.favorites', JSON.stringify(next));
        }
      }
    } catch (_) { /* bad JSON */ }
    try {
      const raw = lsGet('sites-hub.wmSession');
      if (raw) {
        const cur = JSON.parse(raw);
        const next = session(cur);
        if (!same(cur, next)) lsSet('sites-hub.wmSession', JSON.stringify(next));
      }
    } catch (_) { /* bad JSON */ }
  }

  root.HubAliases = { IDS: IDS, PATHS: PATHS, id: id, path: path, ids: ids, list: list, session: session, migrate: migrate };
  migrate();
})(typeof window !== 'undefined' ? window : globalThis);
