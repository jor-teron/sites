/*
 * TV: player (tv/core/tv_player.js)
 * Plays one stream: hls.js (vendor/hls) when supported, else native HLS
 * (Safari / iOS). A failed stream leaves the "no signal" poster
 * (image/no_signal.png, set on the <video> in tv.html); errors go to the console.
 * TV R2: weaker HLS buffers, one fatal recover, then silent auto-skip
 * (no toasts). On startup/auto-resume only, a 15 s wait with no 'playing'
 * event also triggers that silent skip.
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
    nativeMode = false;
    video.removeAttribute('src');
    video.load();
    clearPlayingTimer();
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

    if (hls) {
      hls.destroy();
      hls = null;
    }
    nativeMode = false;
    video.removeAttribute('src');
    video.load();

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
      hls = new Hls({
        enableWorker: true,
        lowLatencyMode: false,
        maxBufferLength: 15,
        maxMaxBufferLength: 30,
        maxBufferSize: 20 * 1024 * 1024,
        capLevelToPlayerSize: true
      });
      hls.loadSource(ch.url);
      hls.attachMedia(video);
      hls.on(Hls.Events.MANIFEST_PARSED, function () {
        if (token !== playToken) return;
        video.play().catch(function () {});
      });
      hls.on(Hls.Events.ERROR, function (_e, data) {
        if (token !== playToken) return;
        if (!data || !data.fatal) return;
        console.error('Stream error', data);
        // (before TV R2) TV.ui.toast('Channel unavailable');
        if (!recovered) {
          recovered = true;
          if (data.type === Hls.ErrorTypes.NETWORK_ERROR) {
            hls.startLoad();
          } else if (data.type === Hls.ErrorTypes.MEDIA_ERROR) {
            hls.recoverMediaError();
          } else {
            streamFailed();
          }
          return;
        }
        streamFailed();
      });
    } else if (video.canPlayType('application/vnd.apple.mpegurl')) {
      nativeMode = true;
      video.src = ch.url;
      video.play().catch(function () {});
    } else {
      console.error('HLS not supported');
      // (before TV R2) TV.ui.toast('This browser cannot play these streams');
      showPoster();
    }
  }

  TV.player = { video: video, play: play, showPoster: showPoster };
})();
