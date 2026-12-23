/*
 * TV: player (tv/core/tv_player.js)
 * Plays one stream: hls.js (vendor/hls) when supported, else native HLS
 * (Safari / iOS). A failed stream leaves the "no signal" poster
 * (image/no_signal.png, set on the <video> in tv.html); errors go to the console.
 * (TV10: the backdrop is now image/no_signal.css / image/no_signal.svg / image/no_signal.png,
 * chosen by NO_SIGNAL_MODE; the PNG poster is no longer set in tv.html.)
 * TV R2: weaker HLS buffers, one fatal recover, then silent auto-skip
 * (no toasts). On startup/auto-resume only, a 15 s wait with no 'playing'
 * event also triggers that silent skip.
 * TV R6: one hls.js instance (and its worker) is reused across HLS channel
 * switches; pauseBackground() / resumeBackground() stop HLS buffering while
 * the page is hidden without PiP (called by tv_pip.js).
 * TV R9: when a channel really plays ('playing'), it is removed from the
 * 7-day dead memory (TV.dead) and its red cross is cleared.
 * TV10: the no-signal backdrop follows NO_SIGNAL_MODE ('css' default, 'svg',
 * 'png'). .tv-playing on the <video> is on from 'playing' until the stream
 * is cleared / switched / fails / ends, so the CSS bars give way to black
 * behind the picture only while it plays.
 */
