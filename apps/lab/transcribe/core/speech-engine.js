/*
 * Web Speech API engine with auto-start mic, 5-second segmenting, and audio meter.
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

      this.audioCtx = null;
      this.analyser = null;
      this.micStream = null;
      this.levelRaf = null;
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

    async start() {
      if (this.active) return;
      if (!SpeechEngine.isSupported()) {
        this.onStatus('unsupported', 'Web Speech API not supported in this browser (use Chrome/Edge).');
        return;
      }

      this.active = true;
      this.windowFinalBuffer = '';
      this.latestInterim = '';
      this.segmentStart = Date.now();
      this.onStatus('starting', 'Starting microphone...');

      await this.startAudioMeter();
      this.startRecognition();
      this.startSegmentTimers();
    }

    stop() {
      if (!this.active) return;
      this.active = false;

      this.flushSegment();
      this.stopSegmentTimers();
      this.stopRecognition();
      this.stopAudioMeter();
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
        }
      };

      rec.onresult = (event) => {
        if (!this.active) return;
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
          this.stopAudioMeter();
          this.onStatus('blocked', 'Microphone permission denied — allow mic access and click Mic ON.');
          return;
        }
        if (err === 'no-speech' || err === 'aborted') {
          return;
        }
        this.onStatus('error', 'Speech error: ' + err);
      };

      rec.onend = () => {
        if (this.active) {
          // Keep recognition alive across natural pauses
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
        // Ignore duplicate start errors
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

    async startAudioMeter() {
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) return;
      try {
        this.micStream = await navigator.mediaDevices.getUserMedia({ audio: true });
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (!AudioCtx) return;
        this.audioCtx = new AudioCtx();
        const source = this.audioCtx.createMediaStreamSource(this.micStream);
        this.analyser = this.audioCtx.createAnalyser();
        this.analyser.fftSize = 256;
        source.connect(this.analyser);

        const data = new Uint8Array(this.analyser.frequencyBinCount);
        const update = () => {
          if (!this.active || !this.analyser) return;
          this.analyser.getByteFrequencyData(data);
          let sum = 0;
          for (let i = 0; i < data.length; i++) sum += data[i];
          const avg = sum / data.length / 255;
          this.onLevel(Math.min(1, avg * 2.5));
          this.levelRaf = requestAnimationFrame(update);
        };
        this.levelRaf = requestAnimationFrame(update);
      } catch (e) {
        // Meter is optional; SpeechRecognition handles permission errors
      }
    }

    stopAudioMeter() {
      if (this.levelRaf) {
        cancelAnimationFrame(this.levelRaf);
        this.levelRaf = null;
      }
      if (this.micStream) {
        this.micStream.getTracks().forEach((t) => t.stop());
        this.micStream = null;
      }
      if (this.audioCtx) {
        try {
          this.audioCtx.close();
        } catch (e) {}
        this.audioCtx = null;
      }
      this.analyser = null;
    }
  }

  root.SpeechEngine = SpeechEngine;
})(typeof window !== 'undefined' ? window : globalThis);
