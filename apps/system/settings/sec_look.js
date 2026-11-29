/*
 * Settings → Look (apps/system/settings/sec_look.js). Accent colour (presets + custom picker,
 * key 'accent'), Dark / Light / Glass theme (key 'theme'; H61 Glass = 'glass' '1' + theme 'light'),
 * Reduce transparency (H61, key 'glassSolid', Glass only) and animations On / Reduced (no jelly) /
 * Off (key 'motion'). Applied live to the Hub (hub_prefs.js) and to this app.
 * H63 Eye comfort (#look/eye): Warmth slider 0 (Off) .. 100 (Very warm), key 'eyeWarm' ('' = 50);
 * When: Off / Always / Scheduled (key 'eyeMode' '' | 'always' | 'sched') with From / To time inputs
 * (keys 'eyeFrom' / 'eyeTo', '' = 19:00 / 06:00; hub/core/hub_daynight.js). The Hub draws the warm
 * layer (hub/core/hub_eye.js); a pick here clears the 🌙 override (key 'eyeNow').
 * H64 Theme: Auto / Light / Dark / Glass. Auto = key 'themeAuto' '1' with Sunrise / Sunset time inputs
 * ('themeSunrise' / 'themeSunset', '' = 06:00 / 18:00) and an Offset slider -2 h .. +2 h, 15 min steps
 * ('themeOffset' minutes, '' = 0); the effective 'light' / 'dark' stays in 'theme' (hub/core/hub_autotheme.js).
 * Status line: 'Dark now. Light at 07:00.' Light / Dark / Glass clear Auto; Auto clears Glass.
 * H104 Theme: Auto / Light / Dark / Glass / XP. XP = key 'xp' '1' + theme 'light' (like Glass, so apps reading
 * sites-hub.theme see Light). Every pick sets glass and xp to match (only one of them is ever '1'); Auto clears both.
 * H132a: split into Mode (Light / Dark / Auto, keys theme + themeAuto) and Theme (Hub / XP / Glass, keys xp / glass).
 * Same saved values as before. Glass / XP stay Light only (H132b / H132c): picking one sets Mode Light; Dark / Auto
 * clear them (Theme back to Hub). Old one-list picks read as: Light = Hub + Light, Dark = Hub + Dark, Auto = Hub + Auto,
 * Glass = Glass + Light, XP = XP + Light.
 * H132b: XP has Light and Dark: it keeps its pick in every Mode. Only Glass is Light only (H132c).
 * H132c: Glass has Light and Dark too: Mode and Theme are fully separate (no pick changes the other).
 * H180 Mouse cursor (#look/cursor): set picker Hub (default) / Black + Green / Outline / Classic (contrast) /
 * Neon Glow / System default (key 'cursor', '' = 'hub') with small previews drawn by the Hub's
 * hub/core/hub_cursor.js (parent.HubCursor; no previews when Settings runs outside the Hub), and a Size
 * slider 16 .. 64 px (key 'cursorSize', '' = 24). Applied live by hub_prefs.js apply() → HubCursor.apply().
 * H181: 'Use in apps' switch (key 'cursorApps', '0' = off, default on): the cursor also shows inside app windows.
 */