(function () {
  'use strict';
  var TV = window.TV;
  var video = document.getElementById('video');
  var hls = null;
  var nativeMode = false; // TV5: video 'error' events only count for native HLS
  var recovered = false; // TV R2: at most one recover per play()
  var playToken = 0;
  var currentCh = null;
  var playingTimer = null; // TV R2: 15 s no-'playing' on auto-start only
  var recoverTimer = null; // TV R4: watchdog after the one allowed fatal-error recovery
  var blocked = false; // TV R4: autoplay refused by the browser (NotAllowedError)
  var bgPaused = false; // TV R6: paused because the page was hidden without PiP
  var bgStopped = false; // TV R6: HLS loading stopped while hidden (video was not playing)
  var hlsManifestHandler = null; // TV R6: current channel's handlers (removed on reuse)
  var hlsErrorHandler = null;

  // TV10: pick the no-signal backdrop (tv.html no longer hardcodes the PNG poster).
  (function applyNoSignalMode() {
    var cfg = TV.config || {};
    var mode = cfg.NO_SIGNAL_MODE || 'css';
    if (mode === 'svg') {
      video.classList.remove('tv-nosignal-css', 'tv-playing');
      video.classList.add('tv-nosignal-svg'); // TV10: keeps the 16:9 idle box (image/no_signal.css)
      video.poster = cfg.NO_SIGNAL_SVG || 'image/no_signal.svg';
    } else if (mode === 'png') {
      video.classList.remove('tv-nosignal-css', 'tv-playing');
      video.poster = cfg.NO_SIGNAL_PNG || 'image/no_signal.png';
    } else {
      video.removeAttribute('poster');
      video.classList.add('tv-nosignal-css');
    }
  })();

  function clearRecoverTimer() {
    if (recoverTimer) {
      clearTimeout(recoverTimer);
      recoverTimer = null;
    }
  }

  // TV R4: video.play() result. A browser-blocked autoplay is not a dead
  // stream: stop the 15 s skip timer and wait for the user (no skip, no toast).
  function onPlayResult(p, token) {
    if (!p || typeof p.catch !== 'function') return;
    p.catch(function (err) {
      if (token !== playToken) return;
      if (err && err.name === 'NotAllowedError') {
        blocked = true;
        clearPlayingTimer();
        clearRecoverTimer();
        console.warn('Autoplay blocked by the browser; tap or press a key to play');
      }
    });
  }

  // TV R4: after the one recovery, if 'playing' does not come back in time, fail cleanly.
  function armRecoverWatchdog(token) {
    clearRecoverTimer();
    var wait = (TV.config && TV.config.PLAYING_TIMEOUT) || 15000;
    var at = video.currentTime;
    recoverTimer = setTimeout(function () {
      recoverTimer = null;
      if (token !== playToken || blocked) return;
      // Still moving forward without a new 'playing' event: recovery worked.
      if (!video.paused && video.currentTime > at + 0.5) return;
      console.error('Recovery did not resume playing after ' + wait + ' ms');
      streamFailed();
    }, wait);
  }

  function clearPlayingTimer() {
    if (playingTimer) {
      clearTimeout(playingTimer);
      playingTimer = null;
    }
  }

  // Clear the stream so the no-signal poster shows.
  function showPoster() {
    if (hls) {
      hls.destroy();
      hls = null;
    }
    bgPaused = false; // TV R6
    bgStopped = false;
    nativeMode = false;
    video.removeAttribute('src');
    video.load();
    video.classList.remove('tv-playing'); // TV10: colour bars back
    clearPlayingTimer();
    clearRecoverTimer(); // TV R4
  }

  // Unrecoverable stream failure: poster, then silent skip (TV R2).
  function streamFailed() {
    var ch = currentCh;
    console.error('Stream failed', ch && ch.name, ch && ch.url);
    showPoster();
    if (TV.app && typeof TV.app.skipFailed === 'function') TV.app.skipFailed(ch);
  }

  // A real start of playback cancels the auto-start timeout (TV R2).
  video.addEventListener('playing', function () {
    clearPlayingTimer();
    clearRecoverTimer(); // TV R4
    blocked = false;
    video.classList.add('tv-playing'); // TV10
    // TV R9: playback succeeded: forget a saved failure and drop the cross.
    if (currentCh && currentCh.url && TV.dead && TV.dead.isDead(currentCh.url)) {
      TV.dead.clearDead(currentCh.url);
      if (TV.ui && TV.ui.markSkippedUrl) TV.ui.markSkippedUrl(currentCh.url, -1, false);
    }
  });

  // Native HLS (Safari / iOS): a failed stream fires 'error' on the <video>.
  video.addEventListener('error', function () {
    if (!nativeMode || !video.getAttribute('src')) return;
    console.error('Stream error', video.error);
    // (before TV R2) TV.ui.toast('Channel unavailable');
    streamFailed();
  });

  function play(ch, opts) {
    playToken++;
    recovered = false;
    currentCh = ch;
    var token = playToken;
    clearPlayingTimer();
    clearRecoverTimer(); // TV R4: channel switch
    blocked = false;
    video.classList.remove('tv-playing'); // TV10: colour bars while the next channel loads

    // TV R6: keep the hls.js instance for an HLS -> HLS switch (reused below).
    var nextIsHls = !!(ch && ch.url && window.Hls && window.Hls.isSupported());
    // (before R6) if (hls) { hls.destroy(); hls = null; }
    if (hls && !nextIsHls) {
      hls.destroy();
      hls = null;
    }
    nativeMode = false;
    // (before R6) video.removeAttribute('src'); video.load();
    if (hls && nextIsHls) {
      // TV R6: release the old stream but keep the instance and its worker.
      hls.stopLoad();
      hls.detachMedia();
    } else {
      video.removeAttribute('src');
      video.load();
    }

    if (!ch || !ch.url) return;

    // Startup / auto-resume only (TV R2): if 'playing' never fires, skip silently.
    // A user-picked channel is not timed out.
    if (opts && opts.autoStart) {
      var wait = (TV.config && TV.config.PLAYING_TIMEOUT) || 15000;
      playingTimer = setTimeout(function () {
        if (token !== playToken) return;
        playingTimer = null;
        console.error('No playing event after ' + wait + ' ms');
        streamFailed();
      }, wait);
    }

    var Hls = window.Hls;
    if (Hls && Hls.isSupported()) {
      // TV R2: ordinary IPTV, not low-latency; cap buffers for a weak device.
      // (before TV R2) new Hls({ enableWorker: true, lowLatencyMode: true })
      // TV R6: reuse the existing instance (and its worker) on HLS -> HLS switches.
      var fresh = !hls;
      if (fresh) {
        hls = new Hls({
          enableWorker: true,
          lowLatencyMode: false,
          maxBufferLength: 15,
          maxMaxBufferLength: 30,
          maxBufferSize: 20 * 1024 * 1024,
          capLevelToPlayerSize: true
        });
      } else if (typeof hls.off === 'function') {
        // TV R6: drop the previous channel's handlers so its late events
        // cannot act on the new channel.
        if (hlsManifestHandler) hls.off(Hls.Events.MANIFEST_PARSED, hlsManifestHandler);
        if (hlsErrorHandler) hls.off(Hls.Events.ERROR, hlsErrorHandler);
      }
      hls.loadSource(ch.url);
      hls.attachMedia(video);
      bgPaused = false; // TV R6: a new channel starts fresh
      bgStopped = false;
      // TV R6: handlers are keyed to this channel's token (rebound on reuse).
      var boundToken = token;
      hlsManifestHandler = function () {
        if (boundToken !== playToken) return;
        // (before R6) if (token !== playToken) return; // token captured per new instance
        // (before R4) video.play().catch(function () {});
        onPlayResult(video.play(), token);
      };
      hlsErrorHandler = function (_e, data) {
        var token = boundToken;
        if (boundToken !== playToken) return;
        if (!data || !data.fatal) return;
        console.error('Stream error', data);
        // (before TV R2) TV.ui.toast('Channel unavailable');
        if (!recovered) {
          recovered = true;
          if (data.type === Hls.ErrorTypes.NETWORK_ERROR) {
            hls.startLoad();
            armRecoverWatchdog(token); // TV R4
          } else if (data.type === Hls.ErrorTypes.MEDIA_ERROR) {
            hls.recoverMediaError();
            armRecoverWatchdog(token); // TV R4
          } else {
            streamFailed();
          }
          return;
        }
        streamFailed();
      };
      hls.on(Hls.Events.MANIFEST_PARSED, hlsManifestHandler);
      hls.on(Hls.Events.ERROR, hlsErrorHandler);
    } else if (video.canPlayType('application/vnd.apple.mpegurl')) {
      nativeMode = true;
      video.src = ch.url;
      // (before R4) video.play().catch(function () {});
      onPlayResult(video.play(), token);
    } else {
      console.error('HLS not supported');
      // (before TV R2) TV.ui.toast('This browser cannot play these streams');
      showPoster();
    }
  }

  // TV R6: page hidden without PiP. Pause playback and stop HLS buffering.
  function pauseBackground() {
    if (bgPaused || bgStopped || !currentCh) return;
    var wasPlaying = !video.paused && !video.ended;
    if (wasPlaying) {
      bgPaused = true;
      video.pause();
    } else {
      bgStopped = true; // already paused by the user: do not auto-play later
    }
    if (hls) hls.stopLoad();
    clearPlayingTimer();
    clearRecoverTimer();
  }

  // TV R6: page visible again. Resume only what the background pause stopped.
  function resumeBackground() {
    if (bgStopped) {
      bgStopped = false;
      if (hls) hls.startLoad();
      return;
    }
    if (!bgPaused) return;
    bgPaused = false;
    if (!currentCh) return;
    if (hls) hls.startLoad();
    onPlayResult(video.play(), playToken);
  }

  // TV10: a stream that ends shows the colour bars again.
  video.addEventListener('ended', function () {
    video.classList.remove('tv-playing');
  });

  // A manual play (tap / key) while background-paused counts as resumed.
  video.addEventListener('play', function () {
    bgPaused = false;
  });

  TV.player = { video: video, play: play, showPoster: showPoster, pauseBackground: pauseBackground, resumeBackground: resumeBackground };
})();
