/*
 * TV: app (tv/core/tv_app.js)
 * Activating a tile (play / open category / follow link), the saved last
 * channel (localStorage) and start-up. Loaded last; starts the player.
 * TV R2: silent auto-skip after an unrecoverable stream failure; no toasts.
 * 15 s no-'playing' timeout applies on startup/auto-resume (and that skip
 * chain) only, not on a user-picked channel.
 * TV R3: the skip starts from the channel that failed / was started
 * (state.playingIndex), not the arrow-highlighted tile; a failed tile gets
 * a dim "skipped" mark (no toast).
 * TV R9: a failed channel is remembered for 7 days (TV.dead, localStorage)
 * and its tile shows a centered red cross. Auto-skip passes over saved
 * dead channels at once. A channel picked by hand is always tried; its
 * cross stays until it plays (cleared on 'playing' in tv_player.js).
 */
(function () {
  'use strict';
  var TV = window.TV;
  var config = TV.config;
  var state = TV.state;

  // ---------- saved channel ----------
  // TV3: move the old 'tv-v1-last' value to 'tv-last-v1' once, then drop it.
  function migrateStorage() {
    try {
      var old = localStorage.getItem(config.OLD_STORAGE_KEY);
      if (old === null) return;
      if (localStorage.getItem(config.STORAGE_KEY) === null) {
        localStorage.setItem(config.STORAGE_KEY, old);
      }
      localStorage.removeItem(config.OLD_STORAGE_KEY);
    } catch (e) {
      /* storage blocked */
    }
  }

  function readLast() {
    try {
      var raw = localStorage.getItem(config.STORAGE_KEY);
      if (!raw) return null;
      var data = JSON.parse(raw);
      if (!data || typeof data !== 'object') return null;
      if (!TV.playlist.hasCategory(data.category)) return null;
      return data;
    } catch (e) {
      return null;
    }
  }

  function saveLast(category, index, item) {
    try {
      localStorage.setItem(
        config.STORAGE_KEY,
        JSON.stringify({
          category: category,
          index: index,
          name: item && item.name ? item.name : '',
          url: item && item.url ? item.url : ''
        })
      );
    } catch (e) {
      /* ignore quota / private mode */
    }
  }

  // ---------- silent auto-skip (TV R2) ----------
  // After an unrecoverable stream error, try the next playable channel
  // in this list. Already-failed URLs in this pass are skipped so a
  // dead list cannot loop. If none work, stay on the no-signal poster.
  // No toasts (not "No signal, skipping" / "No working channels").
  var skipTried = {};
  var autoStartPass = false; // TV R2: 15 s timeout only in this pass

  function skipFailed(ch) {
    var items = state.items;
    // (before R3) var idx = state.currentIndex;
    // TV R3: start after the channel that was started / failed, even if the
    // user moved the highlight with the arrows meanwhile.
    var idx = items.indexOf(ch);
    if (idx < 0) idx = state.playingIndex >= 0 ? state.playingIndex : state.currentIndex;
    var key = (ch && ch.url) || (items[idx] && items[idx].url);
    // (before R9) if (idx >= 0) TV.ui.markSkipped(idx, true);
    if (idx >= 0) TV.ui.markSkippedUrl(key || (items[idx] && items[idx].url), idx, true); // TV R9: cross on every tile with this URL
    if (key) {
      skipTried[key] = true;
      if (TV.dead) TV.dead.markDead(key); // TV R9: remember for 7 days
    }
    var n = items.length;
    for (var i = 1; i <= n; i++) {
      var j = (idx + i) % n;
      var it = items[j];
      if (!TV.playlist.isPlayable(it)) continue;
      if (it.url && skipTried[it.url]) continue;
      if (TV.dead && TV.dead.isDead(it.url)) continue; // TV R9: saved dead, skip at once
      activate(j, { fromSkip: true, autoStart: autoStartPass });
      return;
    }
    skipTried = {};
    autoStartPass = false;
  }

  // ---------- activate a tile ----------
  // file:// shows a folder listing for "../", so open its index.html (TV5).
  function linkHref(href) {
    if (location.protocol === 'file:' && /\/$/.test(href)) return href + 'index.html';
    return href;
  }

  function activate(index, opts) {
    var items = state.items;
    if (index < 0 || index >= items.length) return;
    opts = opts || {};
    // TV R4: any pick / skip cancels the delayed autoplay of a freshly loaded list.
    // Only the delayed autoplay itself passes autoStart without fromSkip.
    if (!(opts.autoStart && !opts.fromSkip) && TV.playlist.cancelAutoplay) TV.playlist.cancelAutoplay();
    if (!opts.fromSkip) {
      skipTried = {};
      autoStartPass = !!opts.autoStart;
      // (before R9) TV.ui.markSkipped(index, false); // TV R3: picked by hand, drop its skipped mark
      // TV R9: a hand-picked dead channel is still tried; its cross stays
      // until it really plays (tv_player.js 'playing'), or is refreshed if it fails again.
    }

    state.currentIndex = index;
    TV.ui.highlight();
    TV.ui.hideNumber();

    var item = items[index];

    if (item.type === 'category') {
      TV.playlist.load(item.categoryKey);
      TV.ui.startHideTimer();
      return;
    }

    if (item.type === 'action') {
      // TV7: e.g. the Import panel (TV.actions from tv_import.js).
      var fn = TV.actions && TV.actions[item.action];
      if (fn) fn();
      return;
    }

    if (item.type === 'link') {
      // TV5: never navigate the frame (a hub inside the hub). The tile is
      // hidden when framed; this guards a stale list too.
      if (item.href && !TV.env.framed) {
        window.location.href = linkHref(item.href);
      }
      return;
    }

    if (item.httpOnly) {
      // TV5: https page, http:// stream: the browser would block it.
      // (before TV R2) TV.ui.toast(item.name + ': http:// stream, needs an http:// or file:// page');
      TV.ui.startHideTimer();
      return;
    }

    state.playingIndex = index; // TV R3
    TV.player.play(item, { autoStart: autoStartPass });
    saveLast(state.currentCategory, index, item);
    TV.ui.startHideTimer();
  }

  // ---------- start ----------
  function resume(last) {
    if (last) {
      TV.playlist.load(last.category, {
        startIndex: typeof last.index === 'number' ? last.index : undefined,
        preferName: last.name,
        preferUrl: last.url
      });
    } else {
      TV.playlist.load(config.DEFAULT_CATEGORY);
    }
  }

  function start() {
    migrateStorage();
    var last = readLast();
    // TV7: tv.html#import opens the Import panel over the saved import
    // (or the usual start list when nothing is imported yet).
    if (TV['import'] && TV['import'].isDeepLink()) {
      TV['import'].openPanel();
      if (!last || last.category !== 'import') {
        TV['import'].hasSaved().then(function (yes) {
          if (yes) TV.playlist.load('import');
          else resume(last);
        });
        return;
      }
    }
    resume(last);
  }

  TV.app = {
    activate: activate,
    linkHref: linkHref,
    readLast: readLast,
    saveLast: saveLast,
    migrateStorage: migrateStorage,
    skipFailed: skipFailed,
    start: start
  };

  start();
})();
