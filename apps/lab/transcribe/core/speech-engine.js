/*
 * Web Speech API engine with auto-start mic, 5-second segmenting, and event-driven activity meter.
 * Avoids opening a parallel getUserMedia stream so SpeechRecognition never loses mic hardware access.
 */
(function (root) {
  'use strict';

  const SEGMENT_MS = 5000;
  const TICK_MS = 100;

  function formatTimestamp(date) {
    const d = date instanceof Date ? date : new Date();
    const hh = String(d.getHours()).padStart(2, '0');
    const mm = String(d.getMinutes()).padStart(2, '0');
    const ss = String(d.getSeconds()).padStart(2, '0');
    return `${hh}:${mm}:${ss}`;
  }

  class SpeechEngine {
    constructor(options) {
      const opts = options || {};
      this.lang = opts.lang || 'en-IN';
      this.onSegment = opts.onSegment || function () {};
      this.onInterim = opts.onInterim || function () {};
      this.onProgress = opts.onProgress || function () {};
      this.onLevel = opts.onLevel || function () {};
      this.onStatus = opts.onStatus || function () {};

      this.active = false;
      this.recognition = null;
      this.segmentTimer = null;
      this.tickTimer = null;
      this.segmentStart = Date.now();
      this.windowFinalBuffer = '';
      this.latestInterim = '';
    }

    static isSupported() {
      return !!(
        typeof window !== 'undefined' &&
        (window.SpeechRecognition || window.webkitSpeechRecognition)
      );
    }

    setLanguage(lang) {
      this.lang = lang || 'en-IN';
      if (this.active) {
        this.restartRecognition();
      }
    }

    start() {
      if (this.active) return;
      if (typeof window !== 'undefined' && window.isSecureContext === false) {
        this.onStatus('blocked', 'Microphone requires HTTPS or localhost.');
        return;
      }
      if (!SpeechEngine.isSupported()) {
        this.onStatus('unsupported', 'Web Speech API not supported in this browser (use Chrome/Edge).');
        return;
      }

      this.active = true;
      this.windowFinalBuffer = '';
      this.latestInterim = '';
      this.segmentStart = Date.now();
      this.onStatus('starting', 'Starting microphone...');
      this.onLevel(0.15);

      this.startRecognition();
      this.startSegmentTimers();
    }

    stop() {
      if (!this.active) return;
      this.active = false;

      this.flushSegment();
      this.stopSegmentTimers();
      this.stopRecognition();
      this.onInterim('');
      this.onProgress(0, SEGMENT_MS / 1000);
      this.onLevel(0);
      this.onStatus('paused', 'Microphone paused');
    }

    startRecognition() {
      const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
      if (!SpeechRec) return;

      const rec = new SpeechRec();
      rec.continuous = true;
      rec.interimResults = true;
      rec.lang = this.lang;

      rec.onstart = () => {
        if (this.active) {
          this.onStatus('listening', 'Listening (5s segments)');
          this.onLevel(0.25);
        }
      };

      rec.onaudiostart = () => {
        if (this.active) this.onLevel(0.35);
      };

      rec.onsoundstart = () => {
        if (this.active) this.onLevel(0.65);
      };

      rec.onspeechstart = () => {
        if (this.active) {
          this.onLevel(0.95);
          this.onStatus('listening', 'Speech detected...');
        }
      };

      rec.onspeechend = () => {
        if (this.active) {
          this.onLevel(0.35);
          this.onStatus('listening', 'Listening (5s segments)');
        }
      };

      rec.onsoundend = () => {
        if (this.active) this.onLevel(0.2);
      };

      rec.onresult = (event) => {
        if (!this.active) return;
        this.onLevel(0.85);
        let interim = '';
        for (let i = event.resultIndex; i < event.results.length; i++) {
          const result = event.results[i];
          const transcript = result[0] ? result[0].transcript : '';
          if (result.isFinal) {
            this.windowFinalBuffer = (this.windowFinalBuffer + ' ' + transcript).trim();
          } else {
            interim += transcript;
          }
        }
        this.latestInterim = interim.trim();
        const combined = (this.windowFinalBuffer + ' ' + this.latestInterim).trim();
        this.onInterim(combined);
      };

      rec.onerror = (event) => {
        const err = event && event.error ? event.error : 'unknown';
        if (err === 'not-allowed' || err === 'service-not-allowed') {
          this.active = false;
          this.stopSegmentTimers();
          this.onLevel(0);
          this.onStatus('blocked', 'Microphone permission denied — allow mic access and click Mic ON.');
          return;
        }
        if (err === 'audio-capture') {
          this.active = false;
          this.stopSegmentTimers();
          this.onLevel(0);
          this.onStatus('error', 'No microphone found or mic is busy in another app.');
          return;
        }
        if (err === 'network') {
          this.onStatus('error', 'Speech service network error — check internet connection.');
          return;
        }
        if (err === 'no-speech' || err === 'aborted') {
          return;
        }
        this.onStatus('error', 'Speech error: ' + err);
      };

      rec.onend = () => {
        if (this.latestInterim) {
          this.windowFinalBuffer = (this.windowFinalBuffer + ' ' + this.latestInterim).trim();
          this.latestInterim = '';
        }
        if (this.active) {
          setTimeout(() => {
            if (this.active) {
              this.startRecognition();
            }
          }, 150);
        }
      };

      this.recognition = rec;
      try {
        rec.start();
      } catch (e) {
        this.onStatus('error', 'Click Mic ON to start microphone.');
      }
    }

    stopRecognition() {
      if (this.recognition) {
        try {
          this.recognition.onend = null;
          this.recognition.stop();
        } catch (e) {
          // Ignore stop errors
        }
        this.recognition = null;
      }
    }

    restartRecognition() {
      this.stopRecognition();
      if (this.active) {
        this.startRecognition();
      }
    }

    startSegmentTimers() {
      this.stopSegmentTimers();
      this.segmentStart = Date.now();

      this.segmentTimer = setInterval(() => {
        this.flushSegment();
        this.segmentStart = Date.now();
      }, SEGMENT_MS);

      this.tickTimer = setInterval(() => {
        const elapsed = Date.now() - this.segmentStart;
        const ratio = Math.min(1, elapsed / SEGMENT_MS);
        const remainingSec = Math.max(0, Math.ceil((SEGMENT_MS - elapsed) / 1000));
        this.onProgress(ratio, remainingSec);
      }, TICK_MS);
    }

    stopSegmentTimers() {
      if (this.segmentTimer) {
        clearInterval(this.segmentTimer);
        this.segmentTimer = null;
      }
      if (this.tickTimer) {
        clearInterval(this.tickTimer);
        this.tickTimer = null;
      }
    }

    flushSegment() {
      const text = (this.windowFinalBuffer + ' ' + this.latestInterim).trim();
      const stamp = formatTimestamp(new Date(this.segmentStart));
      this.windowFinalBuffer = '';
      this.latestInterim = '';
      this.onInterim('');

      if (text) {
        this.onSegment({
          id: Date.now() + '-' + Math.random().toString(36).slice(2, 7),
          timestamp: stamp,
          rawText: text
        });
      }
    }
  }

  root.SpeechEngine = SpeechEngine;
})(typeof window !== 'undefined' ? window : globalThis);
