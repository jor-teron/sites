/*
 * TV: auto picture-in-picture (tv/core/tv_pip.js)
 * Android Chrome + desktop: the video goes PiP when the page is hidden
 * (Home / other app / tab switch) and comes back on return. Best-effort;
 * browsers may deny. The channel grid stays in the page.
 * TV R6: if PiP is not possible or is refused, playback is paused and HLS
 * stops buffering while the page is hidden (TV.player.pauseBackground),
 * and resumes when the page is visible again (resumeBackground).
 */
(function () {
  'use strict';
  var video = window.TV.player.video;
  var player = window.TV.player;
  var hideSeq = 0; // TV R6: ignore a late PiP result after the page is visible again

  function supported() {
    return !!(
      document.pictureInPictureEnabled &&
      video &&
      typeof video.requestPictureInPicture === 'function' &&
      !video.disablePictureInPicture
    );
  }

  // TV R6
  function pauseIfHidden(seq) {
    if (seq !== hideSeq || !document.hidden) return;
    if (document.pictureInPictureElement) return;
    if (typeof player.pauseBackground === 'function') player.pauseBackground();
  }

  function enter() {
    var seq = ++hideSeq;
    if (document.pictureInPictureElement) return;
    // (before R6) if (!supported()) return;
    if (!supported() || video.paused || video.ended || video.readyState < 2) {
      pauseIfHidden(seq);
      return;
    }
    // (before R6) video.requestPictureInPicture().catch(function () {});
    var p;
    try {
      p = video.requestPictureInPicture();
    } catch (e) {
      pauseIfHidden(seq);
      return;
    }
    if (p && typeof p.then === 'function') {
      p.then(function () {
        // Came back while the PiP request was pending: leave PiP.
        if (!document.hidden && document.pictureInPictureElement) exit();
      }, function () {
        pauseIfHidden(seq); // PiP refused
      });
    }
  }

  function exit() {
    if (!document.pictureInPictureElement) return;
    document.exitPictureInPicture().catch(function () {});
  }

  document.addEventListener('visibilitychange', function () {
    if (document.hidden) {
      enter();
    } else {
      hideSeq++; // TV R6
      exit();
      if (typeof player.resumeBackground === 'function') player.resumeBackground(); // TV R6
    }
  });
  window.addEventListener('pagehide', enter);

  window.TV.pip = { enter: enter, exit: exit };
})();
