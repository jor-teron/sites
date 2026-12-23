/*
 * TV: config (tv/core/tv_config.js)
 * Edit playlists, tiles and timings here. Loaded first; creates the one
 * global namespace window.TV that every other tv/core module hangs off.
 * TV R2: no toasts (TOAST_DELAY retired).
 * TV R9: TV.dead remembers channels whose stream failed for 7 days
 * (localStorage 'tv_dead_channels_v1': {streamUrl: failedAtMs}).
 */
(function () {
  'use strict';
  var TV = (window.TV = window.TV || {});

  TV.config = {
    // Category -> M3U path / URL.
    PLAYLISTS: {
      home: 'channels/home.m3u',
      kids: 'channels/kids.m3u',
      more: 'channels/home-more.m3u',
      india: 'https://iptv-org.github.io/iptv/countries/in.m3u'
    },
    DEFAULT_CATEGORY: 'home',

    // Saved last channel {category, index, name, url}. TV3: renamed from
    // 'tv-v1-last' (migrated once on start, then removed).
    STORAGE_KEY: 'tv-last-v1',
    OLD_STORAGE_KEY: 'tv-v1-last',

    NUMBER_DELAY: 1500, // ms after the last digit before a number zap
    HIDE_DELAY: 5000, // ms of no input before the grid hides
    AUTOPLAY_DELAY: 200, // ms after a playlist loads before its first channel plays
    PLAYING_TIMEOUT: 15000, // TV R2: ms with no 'playing' event on startup/auto-resume only; then silent skip

    // TV10: no-signal backdrop while no channel is playing: 'css' | 'svg' | 'png'.
    NO_SIGNAL_MODE: 'css',
    NO_SIGNAL_SVG: 'image/no_signal.svg',
    NO_SIGNAL_PNG: 'image/no_signal.png',
    // (before TV R2) TOAST_DELAY: 3000, // ms an error toast stays on screen (TV5)

    // Import (TV7, tv_import.js): IndexedDB database for the imported list
    // and the largest file accepted.
    IMPORT_DB: 'tv-import-v1',
    // (before R6) IMPORT_MAX_BYTES: 20 * 1024 * 1024,
    IMPORT_MAX_BYTES: 5 * 1024 * 1024, // TV R6: URL and file imports
    IMPORT_TIMEOUT_MS: 15000, // TV R6: URL import fetch timeout
    IMPORT_MAX_CHANNELS: 2000, // TV R6: imported channel-count cap

    // Tiles shown before a list's channels. type 'link' opens href (same tab).
    // screen: which list shows the tile ('home' if missing). TV6: India
    // moved from Home into More (TV-F1: after the Home tile, which is first there).
    // type 'action' runs TV.actions[action] (TV7: the Import panel). A list
    // without its own 'home' tile gets one after its tiles.
    CATEGORY_TILES: [
      { type: 'link', name: 'Hub', href: '../', group: 'Link', logo: '../shared/image/placeholder.png' },
      { type: 'category', key: 'kids', name: 'Kids', group: 'Category', logo: '../shared/image/placeholder.png' },
      { type: 'category', key: 'more', name: 'More', group: 'Category', logo: '../shared/image/placeholder.png' },
      // TV-F1: More order is Home, India, Import, then channels (Home was auto-added last).
      { type: 'category', key: 'home', name: 'Home', group: 'Category', logo: '../shared/image/placeholder.png', screen: 'more' },
      { type: 'category', key: 'india', name: 'India', group: 'Category', logo: '../shared/image/placeholder.png', screen: 'more' },
      { type: 'action', key: 'import', action: 'import', name: 'Import', group: 'Playlist', logo: '../shared/image/placeholder.png', screen: 'more' },
      // the Import list (TV7): Home, More, and the panel again (replace / clear)
      { type: 'category', key: 'home', name: 'Home', group: 'Category', logo: '../shared/image/placeholder.png', screen: 'import' },
      { type: 'category', key: 'more', name: 'More', group: 'Category', logo: '../shared/image/placeholder.png', screen: 'import' },
      { type: 'action', action: 'import', name: 'Import…', group: 'Replace / Clear', logo: '../shared/image/placeholder.png', screen: 'import' }
    ],
    // The "Home" tile shown in every other category (after its own tiles).
    HOME_CATEGORY_LOGO: '../shared/image/placeholder.png',

    PLACEHOLDER_LOGO:
      'data:image/svg+xml,<svg xmlns="http://www.w3.org/2000/svg" width="70" height="70"><rect fill="%23333" width="70" height="70"/><text x="35" y="40" fill="%23999" text-anchor="middle" font-size="18">TV</text></svg>'
  };

  // Where the page runs (TV5). framed: inside an iframe (e.g. the Hub), so
  // the Hub tile is hidden. secure: https page, so http:// streams are
  // blocked by the browser (mixed content) and marked "HTTP".
  TV.env = {
    framed: (function () {
      try { return window.top !== window; } catch (e) { return true; }
    })(),
    secure: location.protocol === 'https:'
  };

  // ---------- dead channels (TV R9) ----------
  // A channel whose stream failed is remembered by its stream URL, so a
  // refreshed M3U with a new URL is checked again. After 7 days the entry
  // expires and TV tries the channel again. All storage access is in
  // try/catch (private mode / quota): then the memory lasts for this visit.
  var DEAD_KEY = 'tv_dead_channels_v1';
  var DEAD_TTL_MS = 7 * 24 * 60 * 60 * 1000;
  var deadMemory = null; // used when localStorage is blocked

  // Reads the map and drops entries 7 days old or older (saved back if any).
  function readDead() {
    var map = deadMemory || {};
    if (!deadMemory) {
      try {
        var data = JSON.parse(localStorage.getItem(DEAD_KEY) || '{}');
        if (data && typeof data === 'object' && !Array.isArray(data)) map = data;
      } catch (e) {
        deadMemory = map;
      }
    }
    var now = Date.now();
    var pruned = false;
    Object.keys(map).forEach(function (url) {
      var t = map[url];
      if (typeof t !== 'number' || now - t >= DEAD_TTL_MS) {
        delete map[url];
        pruned = true;
      }
    });
    if (pruned) writeDead(map);
    return map;
  }

  function writeDead(map) {
    if (deadMemory) {
      deadMemory = map;
      return;
    }
    try {
      localStorage.setItem(DEAD_KEY, JSON.stringify(map));
    } catch (e) {
      deadMemory = map; // keep it for this visit
    }
  }

  function isDead(url) {
    return !!url && Object.prototype.hasOwnProperty.call(readDead(), url);
  }

  // Also refreshes the 7-day timer when a dead channel fails again.
  function markDead(url) {
    if (!url) return;
    var map = readDead();
    map[url] = Date.now();
    writeDead(map);
  }

  function clearDead(url) {
    if (!url) return;
    var map = readDead();
    if (!Object.prototype.hasOwnProperty.call(map, url)) return;
    delete map[url];
    writeDead(map);
  }

  TV.dead = {
    KEY: DEAD_KEY,
    TTL_MS: DEAD_TTL_MS,
    isDead: isDead,
    markDead: markDead,
    clearDead: clearDead
  };

  // Shared runtime state (read / written by the other modules).
  TV.state = {
    items: [], // tiles + channels of the current list: {name, logo, group, type, url | href | categoryKey}
    currentIndex: -1, // highlighted / playing tile
    playingIndex: -1, // TV R3: channel last started (play/activate), not the arrow highlight
    currentCategory: TV.config.DEFAULT_CATEGORY
  };
})();
