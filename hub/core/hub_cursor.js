/*
 * Hub cursors (hub/core/hub_cursor.js) — H180: custom mouse cursors for the Hub Desktop shell.
 * Loaded in stage 1 right after hub_prefs.js (desktop/desktop.html, a real tag). It is tiny and draws
 * everything in code: no image files, no downloads. Shapes come from the H180 mockups (options 1, 3, 4, 5, 6).
 *
 * (before H181) Scope: the Hub page itself (desktop, taskbar, Start menu, window frames and resize edges). Apps run in
 * (before H181) their own <iframe> documents, so inside an app the browser / the app's own cursor is used.
 * Scope (H181): the Hub page (desktop, taskbar, Start menu, title bars, window frames and resize edges) AND every
 * same-origin app window (desktop/wm/wm_windows.js calls HubCursor.frame(iframe) on each load). Cross-origin
 * frames cannot be styled and keep the browser cursor. Settings › Look › 'Use in apps' (sites-hub.cursorApps,
 * '0' = off, default on) turns the app part off.
 *
 * localStorage keys (documented in hub/core/hub_prefs.js too):
 *   sites-hub.cursor      '' / missing = 'hub' (default) | 'blackgreen' | 'outline' | 'classic' | 'neon' | 'system'
 *                         'system' = no custom cursor (browser default). Unknown values read as 'hub'.
 *   sites-hub.cursorSize  pixels 16 .. 64 ('' = 24). Browsers ignore cursor images over 128 px, and some
 *                         (before H181) (Chrome on Windows) fall back near the screen edges above 32 px, so we cap at 64.
 *                         H181 correction: Chromium (event_handler.cc) drops ANY custom cursor, at every size, whose
 *                         image would stick out of the visible page, and shows the fallback keyword instead. That is
 *                         why the bottom ~23 px of the 40 px taskbar showed the system cursor at 24 px. The edge
 *                         guard below crops the image near an edge so it always fits. We still cap at 64.
 *   sites-hub.cursorApps  H181: '0' = custom cursor on the Hub only; '' / missing = also inside same-origin apps.
 *
 * Sets:
 *   hub        accent fill, dark #0b0f17 outline — recolours with the accent / theme (default)
 *   blackgreen pure black #000 fill, bright #00ff66 outline
 *   outline    no fill, 2 px accent stroke
 *   classic    white fill, black outline, hourglass busy — the high-contrast option
 *   neon       accent fill, light edge and a soft glow (SVG filter)
 *
 * How: one <style id="hub-cursor"> with CSS cursor rules: url("data:image/svg+xml,…") hotX hotY, <keyword>.
 * H181: the images now live once each in CSS variables --hc-<kind> on html.hub-cursor; every rule says
 *   cursor: var(--hc-<kind>) !important. The edge guard (pointermove near a screen edge) puts cropped images
 *   into the same variables as an inline style on <html>, so the cursor still fits inside the page.
 * H181 apps: two <style>s in each same-origin app document:
 *   #hub-cursor-base   first in <head>: the variables + :where() rules (zero specificity, so every app rule wins)
 *   #hub-cursor-mirror last in <head>: every app CSS rule whose cursor is a plain keyword, copied in the same order
 *                      with the same selector (and !important if it had it). Keywords we draw → var(--hc-<kind>);
 *                      others (crosshair, none, not-allowed …) are copied unchanged so the app's order still wins.
 *                      url() cursors are left alone (relative URLs would break). Inline style.cursor still wins.
 *   Rescanned once ~2 s after load (late stylesheets); rebuilt on every frame load.
 * The keyword is the fallback if the browser refuses the image. Each SVG is drawn in a 32×32 viewBox and
 * sized by its width / height attributes; the hotspot is scaled the same way.
 * Live: hub_prefs.js apply() calls HubCursor.apply() (Settings change, storage event, hub-prefs message),
 * so a new accent / theme / set / size repaints at once. apply() rewrites the style only when it changed.
 * Node: module.exports = the same pure helpers (hub/tests/look/hub_cursor.test.cjs, H181: hub/tests/look/hub_cursor_cover.test.cjs).
 * (before H185) Node: module.exports = the same pure helpers (hub/tests/hub_cursor.test.cjs, H181: hub_cursor_cover.test.cjs).
 */
