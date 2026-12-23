/*
 * TV: UI (tv/core/tv_ui.js)
 * Channel grid (built with textContent, never innerHTML for list data),
 * highlight, the big number display and grid show / auto-hide.
 * TV R2: no toasts (toast() commented out).
 * TV R3: markSkipped() dims a tile whose stream failed (no toast).
 * TV R6: logos are lazy (loading=lazy, decoding=async) and not fetched
 * while the channel list is hidden; they load when the list is shown.
 * TV R9: the "skipped" label is a centered red cross (tv.css ::after).
 * Channels saved as dead (TV.dead) are crossed as soon as the list is built.
 */
(function () {
  'use strict';
  var TV = window.TV;
  var config = TV.config;
  var state = TV.state;
  var channelList = document.getElementById('channel-list');
  var hideTimeout = null;
  // (before TV R2) var toastTimeout = null;

  function buildList() {
    if (logoObserver) logoObserver.disconnect(); // TV R6: old tiles go away
    channelList.innerHTML = '';

    state.items.forEach(function (item, idx) {
      var div = document.createElement('div');
      div.className = 'channel' +
        (item.type === 'category' || item.type === 'link' || item.type === 'action' ? ' category' : '') +
        (item.httpOnly ? ' http-only' : '');
      div.dataset.index = String(idx);

      var numberSpan = document.createElement('div');
      numberSpan.className = 'channel-number';
      numberSpan.textContent = idx + 1 + '.';

      var img = document.createElement('img');
      img.alt = '';
      // TV R6: lazy logos; while the list is hidden keep the URL in data-logo-src.
      img.loading = 'lazy';
      img.decoding = 'async';
      // (before R6) img.src = item.logo || config.PLACEHOLDER_LOGO;
      if (listIsHidden()) {
        img.dataset.logoSrc = item.logo || config.PLACEHOLDER_LOGO;
      } else {
        img.src = item.logo || config.PLACEHOLDER_LOGO;
      }
      img.onerror = function () {
        img.src = config.PLACEHOLDER_LOGO;
      };

      var info = document.createElement('div');
      info.className = 'channel-info';

      var nameEl = document.createElement('div');
      nameEl.className = 'channel-name';
      nameEl.textContent = item.name;

      var groupEl = document.createElement('div');
      groupEl.className = 'channel-group';
      groupEl.textContent =
        item.type === 'category' ? 'Category' :
        item.type === 'link' || item.type === 'action' ? (item.group || 'Link') :
        item.group || 'Live';

      info.appendChild(nameEl);
      info.appendChild(groupEl);

      div.appendChild(numberSpan);
      div.appendChild(img);
      div.appendChild(info);
      if (item.httpOnly) {
        var badge = document.createElement('span');
        badge.className = 'http-badge';
        badge.textContent = 'HTTP';
        badge.title = 'http:// stream: blocked on https pages';
        div.appendChild(badge);
      }
      // TV R9: a channel that failed within the last 7 days starts crossed.
      if (item.type === 'channel' && TV.dead && TV.dead.isDead(item.url)) {
        div.classList.add('tv-tile-skipped');
      }
      div.onclick = function () {
        TV.app.activate(idx);
      };
      channelList.appendChild(div);
    });
    loadDeferredLogos(); // TV R6: no-op while hidden
  }

  // TV R3: dim a failed channel tile (class .tv-tile-skipped + tiny label).
  // The list rebuild clears it when a new list loads.
  // TV R6: the list is hidden with opacity 0 (still laid out), so native
  // loading="lazy" would still fetch every logo. Hold the URLs back instead.
  var logoObserver = null;

  function listIsHidden() {
    return channelList.classList.contains('hidden');
  }

  function loadLogo(img) {
    var url = img.dataset.logoSrc;
    if (!url) return;
    delete img.dataset.logoSrc;
    img.src = url;
  }

  // Called when the list is shown (and after a rebuild while it is shown).
  function loadDeferredLogos() {
    if (listIsHidden()) return;
    var pending = Array.prototype.slice.call(channelList.querySelectorAll('img[data-logo-src]'));
    if (!pending.length) return;
    if (typeof IntersectionObserver !== 'function') {
      pending.forEach(loadLogo); // fallback: loading="lazy" still skips off-screen ones
      return;
    }
    if (!logoObserver) {
      logoObserver = new IntersectionObserver(function (entries) {
        entries.forEach(function (entry) {
          if (!entry.isIntersecting || listIsHidden()) return;
          loadLogo(entry.target);
          logoObserver.unobserve(entry.target);
        });
      }, { root: channelList, rootMargin: '200px' });
    }
    pending.forEach(function (img) {
      logoObserver.observe(img);
    });
  }

  // TV R9: mark / unmark every tile showing this stream URL (same channel
  // listed twice), plus the tile at fallbackIndex when the URL is unknown.
  function markSkippedUrl(url, fallbackIndex, on) {
    var found = false;
    if (url) {
      state.items.forEach(function (it, i) {
        if (it && it.type === 'channel' && it.url === url) {
          markSkipped(i, on);
          found = true;
        }
      });
    }
    if (!found && fallbackIndex >= 0) markSkipped(fallbackIndex, on);
  }

  function markSkipped(index, on) {
    var el = channelList.querySelector('.channel[data-index="' + index + '"]');
    if (!el) return;
    el.classList.toggle('tv-tile-skipped', !!on);
    // (before R9) the small "skipped" label; TV R9 draws a red cross with CSS instead.
    // var tag = el.querySelector('.skipped-badge');
    // if (on && !tag) {
    //   tag = document.createElement('span');
    //   tag.className = 'skipped-badge';
    //   tag.textContent = 'skipped';
    //   el.appendChild(tag);
    // } else if (!on && tag) {
    //   tag.remove();
    // }
    var old = el.querySelector('.skipped-badge'); // TV R9: drop a leftover label
    if (old) old.remove();
  }

  function highlight() {
    document.querySelectorAll('.channel').forEach(function (el) {
      el.classList.remove('active');
    });
    var active = document.querySelector('.channel[data-index="' + state.currentIndex + '"]');
    if (active) {
      active.classList.add('active');
      active.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    }
  }

  function showNumber(num) {
    var display = document.getElementById('number-display');
    if (!display) {
      display = document.createElement('div');
      display.id = 'number-display';
      document.body.appendChild(display);
    }
    display.textContent = num;
    display.style.display = 'block';
  }

  function hideNumber() {
    var display = document.getElementById('number-display');
    if (display) display.style.display = 'none';
  }

  // Columns actually rendered (TV5): tiles that share the first tile's row.
  function columns() {
    var tiles = channelList.children;
    if (!tiles.length) return 1;
    var top = tiles[0].offsetTop;
    var n = 0;
    while (n < tiles.length && Math.abs(tiles[n].offsetTop - top) < 2) n++;
    if (n === tiles.length && tiles.length > 1 && !channelList.offsetHeight) {
      // not laid out (e.g. display:none): fall back to the CSS grid
      var cols = getComputedStyle(channelList).gridTemplateColumns.split(' ').filter(Boolean).length;
      return Math.max(1, Math.min(cols || 1, tiles.length));
    }
    return Math.max(1, n);
  }

  // (before TV R2) Short, non-blocking error message (TV5). Text only, auto-hides.
  // function toast(msg) {
  //   var el = document.getElementById('toast');
  //   if (!el) {
  //     el = document.createElement('div');
  //     el.id = 'toast';
  //     el.setAttribute('role', 'status');
  //     el.setAttribute('aria-live', 'polite');
  //     document.body.appendChild(el);
  //   }
  //   el.textContent = String(msg);
  //   el.classList.add('show');
  //   clearTimeout(toastTimeout);
  //   toastTimeout = setTimeout(function () {
  //     el.classList.remove('show');
  //   }, config.TOAST_DELAY);
  // }

  function startHideTimer() {
    clearTimeout(hideTimeout);
    hideTimeout = setTimeout(function () {
      channelList.classList.add('hidden');
    }, config.HIDE_DELAY);
  }

  function showList() {
    channelList.classList.remove('hidden');
    loadDeferredLogos(); // TV R6
    startHideTimer();
  }

  TV.ui = {
    buildList: buildList,
    highlight: highlight,
    markSkipped: markSkipped,
    markSkippedUrl: markSkippedUrl, // TV R9
    showNumber: showNumber,
    hideNumber: hideNumber,
    startHideTimer: startHideTimer,
    showList: showList,
    columns: columns
    // (before TV R2) , toast: toast
  };
})();
