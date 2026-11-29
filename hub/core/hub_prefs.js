/*
 * Hub preferences (hub/core/hub_prefs.js) — applies the Settings app's choices (apps/system/settings) to
 * the Hub, live. Loaded in stage 1 (H174) after hub_config / theme; wallpaper files come later.
 * H174: apply() paints theme, accent and the bar at once, plus a built-in night-gradient
 * fallback on #empty (no image download). applyWallpaper() runs the saved photo / live /
 * XP hills only after the wallpaper batch (hub_loader.js).
 *
 * localStorage keys (all optional; empty = default):
 *   sites-hub.wallpaper  wallpaper id, 'pic:<file>' (picture, image URL used directly),
 *                        'mine…' (Your picture, Local drive) or '#rrggbb' (hub_wallpapers.js)
 *                                                                              → #empty background
 *   sites-hub.taskH      taskbar height 32 | 40 | 48 px (default 40)          → --wm-task-h
 *   sites-hub.titleH     window title bar 24 | 28 | 34 px (default 28)        → --wm-title-h
 *   sites-hub.taskPos    taskbar 'bottom' (default) | 'top'                    → html.hub-task-top
 *   sites-hub.accent     accent colour '#rrggbb' (default #6ea8fe)            → --accent
 *   (legacy) sites-hub.theme 'dark' (default) | 'light'                       → html.hub-light
 *   sites-hub.theme      H60a: 'light' (default, also '') | 'dark'            → html.hub-light
 *                        (the Hub is the theme source, so it has no Auto; Settings now saves 'dark'.
 *                        Before H60 Dark was saved as '' = missing, so those older picks read as Light.)
 *   sites-hub.glass      H61: '1' = Glass (Settings › Look saves it with theme 'light', so apps that read
 *                        sites-hub.theme still see Light; a theme of 'glass' is read as Glass too) → html.hub-glass
 *                        (+ html.hub-light; CSS in hub/core/hub_glass.css). Ignored when theme is 'dark'.
 *   sites-hub.themeAuto  H64: '1' = Auto theme (Light by day, Dark by night; hub/core/hub_autotheme.js, loaded
 *                        before this file). While on, apply() first calls HubAutoTheme.sync(), which writes the
 *                        effective 'light' / 'dark' into sites-hub.theme (so every app reading it follows) and
 *                        clears sites-hub.glass. Times: themeSunrise / themeSunset / themeOffset (hub_autotheme.js).
 *   sites-hub.glassSolid H61: '1' = Reduce transparency (Glass without blur, solid colours) → html.hub-glass-solid
 *   sites-hub.xp         H104: '1' = XP theme (Settings › Look saves it with theme 'light', like Glass; a theme of 'xp'
 *                        is read as XP too) → html.hub-xp (+ html.hub-light; CSS in hub/core/hub_xp.css). Ignored when
 *                        theme is 'dark' or Auto is on; XP wins over a stale glass '1'. While the wallpaper key is empty,
 *                        XP shows its own default (Green hills, window.hubWallpaperDefault() in hub_wallpapers.js).
 *   H132a: Settings › Look shows these as two settings: Mode = theme 'light' | 'dark' + themeAuto (Light / Dark /
 *                        Auto) and Theme = Hub (no key) | xp '1' | glass '1'. Only Hub has Light and Dark so far; Glass
 *                        and XP stay Light only (H132b / H132c). H132b: XP has Light and Dark now (only Glass is Light only);
 *                        migrateLook keeps xp '1' under Dark / Auto; XP's default Green hills is dimmed in Dark.
 *                        H132c: Glass has Light and Dark too (every theme works in every Mode); migrateLook only
 *                        converts an old theme of 'glass' / 'xp' now. apply() tidies old values (migrateLook): theme 'glass' /
 *                        'xp' → that key '1' + theme 'light'; glass / xp '1' under Dark or Auto → cleared.
 *   sites-hub.homeBtn    '' = Home button goes to the Home screen (default) | 'apphub' = opens App Hub
 *                        (AH1-F1; hub.js __hubHome reads it per click)        → #home-btn title
 *   sites-hub.showFiles  '0' = no Files icons on the Desktop home (H7; default on) → html.hub-files-off, HubDrives.sync()
 *   sites-hub.showTiles  '1' = QR / link tiles on the home (H72; default off, Desktop + Phone) → html.hub-tiles-off
 *   sites-hub.motion     'on' (default) | 'reduced' (no jelly) | 'off'        → html.hub-motion-*
 *   sites-hub.bootSplash H159: '' / missing = show the desktop boot splash (default) | '0' = off
 *   sites-hub.deskClock  H160: '1' = analog clock on the Desktop (default off) → HubClock.apply()
 *   sites-hub.deskClockSize  H160: '' / 'm' = medium (default) | 's' | 'l'
 *   sites-hub.deskClockPos   H160: 'x,y' last drag position (pixels on #wm-desk)
 *                        (Settings › Look › Show boot splash). Read by the inline <head> script and hub_splash.js.
 *   sites-hub.hoverFocus '1' = Focus window on hover (default off)       → html.hub-hover-focus
 *   sites-hub.snapEdges  '0' = no snapping to screen edges (default on)  → html.hub-snap-off
 *                        (window drag to edge: wm_snap.js; floating keyboard: hub/osk/osk_drag.js)
 *   sites-hub.snapMagnet '0' = no magnetic edges (default on)           → html.hub-magnet-off
 *                        (wm_snap.js HubMagnet: windows + the floating keyboard; R13)
 *   sites-hub.workspaces '1' = one workspace (default 2): read by wm_workspaces.js
 *                        (wm_windows.js reads the class; Settings → Windows)
 *   sites-hub.wmMode / sites-hub.startHover: read by wm_mode.js / wm_taskbar.js; a change made
 *   in Settings is passed to HubMode here.
 *   H52 Hub bar (Settings → Hub bar, Desktop-mode taskbar only; Start is always shown):
 *   (H52b: one set for both modes: pooh / devices / update also hide in Phone mode's top bar, and the
 *   Update dot goes on Home ▾ there (H52c: no dot); the other items only exist in the Desktop taskbar. CSS in wm.css)
 *   sites-hub.barShowDesk / barSearch / barTasks / barWorkspaces / barOsk / barDevices / barClock
 *                        '0' = hidden (default shown)                    → html.hub-bar-off-<item>
 *   sites-hub.barPooh / barUpdate  '1' = shown (default HIDDEN)          → html.hub-bar-off-pooh / -update
 *                        (Pooh: only the icon; Pooh Chat keeps running. Update hidden + a build waiting →
 *                        dot on Start, html.hub-upd-ready set by hub_update.js; CSS in wm.css; H52c: dot removed)
 *   sites-hub.barEye     H63: '1' = shown (default HIDDEN), the Eye comfort 🌙, both modes → html.hub-bar-off-eye
 *   sites-hub.barNotif   H66: '0' = hidden (default SHOWN), the Notification Centre 🔔, both modes → html.hub-bar-off-notif
 *   H63 Eye comfort keys eyeWarm / eyeMode / eyeFrom / eyeTo / eyeNow: read by hub/core/hub_eye.js (apply() calls HubEye.apply())
 *   H65 Computer break keys breakOn / breakWork / breakLen: read by hub/core/hub_break.js (apply() calls HubBreak.apply())
 *   (the busy meter keeps its own key sites-hub.trayMeter, hub_traymeter.js; Settings shows it in Hub bar)
 *   H144: sites-hub.askClose '0' = do not ask before closing (default on; desktop/wm/wm_taskbar.js HubCloseGuard, Desktop only)
 *         sites-hub.showFsBtn '0' = hide the taskbar fullscreen button (default on) → html.hub-fsbtn-off + __hubSyncFsBtn
 *   H180: sites-hub.cursor  Hub cursor set '' = 'hub' (default: accent fill, dark outline) | 'blackgreen' | 'outline' |
 *                        'classic' (white + black, the contrast set) | 'neon' | 'system' (browser default)  → html.hub-cursor
 *         sites-hub.cursorSize  cursor size in px 16 .. 64 ('' = 24). Drawn by hub/core/hub_cursor.js (loaded after this
 *                        file); apply() calls HubCursor.apply(), so a set / size / accent / theme change repaints at once.
 *   H181: sites-hub.cursorApps '0' = custom cursor on the Hub only; '' / missing (default) = also inside same-origin app
 *                        windows (HubCursor.apply() refreshes every open app; wm_windows.js injects on each app load).
 * Live: the 'storage' event (Settings runs in another document) and a
 * {type:'hub-prefs'} postMessage from a same-origin frame both re-apply everything.
 * API: window.HubPrefs.get(key), .apply(), .BAR (H52: [{ key, item, def }] the Hub bar switches), .barOn(key)
 */