(function (root) {
  'use strict';
  const P = 'sites-hub.';
  const DEF_SET = 'hub', DEF_SIZE = 24, MIN = 16, MAX = 64;
  const DEF_ACCENT = '#6ea8fe';
  const SETS = ['hub', 'blackgreen', 'outline', 'classic', 'neon'];   // + 'system' (off)
  const LABELS = { hub: 'Hub', blackgreen: 'Black + Green', outline: 'Outline', classic: 'Classic (contrast)', neon: 'Neon Glow', system: 'System default' };

  /* Cursor kinds: shape, hotspot in the 32×32 box, CSS fallback keyword */
  const KINDS = {
    default: { shape: 'arrow', hot: [3, 1], kw: 'default' },
    pointer: { shape: 'hand', hot: [15, 2], kw: 'pointer' },
    text: { shape: 'ibeam', hot: [16, 16], kw: 'text' },
    wait: { shape: 'busy', hot: [16, 16], kw: 'wait' },
    progress: { shape: 'progress', hot: [3, 1], kw: 'progress' },
    move: { shape: 'move', hot: [16, 16], kw: 'move' },
    'ew-resize': { shape: 'resize', rot: 0, hot: [16, 16], kw: 'ew-resize' },
    'ns-resize': { shape: 'resize', rot: 90, hot: [16, 16], kw: 'ns-resize' },
    'nwse-resize': { shape: 'resize', rot: 45, hot: [16, 16], kw: 'nwse-resize' },
    'nesw-resize': { shape: 'resize', rot: -45, hot: [16, 16], kw: 'nesw-resize' }
    // not-allowed: no custom image; the CSS uses the plain keyword (browser default)
  };

  /* Paths (32×32 viewBox), same as the H180 mockups in build_previews.py */
  const PATH = {
    arrow: 'M3.4 1.3 L3.4 23.9 L8.7 18.5 L13.8 29.7 L18.3 27.8 L13 16.3 L20.8 16.3 Z',
    hand: 'M13.1 4.1 C13.1 2.9 14 2 15 2 C16 2 16.9 2.9 16.9 4.1 V12.4 C17.2 11.2 18 10.5 19.1 10.5 C20.2 10.5 21 11.3 21 12.5 V13.6 C21.3 12.5 22.1 11.8 23.1 11.8 C24.2 11.8 24.9 12.6 24.9 13.8 V14.9 C25.2 13.9 25.9 13.3 26.8 13.3 C27.8 13.3 28.5 14.1 28.5 15.3 V20.4 C28.5 24.9 25.6 28.8 20.8 29.1 C18.5 29.2 16.3 29.2 14.6 28.6 C12.7 27.9 11.5 26.4 10.2 24.4 L6.3 18.6 C5.5 17.4 5.9 15.8 7.1 15.1 C8.3 14.4 9.7 14.9 10.5 16 C11.4 17.2 12.3 18.3 13.1 19.1 V4.1 Z',
    ibeam: 'M8.6 2.3 h14.8 v2.9 h-5.7 v21.6 h5.7 v2.9 H8.6 v-2.9 h5.7 V5.2 H8.6 Z',
    ibeamLine: 'M9.2 3.4 H22.8 M16 3.4 V28.6 M9.2 28.6 H22.8',   // Outline set: strokes only
    hourglass: 'M7.2 3.2 h17.6 v2.6 L17.2 16 L24.8 26.2 v2.6 H7.2 v-2.6 L14.8 16 L7.2 5.8 Z',
    sand: 'M10.6 24.2 h10.8 L16 19.2 Z',
    move: 'M16 2 L21 7 L17.6 7 L17.6 14.4 L25 14.4 L25 11 L30 16 L25 21 L25 17.6 L17.6 17.6 L17.6 25 L21 25 L16 30 L11 25 L14.4 25 L14.4 17.6 L7 17.6 L7 21 L2 16 L7 11 L7 14.4 L14.4 14.4 L14.4 7 L11 7 Z',
    resize: 'M2 16 L8 10 L8 13.6 L24 13.6 L24 10 L30 16 L24 22 L24 18.4 L8 18.4 L8 22 Z',
    arc: 'M 16 5.8 A 10.2 10.2 0 0 1 24.85 21.1'
  };
  // Neon: the soft outer glow from mockup option 6 (two blurred copies under the shape)
  const GLOW = '<defs><filter id="g" x="-70%" y="-70%" width="240%" height="240%"><feGaussianBlur in="SourceGraphic" stdDeviation="1.7" result="b"/>' +
    '<feColorMatrix in="b" type="matrix" values="1 0 0 0 0 0 1 0 0 0 0 0 1 0 0 0 0 0 1.35 0" result="b2"/>' +
    '<feMerge><feMergeNode in="b2"/><feMergeNode in="b2"/><feMergeNode in="SourceGraphic"/></feMerge></filter></defs>';

  const hex = (v) => (/^#[0-9a-f]{6}$/i.test(String(v || '').trim()) ? String(v).trim().toLowerCase() : '');
  /** Set name: a known set, 'system', or the default 'hub'. */
  function normSet(v) { v = String(v || ''); return v === 'system' || SETS.indexOf(v) >= 0 ? v : DEF_SET; }
  /** Size in px: 16 .. 64, default 24 for '' / junk. */
  function clampSize(v) {
    if (v === '' || v == null) return DEF_SIZE;
    const n = Math.round(+v);
    if (!isFinite(n)) return DEF_SIZE;
    return Math.max(MIN, Math.min(MAX, n));
  }
  /** Hotspot of a kind at a size (scaled from the 32 box, kept inside the image). */
  function hotspot(kind, size) {
    const k = KINDS[kind] || KINDS.default, s = clampSize(size), f = s / 32;
    return [Math.min(s - 1, Math.round(k.hot[0] * f)), Math.min(s - 1, Math.round(k.hot[1] * f))];
  }

  /** Fill / stroke for one set. a = accent '#rrggbb'. */
  function style(set, a) {
    switch (set) {
      case 'blackgreen': return { fill: '#000000', stroke: '#00ff66', sw: 2.15 };
      case 'outline': return { fill: 'none', stroke: a, sw: 2.05 };
      case 'classic': return { fill: '#ffffff', stroke: '#000000', sw: 1.45 };
      case 'neon': return { fill: a, stroke: '#eaf2ff', sw: 1.15, glow: true };
      default: return { fill: a, stroke: '#0b0f17', sw: 1.7 };   // hub
    }
  }
  function shapePath(d, st, extra) {
    return '<path d="' + d + '" fill="' + st.fill + '" stroke="' + st.stroke + '" stroke-width="' + st.sw +
      '" stroke-linejoin="round" stroke-linecap="round" paint-order="fill stroke"' + (st.glow ? ' filter="url(#g)"' : '') + (extra || '') + '/>';
  }
  /** Busy ring (+ accent arc). Classic draws an hourglass instead. */
  function busy(set, st, a) {
    if (set === 'classic') return shapePath(PATH.hourglass, st) + '<path d="' + PATH.sand + '" fill="#4b5563"/>';
    const g = st.glow ? ' filter="url(#g)"' : '';
    if (set === 'blackgreen') {
      return '<circle cx="16" cy="16" r="10.2" fill="#000000" stroke="#00ff66" stroke-width="2.15"/>' +
        '<circle cx="16" cy="16" r="10" fill="none" stroke="#00331a" stroke-width="3"/>' +
        '<path d="' + PATH.arc + '" fill="none" stroke="#00ff66" stroke-width="3" stroke-linecap="round"/>';
    }
    if (set === 'outline') {
      return '<circle cx="16" cy="16" r="10" fill="none" stroke="' + a + '" stroke-opacity="0.35" stroke-width="2.3"/>' +
        '<path d="' + PATH.arc + '" fill="none" stroke="' + a + '" stroke-width="2.3" stroke-linecap="round"/>';
    }
    const arcCol = set === 'neon' ? '#f5f9ff' : a;
    return '<circle cx="16" cy="16" r="10.2" fill="none" stroke="' + a + '" stroke-width="2.6" opacity="0.35"' + g + '/>' +
      '<path d="' + PATH.arc + '" fill="none" stroke="' + arcCol + '" stroke-width="3.2" stroke-linecap="round"' + g + '/>' +
      (set === 'neon' ? '' : '<circle cx="16" cy="16" r="10.2" fill="none" stroke="#0b0f17" stroke-width="1" opacity="0.85"/>');
  }

  /** The SVG text for one set + kind (size px; accent '#rrggbb'). */
  function svg(set, kind, size, accent) {
    set = normSet(set); if (set === 'system') set = DEF_SET;
    const k = KINDS[kind] || KINDS.default, s = clampSize(size), a = hex(accent) || DEF_ACCENT, st = style(set, a);
    let body = '';
    if (k.shape === 'arrow') body = shapePath(PATH.arrow, st);
    else if (k.shape === 'hand') body = shapePath(PATH.hand, st);
    else if (k.shape === 'ibeam') {
      body = set === 'outline'
        ? '<path d="' + PATH.ibeamLine + '" fill="none" stroke="' + a + '" stroke-width="2.05" stroke-linecap="round"/>'
        : shapePath(PATH.ibeam, st);
    } else if (k.shape === 'busy') body = busy(set, st, a);
    else if (k.shape === 'progress') {
      // arrow (a bit smaller) + the busy mark at the bottom right
      body = '<g transform="scale(0.8)">' + shapePath(PATH.arrow, st) + '</g>' +
        '<g transform="translate(15 15) scale(0.5)">' + busy(set, st, a) + '</g>';
    } else if (k.shape === 'move') body = shapePath(PATH.move, st);
    else if (k.shape === 'resize') body = shapePath(PATH.resize, st, k.rot ? ' transform="rotate(' + k.rot + ' 16 16)"' : '');
    return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32" width="' + s + '" height="' + s + '" fill="none">' +
      (st.glow ? GLOW : '') + body + '</svg>';
  }
  /** CSS cursor value: url("data:…") x y, keyword */
  function cursorValue(set, kind, size, accent) {
    const k = KINDS[kind] || KINDS.default, h = hotspot(kind, size);
    return 'url("data:image/svg+xml,' + encodeURIComponent(svg(set, kind, size, accent)) + '") ' + h[0] + ' ' + h[1] + ', ' + k.kw;
  }

  /* ---- H181 edge guard: crop the image so it never sticks out of the visible page ----
     Chromium drops a custom cursor whose image rect (pointer − hotspot, image size) is not fully inside the
     page and shows the keyword. Near an edge we cut the image on that side (same drawing, smaller viewBox). */
  const EDGE_STEP = 4;      // rooms are rounded DOWN to 4 px steps (fewer images; always on the safe side)
  const EDGE_PAD = 2;       // extra px of safety (rounding, zoom)
  const EDGE_MIN = 6;       // less than 6 px of image left → just the keyword (the system cursor stays visible)
  const r3 = (n) => Math.round(n * 1000) / 1000;
  /** Crop for one kind: px to cut from each side, from the room (px) the pointer has on each side. */
  function crop(kind, size, room) {
    const s = clampSize(size), h = hotspot(kind, size);
    const l = Math.max(0, h[0] - room.l), t = Math.max(0, h[1] - room.t);
    // room.r / room.b = whole px right of / below the pointer's own pixel, so the image may reach room + 1 past the hotspot
    const r = Math.max(0, s - h[0] - room.r - 1), b = Math.max(0, s - h[1] - room.b - 1);
    return { l, t, r, b, w: s - l - r, h: s - t - b };
  }
  /** SVG cut to a crop (viewBox in the 32 box, width / height in px). No crop = svg(). */
  function svgCrop(set, kind, size, accent, c) {
    const full = svg(set, kind, size, accent);
    if (!c || (!c.l && !c.t && !c.r && !c.b)) return full;
    const s = clampSize(size), f = 32 / s;
    return full.replace('viewBox="0 0 32 32" width="' + s + '" height="' + s + '"',
      'viewBox="' + r3(c.l * f) + ' ' + r3(c.t * f) + ' ' + r3(c.w * f) + ' ' + r3(c.h * f) + '" width="' + c.w + '" height="' + c.h + '"');
  }
  /** Cursor value for a kind with the pointer's room on each side (undefined room = no crop). */
  function edgeValue(set, kind, size, accent, room) {
    const k = KINDS[kind] || KINDS.default;
    if (!room) return cursorValue(set, kind, size, accent);
    const c = crop(kind, size, room);
    if (c.w < EDGE_MIN || c.h < EDGE_MIN) return k.kw;
    const h = hotspot(kind, size);
    return 'url("data:image/svg+xml,' + encodeURIComponent(svgCrop(set, kind, size, accent, c)) + '") ' + (h[0] - c.l) + ' ' + (h[1] - c.t) + ', ' + k.kw;
  }
  /** Room on each side (rounded down to EDGE_STEP, capped at the size) for a pointer at x, y in a w × h page.
      Returns null when no side is closer than the size (= no crop needed for any kind). */
  function edgeRoom(x, y, w, h, size) {
    const s = clampSize(size);
    const q = (v) => Math.min(s, Math.max(0, Math.floor((v - EDGE_PAD) / EDGE_STEP) * EDGE_STEP));
    const room = { l: q(Math.floor(x)), t: q(Math.floor(y)), r: q(w - 1 - Math.floor(x)), b: q(h - 1 - Math.floor(y)) };
    return room.l >= s && room.t >= s && room.r >= s && room.b >= s ? null : room;
  }
  /** CSS variable name for a kind. */
  const varName = (kind) => '--hc-' + kind;
  /** { '--hc-default': value, … } for every kind (room → cropped). */
  function vars(set, size, accent, room) {
    const o = {};
    Object.keys(KINDS).forEach((k) => { o[varName(k)] = edgeValue(set, k, size, accent, room); });
    return o;
  }
  const varsText = (o) => Object.keys(o).map((k) => k + ': ' + o[k] + ';').join(' ');

  /* Where each kind applies on the Hub page (scoped under html.hub-cursor so 'system' = no rules at all).
     Existing shell cursors: wm.css resize edges (.wm-rz-*), body.wm-dragging (grabbing → move), osk grip (grab → move). */
  const S = 'html.hub-cursor ';
  const RULES = [
    ['default', [S, S + 'body', S + 'button:disabled', S + '[aria-disabled="true"]']],
    ['pointer', [S + 'a[href]', S + 'button:not(:disabled)', S + '[role="button"]', S + '[role="menuitem"]', S + '[role="tab"]', S + 'summary',
      S + 'select', S + 'label[for]', S + 'input[type="checkbox"]', S + 'input[type="radio"]', S + 'input[type="range"]', S + 'input[type="color"]',
      S + 'input[type="button"]', S + 'input[type="submit"]', S + '[onclick]',
      // shell items that are not <button> but have cursor: pointer in their own CSS (hub_main / hub_drives / wm / notify / dialog)
      S + '.cat-btn', S + '.menu-cat', S + '.tile-app', S + '.drv', S + '.gb-tab', S + '.wm-task', S + '.fly-app', S + '.fly-row',
      S + '.hn-card:not(.receiving)', S + '.uid-all']],
    ['text', [S + 'input:not([type])', S + 'input[type="text"]', S + 'input[type="search"]', S + 'input[type="email"]', S + 'input[type="url"]',
      S + 'input[type="password"]', S + 'input[type="number"]', S + 'input[type="tel"]', S + 'textarea', S + '[contenteditable=""]', S + '[contenteditable="true"]']],
    ['progress', [S + '[aria-busy="true"]', S + '.hub-busy']],
    ['wait', [S + '.hub-wait']],
    ['move', [S + 'body.wm-dragging', S + 'body.wm-dragging *', S + '#hub-osk .osk-grip', S + 'body.osk-dragging #hub-osk .osk-grip']],
    ['ew-resize', [S + '.wm-rz-e', S + '.wm-rz-w']],
    ['ns-resize', [S + '.wm-rz-n', S + '.wm-rz-s']],
    ['nwse-resize', [S + '.wm-rz-nw', S + '.wm-rz-se']],
    ['nesw-resize', [S + '.wm-rz-ne', S + '.wm-rz-sw']]
  ];
  /* H181: every Hub shell CSS rule that sets its own cursor, in file order. A cursor declared on an element beats
     the one it would inherit from html / body (even an !important one), so e.g. .wm-bar { cursor: default } kept
     the system arrow on every title bar. Same selector under html.hub-cursor + !important wins again. Kept in
     step with the CSS by hub/tests/look/hub_cursor_cover.test.cjs ([selector, kind]; grab / grabbing → move).
     (before H185) step with the CSS by hub/tests/hub_cursor_cover.test.cjs ([selector, kind]; grab / grabbing → move). */
  const SHELL = [
    // hub/core/hub_main.css
    ['.cat-btn', 'pointer'], ['.menu .menu-cat', 'pointer'], ['.menu button.app', 'pointer'], ['.tile-app', 'pointer'],
    ['#hub-app-missing .hub-missing-btn', 'pointer'],
    // desktop/wm/wm.css
    ['.wm-bar', 'default'], ['.gb-tab', 'pointer'], ['.gb-qbtn', 'pointer'], ['.gb-qbtn:disabled', 'default'], ['.gb-qbtn.gb-qbtn-off', 'default'],
    ['.gb-qtext', 'default'], ['.gb-tabmenu-it', 'pointer'], ['.wm-btn', 'pointer'], ['body.wm-dragging', 'move'],
    ['.wm-rz-n', 'ns-resize'], ['.wm-rz-s', 'ns-resize'], ['.wm-rz-e', 'ew-resize'], ['.wm-rz-w', 'ew-resize'],
    ['.wm-rz-ne', 'nesw-resize'], ['.wm-rz-sw', 'nesw-resize'], ['.wm-rz-nw', 'nwse-resize'], ['.wm-rz-se', 'nwse-resize'],
    ['#wm-start', 'pointer'], ['.wm-task', 'pointer'], ['#wm-showdesk', 'pointer'], ['#wm-search', 'pointer'], ['#wm-fs', 'pointer'],
    ['.wm-meter', 'pointer'], ['.wm-ws button', 'pointer'],
    // desktop/menu/hub_flyout.css, shared/ctxmenu/ctxmenu.css, shared/dialog/dialog.css
    ['.menu-fly .fly-app', 'pointer'], ['.menu-fly .fly-row', 'pointer'], ['.ctx-item', 'pointer'], ['.ctx-item:disabled', 'default'],
    ['.uid-all', 'pointer'], ['.uid-btn', 'pointer'],
    // desktop/controller/hub_controller.css
    ['.gb-btn', 'pointer'], ['.ctrl-btn', 'pointer'], ['#ctrl-close', 'pointer'], ['.ctrl-disconnect', 'pointer'], ['.ctrl-newcode', 'pointer'], ['.ls-btn', 'pointer'],
    // desktop/notify/hub_notification.css
    ['.hn-card', 'pointer'], ['.hn-card.receiving', 'default'], ['.hn-close', 'pointer'], ['.hv-close', 'pointer'], ['.hv-print', 'pointer'],
    ['.hv-nav', 'pointer'], ['#hub-notify .hn-notice.static', 'default'],
    // shared/link/link.css, desktop/panels/hub_chat.css, desktop/panels/hub_panels.css
    ['.sl-openin button', 'pointer'], ['#chat-panel .cp-send', 'pointer'], ['#ctrl-popover #ctrl-close', 'pointer'], ['#chat-panel .hp-x', 'pointer'],
    ['#chat-panel .cp-full', 'pointer'], ['#ctrl-popover .hp-btn', 'pointer'], ['.hp-join .hp-go', 'pointer'], ['.hp-name', 'pointer'],
    ['.hp-cam .hp-cam-cancel', 'pointer'],
    // desktop/notify/hub_notifcenter.css
    ['#notif-panel .hp-x', 'pointer'], ['.np-dnd', 'pointer'], ['#notif-panel .np-btn', 'pointer'], ['.np-item', 'pointer'], ['.np-del', 'pointer'],
    // shared/google/google.css, hub/drives/hub_drives.css
    ['.gdc-btn', 'pointer'], ['.gdc-btn:disabled', 'default'], ['.drv', 'pointer'],
    // hub/osk/osk.css
    ['#hub-osk .osk-grip', 'move'], ['body.osk-dragging #hub-osk .osk-grip', 'move'], ['#hub-osk .osk-close', 'pointer'], ['#hub-osk .kk', 'pointer'],
    ['.wm-osk-btn', 'pointer'],
    // hub/update/hub_update.css, hub/core/hub_lock.css, hub/core/hub_break.css, hub/core/hub_splash.css
    ['#hub-upd-note button', 'pointer'], ['#hub-lock', 'default'], ['#hub-lock .hub-lock-key', 'pointer'], ['#hub-lock .hub-lock-recover', 'pointer'],
    ['#hub-break', 'default'], ['#hub-break button', 'pointer'], ['#hub-break-grace button', 'pointer'], ['#hub-splash', 'default']
  ];

  /** The full stylesheet text for a set / size / accent ('' for 'system'). */
  // (before H181)
  // function css(set, size, accent) {
  //   set = normSet(set);
  //   if (set === 'system') return '';
  //   return '/* H180 Hub cursors: ' + set + ' ' + clampSize(size) + 'px */\n' + RULES.map((r) =>
  //     r[1].join(',\n') + ' { cursor: ' + cursorValue(set, r[0], size, accent) + ' !important; }').join('\n') + '\n';
  // }
  // H181: images once, in --hc-<kind> variables on html.hub-cursor (the edge guard overrides them inline);
  // generic RULES first, then the SHELL rules in their CSS file order (so the files' own order still decides ties).
  function css(set, size, accent) {
    set = normSet(set);
    if (set === 'system') return '';
    const rule = (sels, kind) => sels.join(',\n') + ' { cursor: var(' + varName(kind) + ') !important; }';
    return '/* H181 Hub cursors: ' + set + ' ' + clampSize(size) + 'px */\n' +
      S.trim() + ' { ' + varsText(vars(set, size, accent)) + ' }\n' +
      RULES.map((r) => rule(r[1], r[0])).join('\n') + '\n' +
      SHELL.map((r) => rule([S + r[0]], r[1])).join('\n') + '\n';
  }

  /* ---- H181: app windows (same-origin iframes) ---- */
  /* CSS keyword → the kind we draw for it (the fallback keyword in the value is the kind's own). */
  const ALIAS = {
    default: 'default', pointer: 'pointer', text: 'text', wait: 'wait', progress: 'progress',
    move: 'move', grab: 'move', grabbing: 'move', 'all-scroll': 'move',
    'ew-resize': 'ew-resize', 'e-resize': 'ew-resize', 'w-resize': 'ew-resize',
    'ns-resize': 'ns-resize', 'n-resize': 'ns-resize', 's-resize': 'ns-resize',
    'nwse-resize': 'nwse-resize', 'nw-resize': 'nwse-resize', 'se-resize': 'nwse-resize',
    'nesw-resize': 'nesw-resize', 'ne-resize': 'nesw-resize', 'sw-resize': 'nesw-resize'
  };
  /** Base sheet for an app document: variables + zero-specificity rules, so any rule of the app wins. */
  function frameCss(set, size, accent) {
    set = normSet(set);
    if (set === 'system') return '';
    const w = (list) => list.map((x) => ':where(' + x + ')').join(', ');
    return '/* H181 Hub cursors in this app (from the Hub, hub/core/hub_cursor.js) */\n' +
      ':where(html) { ' + varsText(vars(set, size, accent)) + ' }\n' +
      ':where(html) { cursor: var(--hc-default); }\n' +
      w(['a[href]', 'button:not(:disabled)', '[role="button"]', '[role="menuitem"]', '[role="tab"]', 'summary', 'select', 'label[for]',
        'input[type="checkbox"]', 'input[type="radio"]', 'input[type="range"]', 'input[type="color"]', 'input[type="button"]',
        'input[type="submit"]', 'input[type="reset"]', 'input[type="file"]']) + ' { cursor: var(--hc-pointer); }\n' +
      w(['input:not([type])', 'input[type="text"]', 'input[type="search"]', 'input[type="email"]', 'input[type="url"]', 'input[type="password"]',
        'input[type="number"]', 'input[type="tel"]', 'textarea', '[contenteditable=""]', '[contenteditable="true"]']) + ' { cursor: var(--hc-text); }\n' +
      w(['button:disabled', '[aria-disabled="true"]']) + ' { cursor: var(--hc-default); }\n' +
      w(['[aria-busy="true"]']) + ' { cursor: var(--hc-progress); }\n';
  }
  /** One mirrored declaration for an app cursor value, or '' to leave the rule alone (url(), var(), lists …). */
  function mirrorDecl(value, important) {
    const v = String(value || '').trim().toLowerCase();
    if (!/^[a-z-]+$/.test(v)) return '';
    const imp = important ? ' !important' : '';
    return ALIAS[v] ? 'cursor: var(' + varName(ALIAS[v]) + ')' + imp + ';' : 'cursor: ' + v + imp + ';';
  }
  /** Mirror text from a CSSOM-like rule list (also used by the tests with plain objects):
      style rules {selectorText, style:{getPropertyValue, getPropertyPriority}}, @media / @supports
      {conditionText, cssRules}, @import {styleSheet}. Other rules (layers, keyframes, nested …) are skipped. */
  function mirrorRules(list, depth) {
    let out = '';
    depth = depth || 0;
    if (!list || depth > 4) return out;
    for (let i = 0; i < list.length; i++) {
      const r = list[i];
      if (!r) continue;
      try {
        if (r.selectorText && r.style && typeof r.style.getPropertyValue === 'function') {
          const d = mirrorDecl(r.style.getPropertyValue('cursor'), r.style.getPropertyPriority && r.style.getPropertyPriority('cursor') === 'important');
          if (d) out += r.selectorText + ' { ' + d + ' }\n';
        } else if (r.styleSheet) {
          out += mirrorRules(r.styleSheet.cssRules, depth + 1);
        } else if (r.cssRules && r.conditionText != null) {
          const inner = mirrorRules(r.cssRules, depth + 1);
          if (inner) out += (r.type === 12 || (r.constructor && r.constructor.name === 'CSSSupportsRule') ? '@supports ' : '@media ') + r.conditionText + ' {\n' + inner + '}\n';
        }
      } catch (_) { /* odd rule: skip */ }
    }
    return out;
  }
  /** Mirror text for every same-origin stylesheet of a document (cross-origin sheets throw → skipped). */
  function mirrorDoc(doc) {
    let out = '';
    const sheets = doc.styleSheets || [];
    for (let i = 0; i < sheets.length; i++) {
      const sh = sheets[i];
      try {
        const own = sh.ownerNode && sh.ownerNode.id;
        if (own === 'hub-cursor-base' || own === 'hub-cursor-mirror' || own === 'hub-noscrollbar') continue;
        out += mirrorRules(sh.cssRules);
      } catch (_) { /* cross-origin sheet */ }
    }
    return out ? '/* H181 Hub cursors: this app\'s own cursor rules, same order, Hub images */\n' + out : '';
  }
  /** Apps on? (not for 'system', and not when Settings › Look › Use in apps is off). */
  const appsOn = (set, flag) => normSet(set) !== 'system' && String(flag || '') !== '0';

  /* ---- browser side ---- */
  const get = (k) => { try { return localStorage.getItem(P + k) || ''; } catch (_) { return ''; } };
  /** Accent: the saved key, else the theme's --accent (XP / Glass may set their own), else the Hub blue. */
  function accentNow() {
    const saved = hex(get('accent'));
    if (saved) return saved;
    try { const c = hex(getComputedStyle(document.documentElement).getPropertyValue('--accent')); if (c) return c; } catch (_) { /* old */ }
    return DEF_ACCENT;
  }
  let last = null;
  let now = { set: DEF_SET, size: DEF_SIZE, acc: DEF_ACCENT, apps: true };   // H181: read by the edge guard and frames
  function apply() {
    if (typeof document === 'undefined') return;
    const set = normSet(get('cursor')), size = clampSize(get('cursorSize')), acc = accentNow();
    const key = set + '|' + size + '|' + acc;
    const de = document.documentElement;
    de.classList.toggle('hub-cursor', set !== 'system');
    now = { set, size, acc, apps: appsOn(set, get('cursorApps')) };
    // if (key === last) return;   (before H181: apps must also follow the cursorApps switch)
    if (key !== last) {
      last = key;
      let el = document.getElementById('hub-cursor');
      if (!el) { el = document.createElement('style'); el.id = 'hub-cursor'; (document.head || de).appendChild(el); }
      el.textContent = css(set, size, acc);
      edgeClear(de);   // H181: old cropped images are for the old set / size / accent
    }
    frames();   // H181: every open app window follows (cheap when nothing changed)
  }

  /* ---- H181 edge guard (browser) ---- */
  const VAR_KEYS = Object.keys(KINDS).map(varName);
  const edgeCache = new Map();   // set|size|acc|room → vars
  function edgeVars(room) {
    const k = now.set + '|' + now.size + '|' + now.acc + '|' + room.l + ',' + room.t + ',' + room.r + ',' + room.b;
    let v = edgeCache.get(k);
    if (!v) {
      if (edgeCache.size > 150) edgeCache.clear();
      v = vars(now.set, now.size, now.acc, room);
      edgeCache.set(k, v);
    }
    return v;
  }
  function edgeClear(de) {
    if (!de || !de.__hubEdge) return;
    de.__hubEdge = '';
    VAR_KEYS.forEach((n) => de.style.removeProperty(n));
  }
  /** Pointer at (x, y) in the TOP page → set / clear cropped variables on docEl (the Hub's or an app's <html>). */
  function edgeAt(de, x, y) {
    if (now.set === 'system') { edgeClear(de); return; }
    const top = document.documentElement;
    const room = edgeRoom(x, y, top.clientWidth || window.innerWidth, top.clientHeight || window.innerHeight, now.size);
    if (!room) { edgeClear(de); return; }
    const k = now.set + '|' + now.size + '|' + now.acc + '|' + room.l + ',' + room.t + ',' + room.r + ',' + room.b;
    if (de.__hubEdge === k) return;
    de.__hubEdge = k;
    const v = edgeVars(room);
    VAR_KEYS.forEach((n) => de.style.setProperty(n, v[n]));
  }
  function guard(doc, offset) {
    if (!doc || doc.__hubCurGuard) return;
    doc.__hubCurGuard = true;
    doc.addEventListener('pointermove', (e) => {
      if (e.pointerType && e.pointerType !== 'mouse' && e.pointerType !== 'pen') return;
      const o = offset ? offset() : null;
      if (offset && !o) return;
      edgeAt(doc.documentElement, e.clientX + (o ? o.x : 0), e.clientY + (o ? o.y : 0));
    }, { passive: true, capture: true });
  }

  /* ---- H181 app windows ---- */
  const RESCAN_MS = 2000;
  /** Style element by id in an app document; first = put it first in <head> (the base sheet). */
  function styleIn(doc, id, first) {
    let el = doc.getElementById(id);
    if (!el) {
      el = doc.createElement('style'); el.id = id;
      const h = doc.head || doc.documentElement;
      if (first && h.firstChild) h.insertBefore(el, h.firstChild); else h.appendChild(el);
    }
    return el;
  }
  function frameDoc(f) {
    let doc = null;
    try { doc = f.contentDocument; } catch (_) { return null; }   // cross-origin: cannot style it
    if (!doc || !doc.documentElement) return null;
    try { if (doc.location.href === 'about:blank') return null; } catch (_) { return null; }
    return doc;
  }
  /** Inject / refresh / remove the cursor styles in one app iframe. load = a (re)load: rebuild the mirror. */
  function frame(f, load) {
    if (!f || typeof document === 'undefined') return;
    const doc = frameDoc(f);
    if (!doc) return;
    if (!now.apps) {
      ['hub-cursor-base', 'hub-cursor-mirror'].forEach((id) => { const el = doc.getElementById(id); if (el) el.remove(); });
      edgeClear(doc.documentElement);
      doc.__hubCurKey = '';
      return;
    }
    const key = now.set + '|' + now.size + '|' + now.acc;
    if (doc.__hubCurKey !== key || !doc.getElementById('hub-cursor-base')) {
      doc.__hubCurKey = key;
      styleIn(doc, 'hub-cursor-base', true).textContent = frameCss(now.set, now.size, now.acc);
      edgeClear(doc.documentElement);
    }
    if (load || !doc.getElementById('hub-cursor-mirror')) {
      styleIn(doc, 'hub-cursor-mirror', false).textContent = mirrorDoc(doc);
      if (!doc.__hubCurRescan) {
        doc.__hubCurRescan = true;
        // late stylesheets (apps that add CSS after load): one more pass; keep the mirror last in <head>
        setTimeout(() => {
          try {
            if (!now.apps || f.contentDocument !== doc) return;
            const el = styleIn(doc, 'hub-cursor-mirror', false);
            el.textContent = mirrorDoc(doc);
            (doc.head || doc.documentElement).appendChild(el);
          } catch (_) { /* window gone */ }
        }, RESCAN_MS);
      }
    }
    guard(doc, () => {
      try { const r = f.getBoundingClientRect(); return { x: r.left + f.clientLeft, y: r.top + f.clientTop }; } catch (_) { return null; }
    });
  }
  /** Every app window frame on the Hub page (parked ones too). */
  function frames() {
    if (typeof document === 'undefined' || !document.querySelectorAll) return;
    document.querySelectorAll('.wm-body iframe').forEach((f) => frame(f, false));
  }

  // const api = { SETS, LABELS, KINDS, MIN, MAX, DEF_SIZE, DEF_SET, normSet, clampSize, hotspot, svg, cursorValue, css, apply, accentNow };   (before H181)
  const api = {
    SETS, LABELS, KINDS, MIN, MAX, DEF_SIZE, DEF_SET, normSet, clampSize, hotspot, svg, cursorValue, css, apply, accentNow,
    // H181
    RULES, SHELL, ALIAS, EDGE_MIN, crop, svgCrop, edgeValue, edgeRoom, vars, frameCss, mirrorDecl, mirrorRules, mirrorDoc, appsOn,
    frame: (f) => frame(f, true), frames
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root && typeof root.document !== 'undefined') {
    root.HubCursor = api;
    apply();   // hub_prefs.js already ran: paint now, then every HubPrefs.apply() repaints
    guard(root.document, null);   // H181: the Hub page's own edge guard (taskbar, right edge, top edge)
  }
})(typeof window !== 'undefined' ? window : null);
