/*
 * TV: player (tv/core/tv_player.js)
 * Plays one stream: hls.js (vendor/hls) when supported, else native HLS
 * (Safari / iOS). A failed stream leaves the "no signal" poster
 * (image/no_signal.png, set on the <video> in tv.html); errors go to the console.
 * TV R2: weaker HLS buffers, one fatal recover, then silent auto-skip
 * (no toasts).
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

  // Clear the stream so the no-signal poster shows.
  function showPoster() {
    if (hls) {
      hls.destroy();
      hls = null;
    }
    nativeMode = false;
    video.removeAttribute('src');
    video.load();
  }

  // Unrecoverable stream failure: poster, then silent skip (TV R2).
  function streamFailed() {
    var ch = currentCh;
    console.error('Stream failed', ch && ch.name, ch && ch.url);
    showPoster();
    if (TV.app && typeof TV.app.skipFailed === 'function') TV.app.skipFailed(ch);
  }

  // Native HLS (Safari / iOS): a failed stream fires 'error' on the <video>.
  video.addEventListener('error', function () {
    if (!nativeMode || !video.getAttribute('src')) return;
    console.error('Stream error', video.error);
    // (before TV R2) TV.ui.toast('Channel unavailable');
    streamFailed();
  });

  function play(ch) {
    playToken++;
    recovered = false;
    currentCh = ch;
    var token = playToken;

    if (hls) {
      hls.destroy();
      hls = null;
    }
    nativeMode = false;
    video.removeAttribute('src');
    video.load();

    if (!ch || !ch.url) return;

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