(function () {
  'use strict';
  const P = 'sites-hub.';
  const root = document.documentElement;
  const get = (k) => { try { return localStorage.getItem(P + k) || ''; } catch (_) { return ''; } };
  const num = (v, ok, d) => (ok.indexOf(+v) >= 0 ? +v : d);
  const hex = (v) => (/^#[0-9a-f]{6}$/i.test(v) ? v : '');

  /* H52: Hub bar items. def true = shown unless the key is '0'; def false = hidden unless the key is '1'. */
  const BAR = [
    { key: 'barShowDesk', item: 'showdesk', def: true },
    { key: 'barSearch', item: 'search', def: true },
    { key: 'barTasks', item: 'tasks', def: true },
    { key: 'barWorkspaces', item: 'ws', def: true },
    { key: 'barOsk', item: 'osk', def: true },
    { key: 'barPooh', item: 'pooh', def: false },
    { key: 'barDevices', item: 'devices', def: true },
    { key: 'barUpdate', item: 'update', def: false },
    { key: 'barClock', item: 'clock', def: true },
    // { key: 'barEye', item: 'eye', def: false }   // H63: Eye comfort 🌙 (both modes, like Pooh / Devices / Update)   (before H66: last item)
    { key: 'barEye', item: 'eye', def: false },   // H63: Eye comfort 🌙 (both modes, like Pooh / Devices / Update)
    { key: 'barNotif', item: 'notif', def: true }   // H66: Notification Centre 🔔 (both modes, default shown)
  ];
  const barOn = (key) => { const b = BAR.find((x) => x.key === key); if (!b) return true; const v = get(key); return b.def ? v !== '0' : v === '1'; };

  /* H132a: old one-list theme values → Mode + Theme (writes only when something is off; same look as before) */
  const put = (k, v) => { try { if (v) localStorage.setItem(P + k, v); else localStorage.removeItem(P + k); } catch (_) { /* blocked */ } };
  function migrateLook() {
    const t = get('theme');
    if (t === 'glass' || t === 'xp') { put(t, '1'); put(t === 'xp' ? 'glass' : 'xp', ''); put('theme', 'light'); }
    // if (get('themeAuto') === '1' || get('theme') === 'dark') { if (get('glass')) put('glass', ''); if (get('xp')) put('xp', ''); }   (before H132b)
    // if (get('themeAuto') === '1' || get('theme') === 'dark') { if (get('glass')) put('glass', ''); }   // H132b: XP keeps Dark / Auto; Glass is still Light only   (before H132c)
    // H132c: Glass has Light and Dark too, so nothing is cleared under Dark / Auto any more
  }

  let lastBar = '', lastMine = '';
  function apply() {
    // H52: Hub bar switches (classes only; wm.css hides the items inside #wm-taskbar, so Phone mode is untouched)
    // H52b: same classes; wm.css now also hides Pooh / Devices / Update in Phone mode's top bar
    BAR.forEach((b) => root.classList.toggle('hub-bar-off-' + b.item, !barOn(b.key)));
    // sizes + taskbar position (a change re-clamps the windows: wm_windows.js listens to resize)
    const top = get('taskPos') === 'top';
    root.classList.toggle('hub-task-top', top);
    const bar = (top ? 't' : 'b') + get('taskH');
    if (lastBar && bar !== lastBar) setTimeout(() => window.dispatchEvent(new Event('resize')), 0);
    lastBar = bar;
    // sizes + accent
    root.style.setProperty('--wm-task-h', num(get('taskH'), [32, 40, 48], 40) + 'px');
    root.style.setProperty('--wm-title-h', num(get('titleH'), [24, 28, 34], 28) + 'px');
    const acc = hex(get('accent'));
    if (acc) root.style.setProperty('--accent', acc); else root.style.removeProperty('--accent');
    // theme + motion
    // H64: Auto theme first: keeps sites-hub.theme = the effective light / dark (writes only on a change)
    if (window.HubAutoTheme) window.HubAutoTheme.sync();
    // H132a: Mode (theme light / dark + themeAuto) and Theme (Hub / glass '1' / xp '1') are two settings now.
    // Tidy old one-list values once so Settings shows them right: a theme of 'glass' / 'xp' = that look + Light;
    // a stale glass / xp '1' under Dark or Auto (it was ignored already) is cleared, so it reads Hub + Dark / Auto.
    migrateLook();
    // root.classList.toggle('hub-light', get('theme') === 'light');   // legacy: unset = Dark
    root.classList.toggle('hub-light', get('theme') !== 'dark');   // H60a: unset = Light
    // H61: Glass = a light theme with frosted bars / menus / pop-ups (hub_glass.css)
    // const glass = get('theme') === 'glass' || (get('glass') === '1' && get('theme') !== 'dark');   (before H64)
    // const glass = get('themeAuto') !== '1' && (get('theme') === 'glass' || (get('glass') === '1' && get('theme') !== 'dark'));   // H64: Auto is never Glass   (before H132c)
    const glass = get('theme') === 'glass' || get('glass') === '1';   // H132c: Glass in Light, Dark and Auto (dark smoke: html.hub-glass:not(.hub-light), hub_glass.css)
    // H104: XP = a light, opaque theme (hub_xp.css). Glass and XP do not mix: XP wins.
    // const xp = get('themeAuto') !== '1' && (get('theme') === 'xp' || (get('xp') === '1' && get('theme') !== 'dark'));   (before H132b)
    const xp = get('theme') === 'xp' || get('xp') === '1';   // H132b: XP in Light, Dark and Auto (dark colours: html.hub-xp:not(.hub-light), hub_xp.css)
    root.classList.toggle('hub-xp', xp);
    // root.classList.toggle('hub-glass', glass);   (before H104)
    // root.classList.toggle('hub-glass-solid', glass && get('glassSolid') === '1');   (before H104)
    root.classList.toggle('hub-glass', glass && !xp);
    root.classList.toggle('hub-glass-solid', glass && !xp && get('glassSolid') === '1');
    // H175: load the matching theme CSS if it was not part of stage 1 (Settings switch, no reload)
    if (window.HubLoader) {
      if (xp) window.HubLoader.ensure('xp');
      else if (glass) window.HubLoader.ensure('glass');
    }
    root.classList.toggle('hub-hover-focus', get('hoverFocus') === '1');
    root.classList.toggle('hub-snap-off', get('snapEdges') === '0');
    root.classList.toggle('hub-magnet-off', get('snapMagnet') === '0');
    const mo = get('motion');
    root.classList.toggle('hub-motion-reduced', mo === 'reduced');
    root.classList.toggle('hub-motion-off', mo === 'off');
    // wallpaper
    // (before H174) if (empty && window.hubWallpaper) { … paint saved photo / live / XP hills now … }
    // H174: theme / accent / bar apply now; a night-gradient fallback paints at once (no image).
    // The saved photo, live engine, or XP hills wait for applyWallpaper() after the wallpaper batch.
    if (window.hubWallpaper) applyWallpaper();
    else paintFallback();
    // AH1-F1: Phone mode Home button target (hub.js __hubHome reads the key on every click; H6-B1: not the Desktop Show desktop button)
    const hb = document.getElementById('home-btn');
    if (hb) { const t = get('homeBtn') === 'apphub' ? 'App Hub' : 'Home'; hb.title = t; hb.setAttribute('aria-label', t); }
    // H7: Files icons on the Desktop home (hub_drives.js redraws / empties its pane; it may not be loaded yet = it reads the key itself)
    const filesOff = get('showFiles') === '0';
    const wasOff = root.classList.contains('hub-files-off');
    root.classList.toggle('hub-files-off', filesOff);
    if (filesOff !== wasOff && window.HubDrives) window.HubDrives.sync();
    // H72: QR / link tiles on the home (Desktop + Phone; default off)
    root.classList.toggle('hub-tiles-off', get('showTiles') !== '1');
    // screen mode chosen in Settings
    const m = get('wmMode') || 'auto';
    if (window.HubMode && window.HubMode.pref !== m) window.HubMode.setPref(m);
    // H63: Eye comfort (hub_eye.js, loaded after this file; it also checks its schedule every minute)
    // H175: load eye / break on demand when Settings turns them on (they were off-by-default at boot)
    const eyeMode = get('eyeMode');
    if (window.HubLoader && (eyeMode === 'always' || eyeMode === 'sched') && !window.HubEye) {
      window.HubLoader.ensure('eye').then(() => { if (window.HubEye) window.HubEye.apply(); });
    }
    if (window.HubEye) window.HubEye.apply();
    // H65: Computer break (hub_break.js, loaded after this file; it ticks every second while on)
    if (window.HubLoader && get('breakOn') === '1' && !window.HubBreak) {
      window.HubLoader.ensure('break').then(() => { if (window.HubBreak) window.HubBreak.apply(); });
    }
    if (window.HubBreak) window.HubBreak.apply();
    // H144: fullscreen button visibility (wm_taskbar.js; default on). The close prompt reads its key live.
    root.classList.toggle('hub-fsbtn-off', get('showFsBtn') === '0');
    if (window.__hubSyncFsBtn) window.__hubSyncFsBtn();
    // H160: desktop analog clock (hub_clock.js, loaded after this file on the desktop shell)
    if (window.HubClock) window.HubClock.apply();
    // H180: custom cursors (hub_cursor.js, loaded right after this file; it also paints once on load)
    if (window.HubCursor) window.HubCursor.apply();
  }

  // H174: built-in night gradient (hub_wallpapers.js 'night') — no image download in stage 1
  const NIGHT_BG = 'linear-gradient(180deg, #0B1033 0%, #26307A 25%, #5562C4 50%, #26307A 75%, #0B1033 100%)';
  const NIGHT_COLOR = '#0B1033';
  // H175: static colour / CSS gradient for a live:… id, so stage 1 can paint it before the engine
  // (hub_live_wallpaper.js) arrives in the wallpaper batch. Same values as HUB_LIVE_WALLPAPERS.
  const LIVE_STATIC = {
    'live:aurora': { color: '#071525', image: 'linear-gradient(180deg, #04151c 0%, #0a3d45 40%, #1a1c52 75%, #1b1540 100%)' },
    'live:waves': { color: '#080c16', image: 'linear-gradient(135deg, #06b6d4 0%, #3b82f6 50%, #8b5cf6 100%)' },
    'live:constellation': { color: '#030712', image: 'linear-gradient(135deg, #030712 0%, #0b1124 50%, #050814 100%)' },
    'live:synthwave': { color: '#1e082b', image: 'linear-gradient(180deg, #1e082b 0%, #701a75 50%, #06b6d4 100%)' }
  };
  function liveStaticOf(id) {
    let v = String(id || '');
    if (v === 'live:circadian' || v === 'live:rain' || v === 'live:lava' || v === 'live:geo') v = 'live:aurora';
    if (v === 'waves' || v === 'living-waves') v = 'live:waves';
    if (v === 'constellation') v = 'live:constellation';
    if (v === 'synthwave') v = 'live:synthwave';
    if (v.indexOf('live:') !== 0) return null;
    return LIVE_STATIC[v] || { color: NIGHT_COLOR, image: NIGHT_BG };
  }
  function paintFallback() {
    const empty = document.getElementById('empty');
    if (!empty) return;
    const s = empty.style;
    const live = liveStaticOf(get('wallpaper'));
    s.backgroundColor = live ? live.color : NIGHT_COLOR;
    s.backgroundImage = live ? (live.image || 'none') : NIGHT_BG;
    s.backgroundSize = live ? 'cover' : '100% 300%';
    s.backgroundPosition = live ? 'center' : '';
    s.animationName = live ? 'none' : '';
    empty.classList.remove('wp-light');
    // H178: tell the splash the static fallback colour / gradient is on the desk
    try { window.__hubFallbackReady = true; } catch (_) { /* ignore */ }
    if (window.HubSplash && typeof window.HubSplash.onFallbackReady === 'function') window.HubSplash.onFallbackReady();
    try { window.dispatchEvent(new CustomEvent('hub-fallback-ready')); } catch (_) { /* old */ }
  }
  function applyWallpaper() {
    const empty = document.getElementById('empty');
    if (!empty) return;
    if (!window.hubWallpaper) { paintFallback(); return; }
    const xpNow = get('theme') === 'xp' || get('xp') === '1';
    // const v = get('wallpaper'), w = window.hubWallpaper(v);   (before H104)
    const v = get('wallpaper') || (window.hubWallpaperDefault ? window.hubWallpaperDefault() : ''), w = window.hubWallpaper(v);   // H104: XP's own default
    const s = empty.style;
    const isLive = !!(w && w.live) || (typeof v === 'string' && v.startsWith('live:'));
    if (isLive && window.HubLiveWallpaper) {
      window.HubLiveWallpaper.set(v);
      s.backgroundColor = w.color || '#081426';
      s.backgroundImage = 'none';
      s.animationName = 'none';
      lastMine = '';
    } else if (isLive && !window.HubLiveWallpaper) {
      // H175: engine not in yet — keep the static colour / gradient; do not start an image download
      const st = liveStaticOf(v) || { color: (w && w.color) || NIGHT_COLOR, image: (w && w.image) || NIGHT_BG };
      s.backgroundColor = st.color;
      s.backgroundImage = st.image || 'none';
      s.backgroundSize = 'cover';
      s.backgroundPosition = 'center';
      s.animationName = 'none';
      lastMine = '';
    } else {
      if (window.HubLiveWallpaper) window.HubLiveWallpaper.stop();
      s.backgroundColor = w.color || '#000';
      // s.backgroundImage = w.image || 'none';   (before H132b)
      // H132b: XP in Dark shows its own default (Green hills) dimmed, so the night desktop is not bright
      const xpDim = xpNow && !get('wallpaper') && !root.classList.contains('hub-light') && !!w.image;
      s.backgroundImage = xpDim ? 'linear-gradient(rgba(6, 14, 42, 0.5), rgba(6, 14, 42, 0.5)), ' + w.image : (w.image || 'none');
      if (w.mine && window.hubWallpaperMine) {   // Your picture: Local drive file → object URL
        window.hubWallpaperMine(v !== lastMine).then((u) => {
          if (get('wallpaper') === v && u) { s.backgroundImage = 'url("' + u + '")'; s.backgroundSize = 'cover'; }
        });
      }
      lastMine = w.mine ? v : '';
      s.backgroundSize = w.slide ? '100% 300%' : (w.image ? 'cover' : '');
      s.backgroundPosition = w.slide ? '' : 'center';
      s.animationName = w.slide ? '' : 'none';
    }
    empty.classList.toggle('wp-light', !!w.light);
    if (window.HubLiveWallpaper && isLive) window.HubLiveWallpaper.checkState();
  }

  window.HubPrefs = { get, apply, applyWallpaper, BAR, barOn };   // H52: + BAR, barOn; H174: + applyWallpaper
  apply();
  window.addEventListener('storage', (e) => { if (!e.key || e.key.indexOf(P) === 0) apply(); });
  window.addEventListener('message', (e) => {
    if (e.origin !== location.origin || !e.data || e.data.type !== 'hub-prefs') return;
    apply();
  });
})();
