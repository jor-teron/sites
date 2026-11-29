/*
 * Settings store (apps/system/settings/settings_store.js) — read / write the Hub's localStorage keys
 * ('sites-hub.<key>') and tell the Hub to re-apply at once: parent.HubPrefs.apply() directly,
 * plus postMessage {type:'hub-prefs'} to the parent Hub; other open Hub tabs get the normal
 * 'storage' event.
 * Keys: wallpaper, taskH, titleH, accent, theme, motion, wmMode, startHover, homeBtn (AH1-F1) (see hub/core/hub_prefs.js), trayMeter (hub_traymeter.js), showFiles (H7: hub_prefs.js / hub_drives.js), showTiles (H72: hub_prefs.js),
 *   hoverFocus (wm_windows.js), snapEdges + snapMagnet (wm_snap.js, hub/osk/osk_drag.js), workspaces (wm_workspaces.js), filesClick + filesThumbs (Files app), netThumbs (H122: Files on network drives),
 *   H52: bar* (Hub bar switches, hub_prefs.js; sec_hubbar.js) and updEvery (Auto update every N days, hub_update.js; sec_about.js),
 *   H144: askClose + showFsBtn (default on, '0' = off; sec_desktop.js; wm_taskbar.js HubCloseGuard / #wm-fs).
 *   H160: deskClock ('1' = on, default off), deskClockSize, deskClockPos (sec_desktop.js; hub_clock.js).
 *   H180: cursor ('' = 'hub' | 'blackgreen' | 'outline' | 'classic' | 'neon' | 'system') + cursorSize (16 .. 64 px, '' = 24) (sec_look.js; hub/core/hub_cursor.js).
 * Also paints this app's own accent / theme so Settings matches the Hub.
 */
window.SettingsStore = (function () {
  'use strict';
  const P = 'sites-hub.';
  const listeners = [];
  function get(k, d) {
    try { const v = localStorage.getItem(P + k); return v == null || v === '' ? (d == null ? '' : d) : v; } catch (_) { return d == null ? '' : d; }
  }
  function set(k, v) {
    // H158: no-op when the stored value is already this, so opening a Settings section
    // (or calling set with the same value) does not re-apply Hub prefs / reset live wallpaper.
    const next = (v == null || v === '') ? '' : String(v);
    let prev = '';
    try { prev = localStorage.getItem(P + k) || ''; } catch (_) { prev = ''; }
    if (prev === next) return;
    try {
      if (v == null || v === '') localStorage.removeItem(P + k);
      else localStorage.setItem(P + k, String(v));
    } catch (_) { /* blocked */ }
    paintSelf();
    // Live apply in the Hub: call it directly (same origin), plus the message / storage event as backup
    try { const h = window.parent !== window && window.parent; if (h && h.HubPrefs) h.HubPrefs.apply(); } catch (_) { /* cross-origin */ }
    try { if (window.parent !== window) window.parent.postMessage({ type: 'hub-prefs', key: k }, (location.protocol === 'file:' || location.origin === 'null') ? '*' : location.origin); } catch (_) { /* ignore */ }   // R59: on file:// origin reads 'file://', not a valid target
    listeners.forEach((fn) => fn(k));
  }
  function onChange(fn) { listeners.push(fn); }
  /** The Hub page when Settings runs inside it (same origin), else null. */
  function hub() {
    try { const p = window.parent; return p !== window && p.document && p.HubMode ? p : null; } catch (_) { return null; }
  }
  function paintSelf() {
    const r = document.documentElement;
    if (window.HubTheme) window.HubTheme.apply();   // H20: html.light + --accent (Settings always follows the Hub theme)
    r.classList.toggle('motion-off', get('motion') === 'off');
  }
  window.addEventListener('storage', (e) => { if (!e.key || e.key.indexOf(P) === 0) { paintSelf(); listeners.forEach((fn) => fn(e.key ? e.key.slice(P.length) : '')); } });
  paintSelf();
  return { get, set, onChange, hub };
})();