(function () {
  'use strict';
  const S = window.SettingsStore, ui = window.Settings.ui;
  const ACCENTS = ['#6ea8fe', '#a78bfa', '#f472b6', '#fb923c', '#facc15', '#34d399', '#22d3ee'];
  Settings.add({
    id: 'look', title: 'Look', icon: '\uD83C\uDFA8',
    render(pane, sub) {
      const row = ui.el('div', 'accents');
      const cur = () => (S.get('accent') || ACCENTS[0]).toLowerCase();
      const paint = () => row.querySelectorAll('.accent').forEach((b) => {
        const on = b.dataset.c === cur() || (b.classList.contains('accent-custom') && ACCENTS.indexOf(cur()) < 0);
        b.classList.toggle('on', on);
      });
      ACCENTS.forEach((c) => {
        const b = ui.el('button', 'accent');
        b.type = 'button';
        b.dataset.c = c;
        b.style.background = c;
        b.setAttribute('aria-label', 'Accent ' + c);
        b.addEventListener('click', () => { S.set('accent', c === ACCENTS[0] ? '' : c); paint(); });
        row.appendChild(b);
      });
      const cl = ui.el('label', 'accent accent-custom');
      cl.title = 'Custom colour';
      const pk = document.createElement('input');
      pk.type = 'color'; pk.value = cur(); pk.setAttribute('aria-label', 'Custom accent colour');
      pk.addEventListener('input', () => { S.set('accent', pk.value.toLowerCase()); paint(); });
      cl.appendChild(pk);
      row.appendChild(cl);
      paint();
      /* H60a (before H61):
      const theme = ui.choice([
        { value: 'dark', label: 'Dark' }, { value: 'light', label: 'Light' }
      // ], S.get('theme', 'dark'), (v) => S.set('theme', v === 'dark' ? '' : v));   // legacy: Dark default, saved as ''
      ], S.get('theme') === 'dark' ? 'dark' : 'light', (v) => S.set('theme', v));   // H60a: Light default, both saved
      */
      /* H61 (before H64):
      // H61: + Glass. Saved as glass '1' with theme 'light', so apps reading sites-hub.theme see Light.
      const curTheme = () => {
        const t = S.get('theme');
        return t === 'dark' ? 'dark' : (t === 'glass' || S.get('glass') === '1') ? 'glass' : 'light';
      };
      const theme = ui.choice([
        { value: 'dark', label: 'Dark' }, { value: 'light', label: 'Light' }, { value: 'glass', label: 'Glass', hint: 'Frosted' }
      ], curTheme(), (v) => {
        S.set('glass', v === 'glass' ? '1' : '');
        S.set('theme', v === 'glass' ? 'light' : v);
        solid.style.display = v === 'glass' ? '' : 'none';
      });
      */
      /* H64 (before H104):
      // H64: Auto / Light / Dark / Glass. Auto = themeAuto '1'; the effective 'light' / 'dark' is kept in
      // theme (by the Hub's hub_autotheme.js, or this page's copy when Settings runs on its own), so apps
      // reading sites-hub.theme follow. Picking Light / Dark / Glass clears Auto; Auto clears Glass.
      const AT = () => { const h = S.hub && S.hub(); return (h && h.HubAutoTheme) || window.HubAutoTheme || null; };
      const curTheme = () => {
        if (S.get('themeAuto') === '1') return 'auto';
        const t = S.get('theme');
        return t === 'dark' ? 'dark' : (t === 'glass' || S.get('glass') === '1') ? 'glass' : 'light';
      };
      const autoNow = () => { const a = AT(); if (a && a.on()) S.set('theme', a.effective()); };   // write the effective theme now
      const theme = ui.choice([
        { value: 'auto', label: 'Auto', hint: 'Light by day' }, { value: 'light', label: 'Light' },
        { value: 'dark', label: 'Dark' }, { value: 'glass', label: 'Glass', hint: 'Frosted' }
      ], curTheme(), (v) => {
        S.set('themeAuto', v === 'auto' ? '1' : '');   // first: while Auto is still on, the Hub would clear a new glass '1'
        S.set('glass', v === 'glass' ? '1' : '');
        if (v === 'auto') autoNow();
        else S.set('theme', v === 'glass' ? 'light' : v);
        solid.style.display = v === 'glass' ? '' : 'none';
        autoBox.hidden = v !== 'auto';
        autoStatus();
      });
      */
      /* (before H132a): one list for darkness and look
      // H104: Auto / Light / Dark / Glass / XP. Auto = themeAuto '1'; the effective 'light' / 'dark' is kept in
      // theme (by the Hub's hub_autotheme.js, or this page's copy when Settings runs on its own), so apps
      // reading sites-hub.theme follow. Glass and XP are both saved with theme 'light' + their own key '1'.
      // Picking Light / Dark / Glass / XP clears Auto; Auto clears Glass and XP.
      const AT = () => { const h = S.hub && S.hub(); return (h && h.HubAutoTheme) || window.HubAutoTheme || null; };
      const curTheme = () => {
        if (S.get('themeAuto') === '1') return 'auto';
        const t = S.get('theme');
        if (t === 'dark') return 'dark';
        if (t === 'xp' || S.get('xp') === '1') return 'xp';   // XP wins over a stale glass '1' (as in hub_prefs.js)
        return (t === 'glass' || S.get('glass') === '1') ? 'glass' : 'light';
      };
      const autoNow = () => { const a = AT(); if (a && a.on()) S.set('theme', a.effective()); };   // write the effective theme now
      const theme = ui.choice([
        { value: 'auto', label: 'Auto', hint: 'Light by day' }, { value: 'light', label: 'Light' },
        { value: 'dark', label: 'Dark' }, { value: 'glass', label: 'Glass', hint: 'Frosted' },
        { value: 'xp', label: 'XP', hint: 'Classic blue' }
      ], curTheme(), (v) => {
        S.set('themeAuto', v === 'auto' ? '1' : '');   // first: while Auto is still on, the Hub would clear a new glass / xp '1'
        S.set('glass', v === 'glass' ? '1' : '');
        S.set('xp', v === 'xp' ? '1' : '');
        if (v === 'auto') autoNow();
        else S.set('theme', v === 'glass' || v === 'xp' ? 'light' : v);
        solid.style.display = v === 'glass' ? '' : 'none';
        autoBox.hidden = v !== 'auto';
        autoStatus();
      });
      */
      // H132a: two settings. Mode = the old Auto / Light / Dark (same keys: themeAuto '1', theme 'light' | 'dark';
      // Auto follows the day-night times below, hub/core/hub_autotheme.js). Theme = the look: Hub (no key),
      // Glass (glass '1') or XP (xp '1'). Only the Hub theme has Light and Dark for now; Glass (H132c) and
      // XP (H132b) stay Light only, as before: picking one of them sets Mode to Light, and picking Dark or
      // Auto while one of them is on goes back to the Hub theme. Saved values are the same as before H132a.
      const AT = () => { const h = S.hub && S.hub(); return (h && h.HubAutoTheme) || window.HubAutoTheme || null; };
      const curMode = () => (S.get('themeAuto') === '1' ? 'auto' : S.get('theme') === 'dark' ? 'dark' : 'light');
      /* (before H132b)
      const curLook = () => {
        if (curMode() !== 'light') return 'hub';   // Dark / Auto: Glass and XP are ignored (hub_prefs.js)
        const t = S.get('theme');
        if (t === 'xp' || S.get('xp') === '1') return 'xp';   // XP wins over a stale glass '1' (as in hub_prefs.js)
        return (t === 'glass' || S.get('glass') === '1') ? 'glass' : 'hub';
      };
      */
      /* (before H132c)
      // H132b: XP has Light and Dark, so it shows in every Mode; Glass is still Light only (ignored in Dark / Auto)
      const curLook = () => {
        const t = S.get('theme');
        if (t === 'xp' || S.get('xp') === '1') return 'xp';   // XP wins over a stale glass '1' (as in hub_prefs.js)
        if (curMode() !== 'light') return 'hub';
        return (t === 'glass' || S.get('glass') === '1') ? 'glass' : 'hub';
      };
      */
      // H132c: every theme has Light and Dark, so the Theme pick shows in every Mode
      const curLook = () => {
        const t = S.get('theme');
        if (t === 'xp' || S.get('xp') === '1') return 'xp';   // XP wins over a stale glass '1' (as in hub_prefs.js)
        return (t === 'glass' || S.get('glass') === '1') ? 'glass' : 'hub';
      };
      const curTheme = () => { const m = curMode(); return m !== 'light' ? m : curLook() === 'hub' ? 'light' : curLook(); };   // the old one-list value (glass / xp / auto / light / dark)
      const autoNow = () => { const a = AT(); if (a && a.on()) S.set('theme', a.effective()); };   // write the effective theme now
      const mode = ui.choice([
        { value: 'light', label: 'Light' }, { value: 'dark', label: 'Dark' },
        { value: 'auto', label: 'Auto', hint: 'Light by day, Dark at night' }
      ], curMode(), (v) => {
        S.set('themeAuto', v === 'auto' ? '1' : '');   // first: while Auto is still on, the Hub would clear a new glass / xp '1'
        // if (v !== 'light') { S.set('glass', ''); S.set('xp', ''); }   // Glass and XP are Light only (until H132b / H132c)   (before H132b)
        // if (v !== 'light') S.set('glass', '');   // H132b: only Glass is Light only now (until H132c); XP keeps its pick   (before H132c)
        // H132c: Mode no longer touches the Theme pick (Hub, XP and Glass all have Light and Dark)
        if (v === 'auto') autoNow(); else S.set('theme', v);
        paintLook();
      });
      mode.id = 'look-mode';
      const theme = ui.choice([
        // { value: 'hub', label: 'Hub', hint: 'Light and Dark' }, { value: 'xp', label: 'XP', hint: 'Classic blue, Light only' },   (before H132b)
        { value: 'hub', label: 'Hub', hint: 'Light and Dark' }, { value: 'xp', label: 'XP', hint: 'Classic blue, Light and Dark' },
        // { value: 'glass', label: 'Glass', hint: 'Frosted, Light only' }   (before H132c)
        { value: 'glass', label: 'Glass', hint: 'Frosted, Light and Dark' }
      ], curLook(), (v) => {
        // if (v !== 'hub') { S.set('themeAuto', ''); S.set('theme', 'light'); }   // Glass / XP: Mode goes to Light   (before H132b)
        // if (v === 'glass') { S.set('themeAuto', ''); S.set('theme', 'light'); }   // H132b: only Glass sets Mode to Light   (before H132c)
        // H132c: a Theme pick keeps the Mode (every theme has Light and Dark)
        S.set('glass', v === 'glass' ? '1' : '');
        S.set('xp', v === 'xp' ? '1' : '');
        paintLook();
      });
      function paintLook() {
        mode.repaint(curMode()); theme.repaint(curLook());
        const c = curTheme();
        // solid.style.display = c === 'glass' ? '' : 'none';   (before H132c)
        solid.style.display = curLook() === 'glass' ? '' : 'none';   // H132c: Reduce transparency for Glass in any Mode
        autoBox.hidden = c !== 'auto';
        autoStatus();
      }
      theme.id = 'look-theme';
      /* H64: Auto theme times: Sunrise / Sunset + Offset (-2 h .. +2 h, 15 min steps) */
      const ADEF = (window.HubAutoTheme && window.HubAutoTheme.DEF) || { sunrise: '06:00', sunset: '18:00' };
      const autoBox = ui.el('div', 'auto-theme');
      autoBox.id = 'auto-theme';
      const aTimes = ui.el('div', 'eye-times');
      const aIn = (key, label, def) => {
        const l = ui.el('label', 'eye-time');
        const i = document.createElement('input');
        i.type = 'time'; i.id = 'auto-' + key; i.value = S.get(key) || def; i.required = true;
        i.addEventListener('change', () => {
          if (!/^\d{2}:\d{2}/.test(i.value)) return;
          S.set(key, i.value.slice(0, 5) === def ? '' : i.value.slice(0, 5));
          autoNow(); autoStatus();
        });
        l.append(ui.el('span', '', label), i);
        return l;
      };
      aTimes.append(aIn('themeSunrise', '\u2600\uFE0F Sunrise', ADEF.sunrise), aIn('themeSunset', '\uD83C\uDF19 Sunset', ADEF.sunset));
      const offV = () => { const n = Math.round(+S.get('themeOffset')); return isFinite(n) ? Math.max(-120, Math.min(120, n)) : 0; };
      const offName = (m) => {
        if (!m) return '0';
        const a = Math.abs(m), h = Math.floor(a / 60), mm = a % 60;
        return (m < 0 ? '\u2212' : '+') + (h ? h + ' h' : '') + (h && mm ? ' ' : '') + (mm ? mm + ' min' : '');
      };
      const oRow = ui.el('label', 'slider-row');
      oRow.id = 'auto-offset-row';
      const oTxt = ui.el('span', 'switch-text');
      oTxt.append(ui.el('b', '', 'Offset'), ui.el('small', '', 'Move both switches up to 2 hours earlier (\u2212) or later (+)'));
      const oRange = ui.el('input', 'slider');
      Object.assign(oRange, { type: 'range', min: -120, max: 120, step: 15, value: offV() });
      oRange.id = 'auto-offset';
      oRange.setAttribute('aria-label', 'Auto theme offset');
      const oVal = ui.el('output', 'slider-val', offName(offV()));
      oVal.id = 'auto-offset-val';
      oRange.addEventListener('input', () => {
        oVal.textContent = offName(+oRange.value);
        S.set('themeOffset', +oRange.value === 0 ? '' : String(+oRange.value));
        autoNow(); autoStatus();
      });
      oRow.append(oTxt, oRange, oVal);
      const aSt = ui.note('');
      aSt.id = 'auto-status';
      const hm = (d) => String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
      function autoStatus() {
        const a = AT();
        if (!a) { aSt.textContent = ''; return; }
        const s = a.state();
        let t = (s.dark ? 'Dark now.' : 'Light now.') + (s.next ? ' ' + (s.dark ? 'Light' : 'Dark') + ' at ' + hm(s.next) + '.' : ' (Sunrise and Sunset are the same, so it stays Light.)');
        t += ' Dark ' + s.darkAt + ' \u2013 ' + s.lightAt + ' (Sunset ' + s.sunset + ' / Sunrise ' + s.sunrise + (s.offset ? ', offset ' + offName(s.offset) : '') + ').';
        aSt.textContent = t;
      }
      autoBox.append(aTimes, oRow, aSt);
      autoBox.hidden = curTheme() !== 'auto';
      autoStatus();
      S.onChange((k) => {   // own picks + other tabs / the Hub's clock switch (storage events)
        // if (k && k.indexOf('theme') !== 0 && k !== 'glass') return;   (before H104)
        if (k && k.indexOf('theme') !== 0 && k !== 'glass' && k !== 'xp') return;
        // const c = curTheme();   (before H132a)
        // theme.repaint(c); autoBox.hidden = c !== 'auto'; solid.style.display = c === 'glass' ? '' : 'none';   (before H132a)
        // autoStatus();   (before H132a)
        paintLook();   // H132a: Mode + Theme
      });
      const aTimer = setInterval(() => { if (!aSt.isConnected) clearInterval(aTimer); else autoStatus(); }, 30000);
      const solid = ui.switch('Reduce transparency', 'Glass with solid colours and no blur: easier to read, faster on older devices',
        S.get('glassSolid') === '1', (on) => S.set('glassSolid', on ? '1' : ''));
      solid.id = 'look-glass-solid';
      // solid.style.display = curTheme() === 'glass' ? '' : 'none';   // .switch is display:flex, so not [hidden]   (before H132c)
      solid.style.display = curLook() === 'glass' ? '' : 'none';   // H132c: Glass in any Mode (.switch is display:flex, so not [hidden])
      const motion = ui.choice([
        { value: 'on', label: 'On', hint: 'Jelly + bouncy' },
        { value: 'reduced', label: 'Reduced', hint: 'No jelly' },
        { value: 'off', label: 'Off', hint: 'No animation' }
      ], S.get('motion', 'on'), (v) => S.set('motion', v === 'on' ? '' : v));
      /* H63: Eye comfort */
      const DN = window.HubDayNight, DEF = DN ? DN.DEF : { from: '19:00', to: '06:00' };
      const warmV = () => { const v = S.get('eyeWarm'); if (v === '') return 50; const n = Math.round(+v); return isFinite(n) ? Math.max(0, Math.min(100, n)) : 50; };
      const warmName = (v) => (v <= 0 ? 'Off' : v < 34 ? 'Low' : v < 67 ? 'Warm' : v < 90 ? 'Warmer' : 'Very warm');
      const wRow = ui.el('label', 'slider-row');
      wRow.id = 'eye-warm-row';
      const wTxt = ui.el('span', 'switch-text');
      wTxt.append(ui.el('b', '', 'Warmth'), ui.el('small', '', 'Off \u2026 Very warm: how orange the screen gets'));
      const wRange = ui.el('input', 'slider');
      Object.assign(wRange, { type: 'range', min: 0, max: 100, step: 5, value: warmV() });
      wRange.id = 'eye-warm';
      wRange.setAttribute('aria-label', 'Eye comfort warmth');
      const wVal = ui.el('output', 'slider-val', warmName(warmV()));
      wVal.id = 'eye-warm-val';
      wRange.addEventListener('input', () => {
        wVal.textContent = warmName(+wRange.value);
        S.set('eyeWarm', +wRange.value === 50 ? '' : String(+wRange.value));
        status();
      });
      wRow.append(wTxt, wRange, wVal);
      const eyeMode = () => { const m = S.get('eyeMode'); return m === 'always' || m === 'sched' ? m : 'off'; };
      const times = ui.el('div', 'eye-times');
      times.id = 'eye-times';
      const when = ui.choice([
        { value: 'off', label: 'Off', hint: 'Normal colours' },
        { value: 'always', label: 'Always', hint: 'Warm all the time' },
        { value: 'sched', label: 'Scheduled', hint: 'Between two times' }
      ], eyeMode(), (v) => {
        S.set('eyeNow', '');   // a new choice replaces the 🌙 override
        S.set('eyeMode', v === 'off' ? '' : v);
        times.hidden = v !== 'sched';
        status();
      });
      when.id = 'eye-mode';
      const tIn = (key, label, def) => {
        const l = ui.el('label', 'eye-time');
        const i = document.createElement('input');
        i.type = 'time'; i.id = 'eye-' + key; i.value = S.get(key) || def; i.required = true;
        i.addEventListener('change', () => {
          if (!/^\d{2}:\d{2}/.test(i.value)) return;
          S.set('eyeNow', '');
          S.set(key, i.value.slice(0, 5) === def ? '' : i.value.slice(0, 5));
          status();
        });
        l.append(ui.el('span', '', label), i);
        return l;
      };
      times.append(tIn('eyeFrom', 'From', DEF.from), tIn('eyeTo', 'To', DEF.to));
      times.hidden = eyeMode() !== 'sched';
      const st = ui.note('');
      st.id = 'eye-status';
      function status() {
        const h = S.hub && S.hub();
        const E = h && h.HubEye;
        if (!E) { st.textContent = 'Eye comfort shows in the Hub.'; return; }
        const s = E.state();
        let t = s.on ? 'On now' : 'Off now';
        if (s.warm === 0) t = 'Off now (Warmth is Off)';
        if (s.override != null) t += ' (\uD83C\uDF19, until the next scheduled change)';
        if (s.mode === 'sched' && s.next) t += '. Next change at ' + String(s.next.getHours()).padStart(2, '0') + ':' + String(s.next.getMinutes()).padStart(2, '0');
        st.textContent = t + '.';
      }
      status();
      const stTimer = setInterval(() => { if (!st.isConnected) clearInterval(stTimer); else status(); }, 30000);
      const eyeTitle = ui.title('Eye comfort');
      eyeTitle.id = 'look-eye';
      /* H180: Mouse cursor — set picker with previews + size slider */
      const curApi = () => { try { const h = S.hub && S.hub(); return (h && h.HubCursor) || window.HubCursor || null; } catch (_) { return null; } };
      const CUR_SETS = ['hub', 'blackgreen', 'outline', 'classic', 'neon', 'system'];
      const CUR_NAMES = { hub: 'Hub', blackgreen: 'Black + Green', outline: 'Outline', classic: 'Classic', neon: 'Neon Glow', system: 'System' };
      const CUR_HINTS = { hub: 'Follows the accent', blackgreen: 'Black, green edge', outline: 'Accent line only', classic: 'High contrast', neon: 'Accent with glow', system: 'Browser default' };
      const curSet = () => { const v = S.get('cursor'); return CUR_SETS.indexOf(v) >= 0 ? v : 'hub'; };
      const curSize = () => { const C = curApi(); const v = S.get('cursorSize'); if (C) return C.clampSize(v); const n = Math.round(+v); return v === '' || !isFinite(n) ? 24 : Math.max(16, Math.min(64, n)); };
      const curAccent = () => { const C = curApi(); return C ? C.accentNow() : (S.get('accent') || '#6ea8fe'); };
      const curImg = (set, kind, px) => {
        const C = curApi(), im = document.createElement('img');
        im.alt = ''; im.width = px; im.height = px; im.draggable = false;
        if (C) im.src = 'data:image/svg+xml,' + encodeURIComponent(C.svg(set, kind, px, curAccent()));
        return im;
      };
      const cGrid = ui.el('div', 'cursor-sets');
      cGrid.id = 'look-cursor';
      cGrid.setAttribute('role', 'radiogroup');
      cGrid.setAttribute('aria-label', 'Mouse cursor');
      function cursorPaint() {
        cGrid.textContent = '';
        CUR_SETS.forEach((set) => {
          const b = ui.el('button', 'cursor-set');
          b.type = 'button';
          b.dataset.set = set;
          b.setAttribute('role', 'radio');
          b.setAttribute('aria-checked', String(curSet() === set));
          b.classList.toggle('on', curSet() === set);
          const pv = ui.el('span', 'cursor-pv');
          if (set === 'system' || !curApi()) pv.append(ui.el('span', 'cursor-pv-sys', '\u2196'));   // ↖ = browser default
          else ['default', 'pointer', 'text', 'wait'].forEach((k) => pv.appendChild(curImg(set, k, 24)));
          b.append(pv, ui.el('b', '', CUR_NAMES[set]), ui.el('small', '', CUR_HINTS[set]));
          b.addEventListener('click', () => { S.set('cursor', set === 'hub' ? '' : set); cursorPaint(); cSizeSync(); });
          cGrid.appendChild(b);
        });
      }
      const cRow = ui.el('label', 'slider-row');
      cRow.id = 'look-cursor-size-row';
      const cTxt = ui.el('span', 'switch-text');
      cTxt.append(ui.el('b', '', 'Size'), ui.el('small', '', '16 \u2026 64 px (default 24)'));
      const cRange = ui.el('input', 'slider');
      Object.assign(cRange, { type: 'range', min: 16, max: 64, step: 4, value: curSize() });
      cRange.id = 'look-cursor-size';
      cRange.setAttribute('aria-label', 'Mouse cursor size');
      const cVal = ui.el('output', 'slider-val', curSize() + ' px');
      cVal.id = 'look-cursor-size-val';
      const cSample = ui.el('span', 'cursor-sample');
      // H181: Use in apps (inside same-origin app windows too; default on)
      const cApps = ui.switch('Use in apps', 'Also show this cursor inside app windows. Apps that draw their own cursor (crosshair, pen, none) keep it.',
        S.get('cursorApps') !== '0', (on) => S.set('cursorApps', on ? '' : '0'));
      cApps.id = 'look-cursor-apps';
      function cSizeSync() {
        const sys = curSet() === 'system';
        cRange.disabled = sys;
        cRow.classList.toggle('off', sys);
        cApps.disabled = sys;   // H181: nothing to show in apps with the System cursor
        cSample.textContent = '';
        if (!sys && curApi()) cSample.appendChild(curImg(curSet(), 'default', curSize()));
      }
      cRange.addEventListener('input', () => {
        const v = +cRange.value;
        cVal.textContent = v + ' px';
        S.set('cursorSize', v === 24 ? '' : String(v));
        cSizeSync();
      });
      cRow.append(cTxt, cRange, cVal, cSample);
      cursorPaint();
      cSizeSync();
      // a new accent / theme recolours the previews (Hub, Outline and Neon follow the accent)
      S.onChange((k) => { if (cGrid.isConnected && (!k || k === 'accent' || k === 'theme' || k === 'xp' || k === 'glass')) { cursorPaint(); cSizeSync(); } });
      const curTitle = ui.title('Mouse cursor');
      curTitle.id = 'look-cursor-title';
      // pane.append(ui.title('Accent colour'), row, ui.title('Theme'), theme, solid, ui.title('Animations'), motion,
      //   ui.note('Theme and accent colour the Hub menu, taskbar and windows. Apps keep their own look (with Glass, apps that follow the Hub are Light).'));   (before H63)
      /* (before H64)
      pane.append(ui.title('Accent colour'), row, ui.title('Theme'), theme, solid, ui.title('Animations'), motion,
        ui.note('Theme and accent colour the Hub menu, taskbar and windows. Apps keep their own look (with Glass, apps that follow the Hub are Light).'),
        eyeTitle, ... */
      /* (before H132a)
      pane.append(ui.title('Accent colour'), row, ui.title('Theme'), theme, autoBox, solid, ui.title('Animations'), motion,
        // ui.note('Theme and accent colour the Hub menu, taskbar and windows. Apps keep their own look (with Glass, apps that follow the Hub are Light). Auto is Light by day and Dark by night, from the Sunrise and Sunset times above (no location used); apps that follow the Hub switch with it.'),   (before H104)
        ui.note('Theme and accent colour the Hub menu, taskbar and windows. Apps keep their own look (with Glass or XP, apps that follow the Hub are Light; System apps follow Glass and XP too). XP brings its own Green hills wallpaper until you pick another one. Auto is Light by day and Dark by night, from the Sunrise and Sunset times above (no location used); apps that follow the Hub switch with it.'),
        ... */
      // H132a: Mode (Light / Dark / Auto) and Theme (Hub / XP / Glass) as two settings
      pane.append(ui.title('Accent colour'), row, ui.title('Mode'), mode, autoBox, ui.title('Theme'), theme, solid,
        // ui.note('Mode makes the Hub Light or Dark. Auto is Light by day and Dark at night, from the Sunrise and Sunset times above (no location used). Theme sets the look of the Hub menu, taskbar and windows. Glass and XP are Light only for now, so picking Dark or Auto goes back to the Hub theme. Apps that follow the Hub switch with it (System apps follow Glass and XP too). XP brings its own Green hills wallpaper until you pick another one.'),   (before H132b)
        // ui.note('Mode makes the Hub Light or Dark. Auto is Light by day and Dark at night, from the Sunrise and Sunset times above (no location used). Theme sets the look of the Hub menu, taskbar and windows. Hub and XP work in Light and Dark. Glass is Light only for now, so picking Dark or Auto goes back to the Hub theme. Apps that follow the Hub switch with it (System apps follow Glass and XP too). XP brings its own Green hills wallpaper until you pick another one (dimmed in Dark).'),   (before H132c)
        ui.note('Mode makes the Hub Light or Dark. Auto is Light by day and Dark at night, from the Sunrise and Sunset times above (no location used). Theme sets the look of the Hub menu, taskbar and windows. Every theme (Hub, XP and Glass) works in Light and Dark. Apps that follow the Hub switch with it (System apps follow Glass and XP too). XP brings its own Green hills wallpaper until you pick another one (dimmed in Dark).'),
        // ui.title('Animations'), motion,   (before H180: Mouse cursor sits between Theme and Animations)
        // curTitle, cGrid, cRow,   (before H181)
        // ui.note('The cursor changes on the Hub desktop, taskbar, Start menu and window edges. Inside an app window the app shows its own cursor. Very large sizes may fall back to the normal cursor near the screen edges in some browsers.'),   (before H181)
        curTitle, cGrid, cRow, cApps,
        ui.note('The cursor changes on the Hub desktop, taskbar, Start menu, title bars and window edges, and inside app windows when Use in apps is on. Right at the screen edge the cursor is trimmed so it still fits; in the last few pixels the normal cursor shows.'),
        ui.title('Animations'), motion,
        ui.note('Live wallpapers still animate'),   // H158a: Hub Motion Off / Reduced does not freeze live wallpapers
        ui.title('Boot splash'),
        (function () {
          const sw = ui.switch('Show boot splash', 'Covers the desktop at start while it restores the windows left open last time. It does not load extra apps.',
            S.get('bootSplash') !== '0', (on) => S.set('bootSplash', on ? '' : '0'));
          sw.id = 'look-boot-splash';
          return sw;
        })(),
        eyeTitle, wRow, when, times, st,
        ui.note('A warm, orange tint over the whole Hub and its apps, easier on the eyes at night (like Night Light). It fades in and out over a few seconds. The \uD83C\uDF19 button (Settings \u203A Hub bar) turns it on or off until the next scheduled change. A web page cannot change the real screen colour, so the phone status bar and other apps stay as they are.'));
      if (sub === 'eye') setTimeout(() => eyeTitle.scrollIntoView({ block: 'start' }), 50);   // H63: #look/eye
      if (sub === 'cursor') setTimeout(() => curTitle.scrollIntoView({ block: 'start' }), 50);   // H180: #look/cursor
    }
  });
})();
