/*
 * Hub cursors (hub/core/hub_cursor.js) — H180: custom mouse cursors for the Hub Desktop shell.
 * Loaded in stage 1 right after hub_prefs.js (desktop/desktop.html, a real tag). It is tiny and draws
 * everything in code: no image files, no downloads. Shapes come from the H180 mockups (options 1, 3, 4, 5, 6).
 *
 * Scope: the Hub page itself (desktop, taskbar, Start menu, window frames and resize edges). Apps run in
 * their own <iframe> documents, so inside an app the browser / the app's own cursor is used.
 *
 * localStorage keys (documented in hub/core/hub_prefs.js too):
 *   sites-hub.cursor      '' / missing = 'hub' (default) | 'blackgreen' | 'outline' | 'classic' | 'neon' | 'system'
 *                         'system' = no custom cursor (browser default). Unknown values read as 'hub'.
 *   sites-hub.cursorSize  pixels 16 .. 64 ('' = 24). Browsers ignore cursor images over 128 px, and some
 *                         (Chrome on Windows) fall back near the screen edges above 32 px, so we cap at 64.
 *
 * Sets:
 *   hub        accent fill, dark #0b0f17 outline — recolours with the accent / theme (default)
 *   blackgreen pure black #000 fill, bright #00ff66 outline
 *   outline    no fill, 2 px accent stroke
 *   classic    white fill, black outline, hourglass busy — the high-contrast option
 *   neon       accent fill, light edge and a soft glow (SVG filter)
 *
 * How: one <style id="hub-cursor"> with CSS cursor rules: url("data:image/svg+xml,…") hotX hotY, <keyword>.
 * The keyword is the fallback if the browser refuses the image. Each SVG is drawn in a 32×32 viewBox and
 * sized by its width / height attributes; the hotspot is scaled the same way.
 * Live: hub_prefs.js apply() calls HubCursor.apply() (Settings change, storage event, hub-prefs message),
 * so a new accent / theme / set / size repaints at once. apply() rewrites the style only when it changed.
 * Node: module.exports = the same pure helpers (hub/tests/hub_cursor.test.cjs).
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
    hand: 'M14.4 1.7 c1.55 0 2.75 1.15 2.75 2.7 v10.1 h0.2 V8.4 c0-1.35 1.1-2.45 2.45-2.45 s2.45 1.1 2.45 2.45 v6.5 h0.2 V10.1 c0-1.25 1.05-2.25 2.3-2.25 s2.3 1 2.3 2.25 v8.2 c0 0.85 0.12 1.5 0.5 2.1 l1.8-1.65 c0.95-0.85 2.35-0.7 3.1 0.35 c0.75 1.05 0.5 2.45-0.5 3.2 l-6.3 5.1 C24.3 28.8 22.3 29.9 18.3 29.9 c-4.65 0-8.1-2.8-8.1-7.2 v-6.3 L7 13.1 c-1.3-1.25-1.25-3.3 0.2-4.45 c1.4-1.1 3.35-0.85 4.5 0.4 l2.7 3.05 V4.4 c0-1.55 1.2-2.7 2.8-2.7 z',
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
  /** The full stylesheet text for a set / size / accent ('' for 'system'). */
  function css(set, size, accent) {
    set = normSet(set);
    if (set === 'system') return '';
    return '/* H180 Hub cursors: ' + set + ' ' + clampSize(size) + 'px */\n' + RULES.map((r) =>
      r[1].join(',\n') + ' { cursor: ' + cursorValue(set, r[0], size, accent) + ' !important; }').join('\n') + '\n';
  }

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
  function apply() {
    if (typeof document === 'undefined') return;
    const set = normSet(get('cursor')), size = clampSize(get('cursorSize')), acc = accentNow();
    const key = set + '|' + size + '|' + acc;
    const de = document.documentElement;
    de.classList.toggle('hub-cursor', set !== 'system');
    if (key === last) return;
    last = key;
    let el = document.getElementById('hub-cursor');
    if (!el) { el = document.createElement('style'); el.id = 'hub-cursor'; (document.head || de).appendChild(el); }
    el.textContent = css(set, size, acc);
  }

  const api = { SETS, LABELS, KINDS, MIN, MAX, DEF_SIZE, DEF_SET, normSet, clampSize, hotspot, svg, cursorValue, css, apply, accentNow };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root && typeof root.document !== 'undefined') {
    root.HubCursor = api;
    apply();   // hub_prefs.js already ran: paint now, then every HubPrefs.apply() repaints
  }
})(typeof window !== 'undefined' ? window : null);
