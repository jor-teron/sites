/**
 * NEI Caption — nei-caption_logic.js
 * Version: 0.29
 * First release: 27 Sep 2026
 * Last edit: 8 Dec 2026
 * Credit: personal project (Karbi Anglong / Assam)
 *
 * Flow:
 *   nei-caption.html loads nei-caption_config.js, the romanizer
 *   (nei-caption_roman_deva.js, _roman_beng.js, _roman.js = CFN_ROMAN),
 *   then this file.
 *   migrateLegacyStorage() copies old cfn_* / lsa_* keys to nc_* once, then removes the old keys.
 *   fillLanguageSelects() builds Input / Output dropdowns from CONFIG.
 *   startSession() opens the mic + audio graph (resumeAudioContexts: tap hint
 *   when the browser keeps audio suspended), then openSocket(): audio is sent
 *   only after setupComplete (AUDIO.SETUP_TIMEOUT_MS, else reconnect).
 *   Unexpected close / error → scheduleReconnect() with backoff and Live session
 *   resumption; the mic, AudioContext and caption window survive. v0.28: GoAway
 *   opens a second socket, waits for its setupComplete, then swaps (gapless;
 *   falls back to the reconnect above if the second socket fails).
 *   handleServerMessage() turns speech into window text. The live row shows
 *   interimInputTranscription as it arrives. Card original text is that live
 *   interim, committed word for word (flushInterimToCard → applyHypothesis →
 *   appendToWindow). The server's final inputTranscription does not replace
 *   card text; it only ends the segment. If no interim arrived for a segment,
 *   the final is committed so no words are lost.
 *   renderBlockLines() shows one line per sentence (splitLines).
 *   windowTick() closes the window after CONFIG.WINDOW_SEC (5 s): the live
 *   row is moved onto the card first, then the window closes (at once on a
 *   sentence end, else after a pause or WINDOW_MAX_EXTRA_SEC, carrying an
 *   unfinished last sentence into the next window). closeWindow() skips empty
 *   windows and finishBlock() sends ONE chat request per window
 *   (translateWindow / Translation engine), unless Spoken language and Translation
 *   are the same language.
 *   renderAbc() fills each line's romanized sub-line (Off / Local / AI).
 *   v0.20: Settings button toggles #settingsPanel (starts closed).
 *   v0.21: About modal (#aboutBtn / #aboutModal); Settings button is a square.
 *   v0.22: Settings button fills 95% of the top bar; scrollbars hidden.
 *   v0.24: Settings is grouped. Transcribe via (My API key default, or MOAB relay)
 *   and Translation via (MOAB relay default, or My API key) are separate. A relay
 *   path falls back to a saved key for this session if the relay is down. Errors
 *   stay in Settings → Connection. The Key field is always visible there.
 *   v0.25: renamed to NEI Caption; localStorage keys use the nc_ prefix.
 *   v0.26: Model dropdown is in Settings → Translation (chat model for
 *   Translation and Romanization AI). Live captions still use TRANSCRIBE_MODEL.
 *   v0.27: Model dropdown and RPD note show only when the saved Translation via
 *   is My API key; hidden for the MOAB relay, keeping the saved nc_model_v1.
 *   v0.27: Translation via default is My API key (both via-settings default to key).
 *   Saved key with no key, or a failed key call, falls back to the MOAB relay for
 *   the session; saved relay still falls back to a saved key. One fallback per session.
 *   v0.28: Start opens the socket at once (no relay health check), in parallel with the mic prompt; translation streams (SSE); relay connect timeout 6 s; GoAway swaps to a pre-connected second socket (gapless). Audio is untouched.
 *   v0.29: the plain translation prompt names the spoken language ({src} = Spoken / Input language, the Auto hint when Auto).
 *
 * Does not name the cloud vendor in the UI.
 */

/* All tunables, endpoints, languages, storage keys and text: nei-caption_config.js */
const CONFIG = Object.assign({}, window.CFN_CONFIG || {});
if (!CONFIG.MODELS) CONFIG.MODELS = [];
const TEXT = CONFIG.TEXT || {};
const AUDIO = CONFIG.AUDIO || {};
const STORAGE = CONFIG.STORAGE || {};

/* localStorage key name for the API key */
const STORAGE_KEY_NAME = STORAGE.API_KEY;

/* Copy cfn_* / leftover lsa_* onto nc_* before any setting is read. */
migrateLegacyStorage();

/* Live WebSocket endpoint (transcribe + optional translate) */
const WS_BASE = CONFIG.WS_BASE;

/* Target sample rate required by live transcription */
const TARGET_SAMPLE_RATE = AUDIO.SAMPLE_RATE;

/* PCM chunk size in samples (~100 ms at 16 kHz) */
const PCM_CHUNK_SAMPLES = AUDIO.CHUNK_SAMPLES;

/**
 * Fill {name} placeholders in a CONFIG.TEXT template.
 */
function fmtText(template, values) {
  return String(template || "").replace(/\{(\w+)\}/g, function (m, k) {
    return values && values[k] !== undefined ? values[k] : m;
  });
}

/**
 * One-time copy of old localStorage keys onto the nc_ prefix (v0.25).
 * Map: CONFIG.LEGACY_STORAGE_KEYS (exact keys) and CONFIG.LEGACY_STORAGE_PREFIXES
 * (including the cfn_ → nc_ prefix, and leftover lsa_* keys). Copies only when
 * the new key is empty, then removes the old key. Runs as soon as STORAGE is
 * ready, before any setting is read, and again in the boot block (idempotent).
 */
function migrateLegacyStorage() {
  function take(oldKey, newKey) {
    if (!oldKey || !newKey || oldKey === newKey) return;
    const oldVal = localStorage.getItem(oldKey);
    if (oldVal === null) return;
    if (!localStorage.getItem(newKey)) localStorage.setItem(newKey, oldVal);
    if (localStorage.getItem(newKey) !== null) localStorage.removeItem(oldKey);
  }
  try {
    const exact = CONFIG.LEGACY_STORAGE_KEYS || {};
    Object.keys(exact).forEach(function (oldKey) {
      take(oldKey, exact[oldKey]);
    });
    const prefixes = CONFIG.LEGACY_STORAGE_PREFIXES || {};
    const allKeys = [];
    for (let i = 0; i < localStorage.length; i++) allKeys.push(localStorage.key(i));
    Object.keys(prefixes).forEach(function (oldPrefix) {
      const newPrefix = prefixes[oldPrefix];
      allKeys.forEach(function (k) {
        if (!k || k.indexOf(oldPrefix) !== 0) return;
        take(k, newPrefix + k.slice(oldPrefix.length));
      });
    });
  } catch (err) {
    /* storage blocked or full: keep going with whatever is there */
  }
}

/* Rolling timestamps of chat translate calls */
let modelHits = [];

/* Spoken text waiting for word or time split */
let pendingText = "";
let pendingSince = 0;

/* Bias phrases loaded from VOCAB_FILES */
let CUSTOM_VOCAB = [];

/* Pinned chat model id or "auto". Saved in STORAGE.MODEL (nc_model_v1). */
let pinnedModel = loadPinnedModel();

const RPD_STORE = STORAGE.RPD;
/* Hour logs: nc_hour_YYYY-MM-DD_HH (IST) */
const HOUR_PREFIX = STORAGE.HOUR_PREFIX;
let lastTeeSlot = "";

/* Input language: auto or BCP-47 (CONFIG.INPUT_LANGUAGES).
   Saved in STORAGE.INPUT (nc_input_v1); default is CONFIG.DEFAULT_INPUT. */
let selectedLang = loadInputLang();

/* Output target: off | en | hi | as | bn | ne (CONFIG.OUTPUT_LANGUAGES).
   Saved in STORAGE.OUTPUT (nc_output_v1); default is CONFIG.DEFAULT_OUTPUT. */
let translateTarget = loadOutputTarget();

/* ABC (romanized sub-line): off | local | ai. Saved in STORAGE.ABC_MODE */
const ABC_MODES = ["off", "local", "ai"];
let abcMode = loadAbcMode();

/* Time windows. windowSec = CONFIG.WINDOW_SEC (config only since v0.15) */
/* Optional clock for tests (CFN_TEST_API.setNow); 0 means Date.now(). */
let nowOverride = 0;
function nowMs() {
  return nowOverride || Date.now();
}
let windowSec = Number(CONFIG.WINDOW_SEC) > 0 ? Number(CONFIG.WINDOW_SEC) : 5;
/* When the open window started (ms) */
let winStart = nowMs();
/* Last time any transcript text (interim or final) arrived */
let lastTextAt = 0;
/* Block of the open window; null until its first line (empty windows draw nothing) */
let currentBlock = null;
/* Blocks made so far (drives the BLOCK_COLORS cycle) */
let blockSeq = 0;
/*
 * Stale partial committed before its final (duplicate fix, v0.15):
 *   full   = the whole hypothesis committed so far (this utterance)
 *   frozen = the part of it already in closed blocks (cannot change)
 *   block / start = block holding the rest, and its text length before it
 * null when nothing is waiting for a later interim of the same segment.
 */
let partialCommit = null;
/* Latest full interim for the current speech segment (cumulative). */
let lastInterimFull = "";
/* True once an interim has arrived for this segment (so a later final must
   not write the card; only flush the interim and end the segment). */
let segmentHadInterim = false;
/* Session flags */
let isRunning = false;
let socket = null;
let translateSocket = null;
let translateReady = false;
let mediaStream = null;
/* Always-on meter mic (not tied to Transcribe Start/Stop) */
let meterStream = null;
let meterCtx = null;
let meterAnalyser = null;
let meterRaf = 0;
let audioContext = null;
let processorNode = null;
let sourceNode = null;
let silentGain = null;
let pcmLeftover = new Int16Array(0);
/* true only after the server's setupComplete on the current socket (audio gate) */
let sessionReady = false;

/* Session keeper (v0.16) */
/* User wants captions on (Start / auto start); false after Stop */
let wantRunning = false;
/* Bumped for every new / dropped socket; events from old sockets are ignored */
let socketGen = 0;
/* v0.28: GoAway handover: the pre-connected second socket (null when none) */
let standby = null;
let connectTimer = 0;
let setupTimer = 0;
let reconnectTimer = 0;
/* Reconnect tries in a row (reset on setupComplete) */
let reconnectTries = 0;
/* Set while the socket was replaced after a drop (for the "Reconnected" log) */
let reconnecting = false;
/* Latest Live session resumption handle (sessionResumptionUpdate.newHandle) */
let resumeHandle = "";
let resumeEnabled = CONFIG.SESSION_RESUMPTION !== false;
/* What the last setup asked for (to fall back when it fails) */
let setupUsedHandle = false;
let setupUsedResumption = false;
let preSetupFailures = 0;
/* One-shot tap / key listener armed while audio is suspended */
let gestureArmed = false;
/* Shared getUserMedia promise (no double mic prompt) */
let meterPromise = null;
/* Top-bar session note parts: reconnect state and audio hint */
let noteReconnect = "";
let noteAudio = "";
/* Gemini source note (v0.23): relay fallback / relay error, shown in the top bar */
let noteSource = "";

/* DOM */
const apiKeyInput = document.getElementById("apiKey");
const saveKeyBtn = document.getElementById("saveKeyBtn");
const clearKeyBtn = document.getElementById("clearKeyBtn");
const keyToggleBtn = document.getElementById("keyToggleBtn");
const keyPanel = document.getElementById("keyPanel");
const deviceSelect = document.getElementById("deviceSelect");
const sourceSelect = document.getElementById("sourceSelect");
const transcribeSelect = document.getElementById("transcribeSelect");
const relayPanel = document.getElementById("relayPanel");
const relayUrlInput = document.getElementById("relayUrl");
const relaySaveBtn = document.getElementById("relaySaveBtn");
const relayResetBtn = document.getElementById("relayResetBtn");
const relayCheckBtn = document.getElementById("relayCheckBtn");
const relayNoteEl = document.getElementById("relayNote");
const settingsBtn = document.getElementById("settingsBtn");
const settingsPanel = document.getElementById("settingsPanel");
const settingsSlot = document.getElementById("settingsSlot");
const aboutBtn = document.getElementById("aboutBtn");
const aboutModal = document.getElementById("aboutModal");
const aboutCloseBtn = document.getElementById("aboutCloseBtn");
const listenSelect = document.getElementById("listenSelect");
const abcSelect = document.getElementById("abcSelect");
const translateSelect = document.getElementById("translateSelect");
const toggleBtn = document.getElementById("toggleBtn");
const interimTextEl = document.getElementById("interimText");
const lineList = document.getElementById("lineList");
const statusEl = document.getElementById("status");
const liveNoteEl = document.getElementById("liveNote");
const sessionNoteEl = document.getElementById("sessionNote");
const ledEl = document.getElementById("led");
const copyBtn = document.getElementById("copyBtn");
const clearTextBtn = document.getElementById("clearTextBtn");
const captionBox = document.getElementById("captionBox");
const micFill = document.getElementById("micFill");
const rpdNote = document.getElementById("rpdNote");
const modelSelect = document.getElementById("modelSelect");
const modelField = document.getElementById("modelField");
const logBtn = document.getElementById("logBtn");
const logPanel = document.getElementById("logPanel");
const logList = document.getElementById("logList");
const logView = document.getElementById("logView");
const logUsed = document.getElementById("logUsed");
const logDownloadAllBtn = document.getElementById("logDownloadAllBtn");
const gainSlider = document.getElementById("gainSlider");
const gainValueEl = document.getElementById("gainValue");
const settingsNoteEl = document.getElementById("settingsNote");

/* Mic gain (v0.17): GainNodes in the meter and session graphs (mic → gain → …) */
let micGain = loadMicGain();
let meterGainNode = null;
let sessionGainNode = null;

/**
 * Status + LED text.
 */
function setStatus(message, kind) {
  /* #status stays hidden (homepage). Errors go to Settings only (v0.24). */
  if (statusEl) {
    statusEl.textContent = message;
    statusEl.className = "status" + (kind ? " " + kind : "");
  }
  if (kind === "bad" || kind === "ok") setSettingsNote(message, kind);
}

/**
 * Error / status text inside the Settings panel only. Never shown on the
 * caption screen. kind "bad" is red; empty message hides the line.
 */
function setSettingsNote(message, kind) {
  if (!settingsNoteEl) return;
  const t = message || "";
  settingsNoteEl.textContent = t;
  settingsNoteEl.hidden = !t;
  settingsNoteEl.className = "settings-note" + (kind ? " " + kind : "");
}

/**
 * Start/Stop button and LED.
 */
function setToggleUi(running) {
  isRunning = running;
  if (toggleBtn) {
    toggleBtn.textContent = running ? TEXT.stop : TEXT.start;
    toggleBtn.className = running ? "danger" : "primary";
  }
  if (ledEl) ledEl.className = running ? "on" : "";
  /* Listening text removed — LED colour is the session flag */
}

/**
 * Newest lines stay at the top.
 */
function scrollCaptionsToTop() {
  if (captionBox) captionBox.scrollTop = 0;
}

/**
 * Grow a textarea to fit text.
 */
function fitTextarea(el) {
  el.style.height = "auto";
  el.style.height = el.scrollHeight + "px";
}

/**
 * Saved ABC mode, else CONFIG.ABC_MODE, else "local".
 */
function loadAbcMode() {
  let saved = null;
  try {
    saved = localStorage.getItem(STORAGE.ABC_MODE);
  } catch (err) {}
  if (ABC_MODES.indexOf(saved) !== -1) return saved;
  return ABC_MODES.indexOf(CONFIG.ABC_MODE) !== -1 ? CONFIG.ABC_MODE : "local";
}

/**
 * Saved Output target, else CONFIG.DEFAULT_OUTPUT, else "off".
 * New key nc_output_v1 (v0.18): no previous key, so no version bump.
 */
function loadOutputTarget() {
  let saved = null;
  try {
    if (STORAGE.OUTPUT) saved = localStorage.getItem(STORAGE.OUTPUT);
  } catch (err) {}
  const codes = (CONFIG.OUTPUT_LANGUAGES || []).map(function (l) {
    return l.code;
  });
  if (saved && codes.indexOf(saved) !== -1) return saved;
  return CONFIG.DEFAULT_OUTPUT || "off";
}

/**
 * Saved Input language, else CONFIG.DEFAULT_INPUT, else "auto".
 * Falls back if the saved code is no longer in INPUT_LANGUAGES.
 */
function loadInputLang() {
  let saved = null;
  try {
    if (STORAGE.INPUT) saved = localStorage.getItem(STORAGE.INPUT);
  } catch (err) {}
  const codes = (CONFIG.INPUT_LANGUAGES || []).map(function (l) {
    return l.code;
  });
  if (saved && codes.indexOf(saved) !== -1) return saved;
  const fallback = CONFIG.DEFAULT_INPUT || "auto";
  return codes.indexOf(fallback) !== -1 ? fallback : "auto";
}

/**
 * Model ids the dropdown may pin: "auto" plus every MODELS entry that is On.
 */
function allowedModelIds() {
  const ids = ["auto"];
  (CONFIG.MODELS || []).forEach(function (m) {
    if (m && m.on && m.id) ids.push(m.id);
  });
  return ids;
}

/**
 * Saved Model pin, else CONFIG.PINNED_MODEL, else "auto".
 * Falls back if the saved id is missing or that model is now Off.
 */
function loadPinnedModel() {
  let saved = null;
  try {
    if (STORAGE.MODEL) saved = localStorage.getItem(STORAGE.MODEL);
  } catch (err) {}
  const allowed = allowedModelIds();
  if (saved && allowed.indexOf(saved) !== -1) return saved;
  const fallback = CONFIG.PINNED_MODEL || "auto";
  return allowed.indexOf(fallback) !== -1 ? fallback : "auto";
}

/** Clamp a gain value to CONFIG.MIC_GAIN_MIN … MIC_GAIN_MAX. */
function clampGain(v) {
  const lo = Number(CONFIG.MIC_GAIN_MIN) || 0.5;
  const hi = Number(CONFIG.MIC_GAIN_MAX) || 4;
  const n = Number(v);
  return Math.min(hi, Math.max(lo, isFinite(n) && n > 0 ? n : 1));
}

/** Saved slider gain, else CONFIG.MIC_GAIN. */
function loadMicGain() {
  let saved = null;
  try {
    saved = STORAGE.MIC_GAIN ? localStorage.getItem(STORAGE.MIC_GAIN) : null;
  } catch (err) {}
  return clampGain(saved !== null && saved !== "" ? saved : (CONFIG.MIC_GAIN !== undefined ? CONFIG.MIC_GAIN : 2));
}

/** Set the mic gain live on both graphs (and optionally remember it). */
function setMicGain(v, save) {
  micGain = clampGain(v);
  [meterGainNode, sessionGainNode].forEach(function (g) {
    if (g) g.gain.value = micGain;
  });
  if (gainValueEl) gainValueEl.textContent = micGain.toFixed(1) + "\u00d7";
  if (save && STORAGE.MIC_GAIN) {
    try {
      localStorage.setItem(STORAGE.MIC_GAIN, String(micGain));
    } catch (err) {}
  }
}

/** getUserMedia audio constraints: AUDIO.MIC_CONSTRAINTS + the MIC_* switches. */
function micConstraints() {
  return Object.assign({}, AUDIO.MIC_CONSTRAINTS || {}, {
    echoCancellation: CONFIG.MIC_ECHO_CANCEL !== undefined ? !!CONFIG.MIC_ECHO_CANCEL : true,
    noiseSuppression: !!CONFIG.MIC_NOISE_SUPPRESSION,
    autoGainControl: CONFIG.MIC_AUTO_GAIN !== undefined ? !!CONFIG.MIC_AUTO_GAIN : true,
  });
}

/**
 * API key in use: the #apiKey field (key saved in this browser, or typed) →
 * window.SITES_KEYS.GEMINI from ../../../shared/script/api_keys.js (optional) → "".
 */
function sharedApiKey() {
  const k = window.SITES_KEYS && window.SITES_KEYS.GEMINI;
  if (typeof k !== "string") return "";
  const t = k.trim();
  return t && t !== (CONFIG.SHARED_KEY_PLACEHOLDER || "PASTE_YOUR_KEY_HERE") ? t : "";
}
function getApiKey() {
  return (apiKeyInput && apiKeyInput.value.trim()) || sharedApiKey();
}

/** #apiKey placeholder tells when the shared key is in use. */
function renderKeyPlaceholder() {
  if (!apiKeyInput) return;
  if (!apiKeyInput.dataset.placeholder) apiKeyInput.dataset.placeholder = apiKeyInput.placeholder || "";
  apiKeyInput.placeholder = sharedApiKey() && TEXT.sharedKeyPlaceholder
    ? TEXT.sharedKeyPlaceholder
    : apiKeyInput.dataset.placeholder;
}

/* ---------------------------------------------------------------------------
 * Transcribe via / Translation via (v0.24). Each is "key" or "relay".
 * transcribeSource / translateSource are the SAVED choices (a fallback never
 * writes them). sessionTranscribe / sessionSource are what this session uses.
 * No key is ever sent to, or logged by, the relay code.
 * ------------------------------------------------------------------------- */
const GEMINI_SOURCES = ["relay", "key"];

function readStoredSource(storageKey, fallback) {
  let v = "";
  try {
    v = (storageKey && localStorage.getItem(storageKey)) || "";
  } catch (err) {}
  if (GEMINI_SOURCES.indexOf(v) !== -1) return v;
  return GEMINI_SOURCES.indexOf(fallback) !== -1 ? fallback : "";
}

function writeStoredSource(storageKey, value) {
  try {
    if (storageKey) localStorage.setItem(storageKey, value);
  } catch (err) {}
}

/** Transcribe via: default "key". Not migrated from the old single source. */
function readSavedTranscribeSource() {
  const def = CONFIG.DEFAULT_TRANSCRIBE_SOURCE || "key";
  const v = readStoredSource(STORAGE.TRANSCRIBE_SOURCE, def);
  return v || "key";
}

/**
 * Translation via: default "key" (v0.27; was "relay"). If STORAGE.TRANSLATE_SOURCE is empty, a
 * leftover STORAGE.GEMINI_SOURCE value (v0.23) is copied here once and then left.
 */
function readSavedTranslateSource() {
  const def = CONFIG.DEFAULT_TRANSLATE_SOURCE || CONFIG.DEFAULT_GEMINI_SOURCE || "key";
  let v = readStoredSource(STORAGE.TRANSLATE_SOURCE, "");
  if (v) return v;
  const legacy = readStoredSource(STORAGE.GEMINI_SOURCE, "");
  if (legacy) {
    writeStoredSource(STORAGE.TRANSLATE_SOURCE, legacy);
    return legacy;
  }
  return GEMINI_SOURCES.indexOf(def) !== -1 ? def : "key";
}

/** "https://host/path/" → "https://host/path"; anything else (or a query / space) → "". */
function cleanRelayUrl(raw) {
  const t = String(raw || "").trim().replace(/\/+$/, "");
  return /^https?:\/\/[^\s?#]+$/i.test(t) ? t : "";
}

function readSavedRelayUrl() {
  try {
    return (STORAGE.RELAY_URL && cleanRelayUrl(localStorage.getItem(STORAGE.RELAY_URL))) || "";
  } catch (err) {
    return "";
  }
}

let transcribeSource = readSavedTranscribeSource();
let translateSource = readSavedTranslateSource();
let relayUrlSaved = readSavedRelayUrl();
let sessionTranscribe = transcribeSource;
let sessionSource = translateSource;
/* Relay socket bookkeeping for this session (reset on Start) */
let relayEverReady = false;
let relayFails = 0;
/* v0.27: one fallback per live session. Set when the session moved from the
   saved source to the other one (key → relay or relay → key); a later failure
   on the other source never bounces back (no ping-pong). Reset on Start. */
let transcribeFellBack = false;
/* v0.27: same for Translation / Romanization AI. Reset when Translation via changes. */
let translateFellBack = false;
/* Start came from the Start button (may open the Key panel), not from page load */
let startPrompted = false;
/* Bumped by Stop; a Start waiting for the health check gives up if it changed */
let startToken = 0;

function relayBase() {
  return relayUrlSaved || cleanRelayUrl(CONFIG.DEFAULT_RELAY_URL);
}

/** Live Transcribe socket: relay = <base>/ws (no key); key = Google with ?key=. */
function liveWsUrl(source, apiKey) {
  if (source === "relay") return relayBase().replace(/^http/i, "ws") + "/ws";
  return WS_BASE + "?key=" + encodeURIComponent(apiKey || "");
}

/**
 * Chat translate URL (v0.28: streaming, Server-Sent Events). Relay =
 * <base>/v1beta/models/<id>:streamGenerateContent?alt=sse (no key); key =
 * Google with &key=.
 */
function chatUrl(source, modelId, apiKey) {
  const tail = ":streamGenerateContent?alt=sse";
  if (source === "relay") return relayBase() + "/v1beta/models/" + modelId + tail;
  return CONFIG.CHAT_API_BASE + modelId + tail + "&key=" + encodeURIComponent(apiKey);
}

/** Text of one chat reply object (or an array of them): non-thought parts joined. */
function chatTextOf(data) {
  if (!data) return "";
  if (Array.isArray(data)) return data.map(chatTextOf).join("");
  const parts = data.candidates && data.candidates[0] && data.candidates[0].content && data.candidates[0].content.parts;
  if (!parts) return "";
  let out = "";
  for (let i = 0; i < parts.length; i++) {
    if (parts[i] && typeof parts[i].text === "string" && !parts[i].thought) out += parts[i].text;
  }
  return out;
}

/**
 * Read one chat reply. Server-Sent Events (text/event-stream) are read as they
 * arrive; onText(textSoFar) is called after each event. Anything else (an error
 * body, a plain JSON reply, a test double) is read as JSON. Returns
 * { text, error }. A stream that breaks throws, after onText saw what arrived.
 */
async function readChatReply(res, onText) {
  const ctype = (res.headers && typeof res.headers.get === "function" && res.headers.get("content-type")) || "";
  if (res.ok && res.body && typeof res.body.getReader === "function" && /event-stream/i.test(ctype)) {
    const reader = res.body.getReader();
    const dec = new TextDecoder("utf-8");
    let buf = "";
    let text = "";
    let error = "";
    const handle = function (block) {
      const data = block
        .split(/\r?\n/)
        .filter(function (l) {
          return l.indexOf("data:") === 0;
        })
        .map(function (l) {
          return l.slice(5).replace(/^ /, "");
        })
        .join("\n");
      if (!data || data === "[DONE]") return;
      let obj = null;
      try {
        obj = JSON.parse(data);
      } catch (err) {
        return;
      }
      if (obj && obj.error) {
        error = obj.error.message || TEXT.translateFailedShort;
        return;
      }
      const piece = chatTextOf(obj);
      if (piece) {
        text += piece;
        if (onText) onText(text);
      }
    };
    for (;;) {
      const r = await reader.read();
      if (r.done) break;
      buf += dec.decode(r.value, { stream: true });
      let m;
      while ((m = /\r?\n\r?\n/.exec(buf))) {
        handle(buf.slice(0, m.index));
        buf = buf.slice(m.index + m[0].length);
      }
    }
    buf += dec.decode();
    if (buf.trim()) handle(buf);
    return { text: text, error: error };
  }
  let data = null;
  if (typeof res.json === "function") {
    data = await res.json();
  } else if (typeof res.text === "function") {
    try {
      data = JSON.parse(await res.text());
    } catch (err) {}
  }
  const first = Array.isArray(data) ? data[0] : data;
  return { text: chatTextOf(data), error: (first && first.error && first.error.message) || "" };
}

/**
 * One GET <relay>/health with a short timeout (no polling, no credentials).
 * Returns {ok:true} or {ok:false, reason:"offline"|"nokey"|"off"|"origin"}.
 */
async function checkRelay() {
  const ms = Number(CONFIG.RELAY_HEALTH_TIMEOUT_MS) || 4000;
  let ctl = null;
  let timer = 0;
  try {
    if (typeof AbortController === "function") ctl = new AbortController();
    const timeout = new Promise(function (resolve, reject) {
      timer = setTimeout(function () {
        if (ctl) ctl.abort();
        reject(new Error("timeout"));
      }, ms);
    });
    const req = fetch(relayBase() + "/health", { cache: "no-store", signal: ctl ? ctl.signal : undefined });
    const res = await Promise.race([req, timeout]);
    if (res.status === 503) return { ok: false, reason: "off" };
    if (res.status === 403) return { ok: false, reason: "origin" };
    if (!res.ok) return { ok: false, reason: "offline" };
    let data = null;
    try {
      data = await res.json();
    } catch (err) {}
    if (!data || data.ok !== true) return { ok: false, reason: "offline" };
    if (!data.key_configured) return { ok: false, reason: "nokey" };
    return { ok: true };
  } catch (err) {
    return { ok: false, reason: "offline" };
  } finally {
    clearTimeout(timer);
  }
}

function relayErrorText(reason) {
  if (reason === "nokey") return TEXT.relayNoKey;
  if (reason === "off") return TEXT.relayOff;
  if (reason === "origin") return TEXT.relayOrigin;
  return TEXT.relayUnavailable;
}

/**
 * v0.28: which source a Start uses, with no relay health check (the socket
 * opens straight away; a failed first connect falls back through
 * relayFailAction). Saved relay: relay. Saved My API key with a key: key.
 * Saved My API key with no key: relay for this session (note set, counts as
 * the one key → relay fallback). The saved choice is never changed.
 */
function pickTranscribeStart() {
  if (transcribeSource === "relay") return { source: "relay", note: "" };
  if (getApiKey()) return { source: "key", note: "" };
  return { source: "relay", note: TEXT.keyFallback, fallback: true };
}

/**
 * The relay Live socket closed before setupComplete. "fallback" = a saved key
 * takes over now (first connect of a session: 1 failure; after it was ready:
 * RELAY_RECONNECT_FALLBACK_TRIES in a row); "giveup" = first connect failed and
 * there is no key; "retry" = leave it to the normal reconnect backoff.
 */
function relayFailAction(info) {
  if (!info || !info.preSetup) return "retry";
  const onRelay = sessionTranscribe === "relay";
  if (!onRelay && transcribeSource !== "key") return "retry";
  relayFails++;
  const limit = relayEverReady ? Number(CONFIG.RELAY_RECONNECT_FALLBACK_TRIES) || 3 : 1;
  if (relayFails < limit) return "retry";
  if (transcribeFellBack) return onRelay && !relayEverReady ? "giveup" : "retry";
  if (onRelay) {
    if (getApiKey()) return "fallback";
    return relayEverReady ? "retry" : "giveup";
  }
  /* v0.27: key session (saved key) failed before setup → MOAB relay */
  return "fallback-relay";
}

/** This session only: live captions run through the MOAB relay (no key). */
function switchSessionToRelay() {
  sessionTranscribe = "relay";
  transcribeFellBack = true;
  resumeHandle = "";
  reconnectTries = 0;
  setSettingsNote(TEXT.keyFallback, "bad");
  logSessionEvent(TEXT.keyFallback);
}

/** This session only: run on Google with the saved key. The saved choice stays. */
function switchSessionToKey() {
  sessionTranscribe = "key";
  transcribeFellBack = true;
  setSettingsNote(TEXT.relayFallback, "bad");
  resumeHandle = "";
  reconnectTries = 0;
  logSessionEvent(TEXT.relayFallback);
}

/**
 * Relay first connect failed and there is no key to fall back to: stop with a
 * short error. With no relay health check any more, the reason is looked up
 * once here (Settings only) so "relay off / no key / origin" still show.
 */
function giveUpRelay() {
  const prompt = startPrompted;
  const noKey = transcribeSource === "key" && !getApiKey(); /* saved My API key, none saved */
  const msg = noKey ? TEXT.addKeyFirst : TEXT.relayUnavailable || "";
  stopSession().then(function () {
    setSettingsNote(msg, "bad");
    if (relayNoteEl) relayNoteEl.textContent = msg + " " + (TEXT.relayAddKeyHint || "");
    if (prompt) {
      openKeyPanel();
    } else {
      /* AUTO_START: keep Settings closed; the LED is already off */
    }
    if (!noKey) {
      checkRelay().then(function (r) {
        if (r && !r.ok && !wantRunning && settingsNoteEl && settingsNoteEl.textContent === msg) {
          setSettingsNote(relayErrorText(r.reason), "bad");
        }
      });
    }
  });
}

/**
 * "#3d8bfd" + alpha → "rgba(61, 139, 253, a)" for the block tint.
 */
function hexToRgba(hex, alpha) {
  let h = String(hex || "").replace("#", "");
  if (h.length === 3) h = h.replace(/(.)/g, "$1$1");
  const n = parseInt(h, 16);
  if (h.length !== 6 || !isFinite(n)) return "transparent";
  return "rgba(" + ((n >> 16) & 255) + ", " + ((n >> 8) & 255) + ", " + (n & 255) + ", " + (alpha || 0) + ")";
}

/**
 * True if Devanagari or Bengali-script letters exist (CFN_ROMAN.hasIndic).
 * English / Latin text has no ABC line.
 */
function hasIndicScript(text) {
  if (window.CFN_ROMAN) return window.CFN_ROMAN.hasIndic(text);
  return /[\u0900-\u097F\u0980-\u09FF]/.test(text);
}

/**
 * Local romanizer (nei-caption_roman.js). lang = the block's Input code.
 */
function romanizeLocal(text, lang) {
  if (!window.CFN_ROMAN) return "";
  try {
    return window.CFN_ROMAN.romanize(text, lang);
  } catch (err) {
    return "";
  }
}

/* Sentence ends: HARD split anywhere, SOFT only before a space / the end */
const HARD_ENDS = "\u0964\u0965\uFF1F\uFF01\u3002"; /* । ॥ ？ ！ 。 */
const SOFT_ENDS = ".?!";
const CLOSERS = "\"')]}\u201D\u2019\u00BB";
const ABBREVIATIONS = (CONFIG.ABBREVIATIONS || []).map(function (w) {
  return String(w).toLowerCase();
});

/**
 * Line word limit (CONFIG.LINE_MAX_WORDS; WORD_SPLIT is the pre-v0.15 name).
 */
function lineMaxWords() {
  return Number(CONFIG.LINE_MAX_WORDS) || Number(CONFIG.WORD_SPLIT) || 15;
}

/**
 * True if the "." at dotIdx follows an abbreviation (Mr. Dr. e.g.) or a
 * single-letter initial (J.), so it does not end a sentence.
 */
function isAbbrevBefore(text, dotIdx) {
  const m = text.slice(0, dotIdx).match(/(\S+)$/);
  if (!m) return false;
  const w = m[1].replace(/^[("'\u201C\u2018\[]+/, "").toLowerCase();
  if (/^\p{L}$/u.test(w)) return true;
  return ABBREVIATIONS.indexOf(w) !== -1;
}

/**
 * Text → sentences [{ text, ended }]. ended = closes with . ? ! । ॥ ？ ！ 。
 * "." "?" "!" end a sentence only before whitespace or the end (so 3.5 and
 * a.b stay whole), "." not after an abbreviation. Runs like "?!" or "..."
 * and closing quotes stay with their sentence. A punctuation-only piece is
 * glued to the sentence before it.
 */
function sentenceSplit(text) {
  const s = String(text || "");
  const out = [];
  let start = 0;
  let i = 0;
  const ends = SOFT_ENDS + HARD_ENDS;
  function push(piece, ended) {
    const t = piece.trim();
    if (!t) return;
    if (!/[\p{L}\p{N}]/u.test(t) && out.length) {
      out[out.length - 1].text += t;
      if (ended) out[out.length - 1].ended = true;
      return;
    }
    out.push({ text: t, ended: ended });
  }
  while (i < s.length) {
    if (ends.indexOf(s[i]) === -1) {
      i++;
      continue;
    }
    let j = i;
    while (j + 1 < s.length && ends.indexOf(s[j + 1]) !== -1) j++;
    let k = j;
    while (k + 1 < s.length && CLOSERS.indexOf(s[k + 1]) !== -1) k++;
    const run = s.slice(i, j + 1);
    const next = s[k + 1];
    let boundary = false;
    if (/[\u0964\u0965\uFF1F\uFF01\u3002]/.test(run)) boundary = true;
    else if (next === undefined || /\s/.test(next)) {
      boundary = !(run === "." && isAbbrevBefore(s, i));
    }
    if (boundary) {
      push(s.slice(start, k + 1), true);
      start = k + 1;
    }
    i = k + 1;
  }
  push(s.slice(start), false);
  return out;
}

/**
 * Display lines of a block: one per sentence, long sentences cut every
 * LINE_MAX_WORDS words.
 */
function splitLines(text) {
  const limit = lineMaxWords();
  const out = [];
  sentenceSplit(text).forEach(function (sent) {
    const words = sent.text.split(/\s+/).filter(Boolean);
    for (let w = 0; w < words.length; w += limit) out.push(words.slice(w, w + limit).join(" "));
  });
  return out;
}

/**
 * True if the text ends at a sentence end.
 */
function endsSentence(text) {
  const sents = sentenceSplit(text);
  return sents.length > 0 && sents[sents.length - 1].ended;
}

/**
 * Base language: "en-IN" → "en", "hi" → "hi", "auto" / "off" → "".
 */
function baseLang(code) {
  const c = String(code || "").toLowerCase();
  if (!c || c === "auto" || c === "off") return "";
  return c.split(/[-_]/)[0];
}

/* ---------- Duplicate fix: overlap of a committed partial and a newer hypothesis ---------- */

function wordsOf(text) {
  return String(text || "").trim().split(/\s+/).filter(Boolean);
}

/* compare words without case or punctuation (keeps Indic vowel signs) */
function normWord(w) {
  return String(w).toLowerCase().replace(/[^\p{L}\p{N}\p{M}]/gu, "");
}

/**
 * The part of `text` that is new compared with `prefix` (text already shown).
 *   text starts with prefix            → the words after it
 *   text is prefix with a few words revised (>= 60% same, not shorter)
 *                                      → the words after prefix's length
 *   prefix's end overlaps text's start → the words after the overlap
 *   text is covered by prefix          → ""
 *   no relation                        → all of text
 */
function removeOverlap(prefix, text) {
  const p = wordsOf(prefix).map(normWord);
  const hw = wordsOf(text);
  const h = hw.map(normWord);
  if (!p.length) return hw.join(" ");
  let k = 0;
  while (k < p.length && k < h.length && p[k] === h[k]) k++;
  if (k === p.length) return hw.slice(k).join(" ");
  if (k === h.length) return "";
  let same = 0;
  const n = Math.min(p.length, h.length);
  for (let i = 0; i < n; i++) if (p[i] === h[i]) same++;
  if (h.length >= p.length && same >= Math.ceil(p.length * 0.6)) return hw.slice(p.length).join(" ");
  for (let m = n; m > 0; m--) {
    let ok = true;
    for (let i = 0; i < m; i++) {
      if (p[p.length - m + i] !== h[i]) {
        ok = false;
        break;
      }
    }
    if (ok) return hw.slice(m).join(" ");
  }
  if (h.length < p.length && same >= Math.ceil(h.length * 0.6)) return "";
  return hw.join(" ");
}

/* join two text pieces with one space */
function joinText(a, b) {
  a = String(a || "").trim();
  b = String(b || "").trim();
  return a && b ? a + " " + b : a || b;
}

/**
 * First On model still under RPM this minute.
 */
function utcDay() {
  return new Date().toISOString().slice(0, 10);
}

/**
 * Load RPD counts from localStorage. Resets if the UTC day changed.
 * Store shape: { day, counts: { modelId: number } }
 * Connects to: rpdCount, bumpRpd, writeRpd
 */
function readRpd() {
  let data = { day: utcDay(), counts: {} };
  try {
    const raw = localStorage.getItem(RPD_STORE);
    if (raw) data = JSON.parse(raw);
  } catch (err) {}
  if (data.day !== utcDay()) data = { day: utcDay(), counts: {} };
  return data;
}

/**
 * Persist RPD object to localStorage key RPD_STORE.
 * Connects to: bumpRpd
 */
function writeRpd(data) {
  localStorage.setItem(RPD_STORE, JSON.stringify(data));
}

/**
 * Today's call count for one model id.
 * Connects to: pickChatModel, renderRpd
 */
function rpdCount(id) {
  const data = readRpd();
  return data.counts[id] || 0;
}

/**
 * Add one to today's count for a model, then refresh the bar.
 * Called from translateWindow() before each chat request.
 */
function bumpRpd(id) {
  const data = readRpd();
  data.counts[id] = (data.counts[id] || 0) + 1;
  writeRpd(data);
  renderRpd();
}

/**
 * Draw "3.5 Lite 12/500 · 3.1 Lite 3/500" into #rpdNote.
 */
function renderRpd() {
  if (!rpdNote) return;
  const bits = CONFIG.MODELS.filter(function (m) {
    return m.on;
  }).map(function (m) {
    return (m.label || m.id) + " " + rpdCount(m.id) + "/" + (m.rpd || CONFIG.DEFAULT_RPD);
  });
  rpdNote.textContent = bits.join(" · ");
}

/**
 * Fill #modelSelect from CONFIG.MODELS that are On, plus Auto.
 * Connects to: onModelChange, boot block at bottom
 */
function fillModelSelect() {
  if (!modelSelect) return;
  modelSelect.innerHTML = "";
  const auto = document.createElement("option");
  auto.value = "auto";
  auto.textContent = TEXT.auto;
  modelSelect.appendChild(auto);
  CONFIG.MODELS.forEach(function (m) {
    if (!m.on) return;
    const opt = document.createElement("option");
    opt.value = m.id;
    opt.textContent = m.label || m.id;
    modelSelect.appendChild(opt);
  });
  pinnedModel = loadPinnedModel();
  modelSelect.value = pinnedModel;
}

/**
 * Fill #listenSelect from CONFIG.INPUT_LANGUAGES and #translateSelect from
 * CONFIG.OUTPUT_LANGUAGES, then select the saved (or default) Input / Output.
 * Connects to: onListenChange, onTranslateChange, boot block at bottom
 */
function fillLanguageSelects() {
  function fill(select, list, value) {
    if (!select) return;
    select.innerHTML = "";
    (list || []).forEach(function (lang) {
      const opt = document.createElement("option");
      opt.value = lang.code;
      opt.textContent = lang.label || lang.code;
      select.appendChild(opt);
    });
    select.value = value;
  }
  fill(listenSelect, CONFIG.INPUT_LANGUAGES, selectedLang);
  fill(translateSelect, CONFIG.OUTPUT_LANGUAGES, translateTarget);
}

/**
 * Output code → language name for the translate prompt.
 */
function outputLangName(code) {
  const hit = (CONFIG.OUTPUT_LANGUAGES || []).filter(function (l) {
    return l.code === code;
  })[0];
  return (hit && hit.name) || CONFIG.FALLBACK_OUTPUT_NAME;
}

/**
 * Model dropdown changed. Sets pinnedModel for pickChatModel().
 */
function onModelChange() {
  const allowed = allowedModelIds();
  pinnedModel = allowed.indexOf(modelSelect.value) !== -1 ? modelSelect.value : "auto";
  try {
    if (STORAGE.MODEL) localStorage.setItem(STORAGE.MODEL, pinnedModel);
  } catch (err) {}
}

/**
 * RMS of a float PCM frame → #micFill width 0–100%.
 * Called from startSession() onaudioprocess.
 */
function setMicLevel(samples) {
  if (!micFill || !samples || !samples.length) return;
  let sum = 0;
  for (let i = 0; i < samples.length; i++) sum += samples[i] * samples[i];
  const rms = Math.sqrt(sum / samples.length);
  let pct = Math.min(100, Math.round(rms * AUDIO.METER_GAIN));
  micFill.style.width = pct + "%";
}

/**
 * Mic loudness loop that stays on after Stop.
 * Does not open Transcribe Live. Connects to setMicLevel. One shared
 * promise, so the boot call and startSession() never prompt for the mic twice.
 */
function startMeter() {
  if (meterPromise) return meterPromise;
  meterPromise = (async function () {
    if (meterAnalyser) return;
    try {
      if (!meterStream) {
        meterStream = await navigator.mediaDevices.getUserMedia({
          audio: micConstraints(),
        });
      }
      meterCtx = new AudioContext();
      const src = meterCtx.createMediaStreamSource(meterStream);
      /* mic → gain (MIC_GAIN) → analyser: the bar shows the boosted level */
      meterGainNode = meterCtx.createGain();
      meterGainNode.gain.value = micGain;
      meterAnalyser = meterCtx.createAnalyser();
      meterAnalyser.fftSize = AUDIO.METER_FFT_SIZE;
      src.connect(meterGainNode);
      meterGainNode.connect(meterAnalyser);
      const buf = new Uint8Array(meterAnalyser.fftSize);
      function tick() {
        if (!meterAnalyser) return;
        meterAnalyser.getByteTimeDomainData(buf);
        const floats = new Float32Array(buf.length);
        for (let i = 0; i < buf.length; i++) floats[i] = (buf[i] - 128) / 128;
        setMicLevel(floats);
        meterRaf = requestAnimationFrame(tick);
      }
      tick();
      resumeAudioContexts();
    } catch (err) {
      meterPromise = null;
      setStatus(TEXT.micDenied, "bad");
    }
  })();
  return meterPromise;
}

/**
 * Top-bar session note (#sessionNote): reconnect state and / or the
 * "Tap anywhere to start audio" hint. (#status and #liveNote are hidden.)
 */
function renderSessionNote() {
  if (!sessionNoteEl) return;
  /* Errors stay in Settings. The top bar may only show the audio-tap hint. */
  const text = noteAudio || "";
  sessionNoteEl.textContent = text;
  sessionNoteEl.hidden = !text;
}

/**
 * Browsers keep an AudioContext "suspended" until a user gesture (auto start
 * on page load). Try resume(); if still suspended after AUDIO.RESUME_CHECK_MS,
 * show TEXT.tapToStartAudio and resume on the first tap / key press.
 */
function resumeAudioContexts() {
  const ctxs = [audioContext, meterCtx].filter(function (c) {
    return c && c.state === "suspended";
  });
  if (!ctxs.length) {
    if (noteAudio) {
      noteAudio = "";
      renderSessionNote();
    }
    return;
  }
  ctxs.forEach(function (c) {
    try {
      const p = c.resume();
      if (p && p.catch) p.catch(function () {});
    } catch (err) {}
  });
  setTimeout(function () {
    const still = [audioContext, meterCtx].some(function (c) {
      return c && c.state === "suspended";
    });
    noteAudio = still ? TEXT.tapToStartAudio || "" : "";
    renderSessionNote();
    if (still) {
      setStatus(TEXT.tapToStartAudio, "bad");
      armGestureResume();
    }
  }, AUDIO.RESUME_CHECK_MS || 400);
}

/**
 * One-shot pointerdown / keydown / touchstart listener that resumes audio
 * (resume() must run inside the gesture).
 */
function armGestureResume() {
  if (gestureArmed) return;
  gestureArmed = true;
  const events = ["pointerdown", "keydown", "touchstart"];
  function onGesture() {
    events.forEach(function (e) {
      window.removeEventListener(e, onGesture, true);
    });
    gestureArmed = false;
    resumeAudioContexts();
  }
  events.forEach(function (e) {
    window.addEventListener(e, onGesture, true);
  });
}

/**
 * Next On model under RPM (60s window in modelHits) and RPD (UTC day).
 * Honours pinnedModel when not "auto". skipIds = models already tried for
 * this window (translateWindow fallback).
 * Connects to: translateWindow
 */
function pickChatModel(skipIds) {
  const now = Date.now();
  let list = CONFIG.MODELS.filter(function (m) {
    return m.on && !(skipIds && skipIds.indexOf(m.id) !== -1);
  });
  if (pinnedModel && pinnedModel !== "auto") {
    list = list.filter(function (m) {
      return m.id === pinnedModel;
    });
  }
  for (let i = 0; i < list.length; i++) {
    const m = list[i];
    if (rpdCount(m.id) >= (m.rpd || CONFIG.DEFAULT_RPD)) continue;
    let n = 0;
    for (let h = 0; h < modelHits.length; h++) {
      if (modelHits[h].id === m.id && now - modelHits[h].t < 60000) n++;
    }
    if (n < (m.rpm || CONFIG.DEFAULT_RPM)) return m;
  }
  return null;
}

/**
 * Romanized sub-line (ABC) of one transcript line, from its stored state:
 *   off → hidden; no Indic script → hidden;
 *   local → CFN_ROMAN; ai → AI roman when one arrived, else local.
 * Input English → hidden in every mode.
 * Called on create, on ABC mode change (all lines) and when word lists load.
 */
function renderAbc(line) {
  if (!line || !line.abcBox) return;
  /* Input English: never a romanized line, whatever the ABC mode */
  const show = abcMode !== "off" && line.indic && baseLang(line.lang) !== "en";
  line.abcRow.hidden = !show;
  if (!show) return;
  if (!line.localRoman || line.localStale) {
    line.localRoman = romanizeLocal(line.source, line.lang) || line.source;
    line.localStale = false;
  }
  line.abcBox.value = abcMode === "ai" && line.aiRoman ? line.aiRoman : line.localRoman;
  fitTextarea(line.abcBox);
}

/**
 * Re-render the ABC sub-line on every line of every block (after ABC mode
 * change or word-list load).
 */
function renderAllAbc(recomputeLocal) {
  const blocks = lineList.querySelectorAll(".block");
  for (let i = 0; i < blocks.length; i++) {
    const blk = blocks[i].cfn;
    if (!blk) continue;
    blk.lines.forEach(function (line) {
      if (recomputeLocal) line.localStale = true;
      renderAbc(line);
    });
  }
}

/**
 * Editable, auto-growing textarea for a block.
 */
function makeArea(className, value) {
  const area = document.createElement("textarea");
  area.className = className;
  area.rows = 1;
  area.value = value || "";
  area.addEventListener("input", function () {
    fitTextarea(area);
  });
  return area;
}

/**
 * One bulleted row: lvl0 = translation, lvl1 = original, lvl2 = romanized.
 */
function makeRow(className, area) {
  const row = document.createElement("div");
  row.className = "blk-row " + className;
  row.appendChild(area);
  return row;
}

/**
 * New block (one time window) at the top of the list. Layout:
 *   • translation of the whole window (hidden until the window closes)
 *     ◦ original line          ┐ one .blk-line per transcript line,
 *        – romanized line      ┘ thin divider between lines
 * Accent colour cycles through CONFIG.BLOCK_COLORS.
 */
function createBlock(lang) {
  const colors = CONFIG.BLOCK_COLORS && CONFIG.BLOCK_COLORS.length ? CONFIG.BLOCK_COLORS : ["#3d8bfd"];
  const colorIndex = blockSeq % colors.length;
  const color = colors[colorIndex];
  blockSeq++;
  const el = document.createElement("div");
  el.className = "block";
  el.dataset.color = String(colorIndex);
  el.style.setProperty("--blk", color);
  el.style.setProperty("--blk-tint", hexToRgba(color, CONFIG.BLOCK_TINT_ALPHA));
  const outBox = makeArea("out-line");
  const transRow = makeRow("lvl0 trans-row", outBox);
  transRow.hidden = true;
  const linesEl = document.createElement("div");
  linesEl.className = "blk-lines";
  el.appendChild(transRow);
  el.appendChild(linesEl);
  const blk = {
    el: el,
    color: color,
    transRow: transRow,
    outBox: outBox,
    linesEl: linesEl,
    lines: [],
    text: "",
    lang: lang || selectedLang,
    stamp: istNow(),
    closed: false,
    wantTrans: false,
    sameLang: false,
    pending: false,
    noted: false,
    logged: false,
  };
  el.cfn = blk;
  lineList.insertBefore(el, lineList.firstChild);
  return blk;
}

/**
 * Rebuild the line rows of a block from blk.text: one row per sentence
 * (splitLines), each with its ABC sub-row. Lines stay in spoken order inside
 * the block; newest block is on top.
 */
function renderBlockLines(blk) {
  blk.linesEl.innerHTML = "";
  blk.lines = [];
  splitLines(blk.text).forEach(function (text) {
    const lineEl = document.createElement("div");
    lineEl.className = "blk-line";
    const orig = makeArea("orig-line", text);
    lineEl.appendChild(makeRow("lvl1", orig));
    const line = {
      source: text,
      lang: blk.lang,
      indic: hasIndicScript(text),
      origBox: orig,
      abcRow: null,
      abcBox: null,
      localRoman: "",
      aiRoman: "",
      localStale: false,
    };
    if (line.indic) {
      line.abcBox = makeArea("abc-line");
      line.abcRow = makeRow("lvl2", line.abcBox);
      lineEl.appendChild(line.abcRow);
    }
    lineEl.cfn = line;
    blk.lines.push(line);
    blk.linesEl.appendChild(lineEl);
    fitTextarea(orig);
    renderAbc(line);
  });
}

/**
 * Set a block's text and redraw its lines.
 */
function setBlockText(blk, text) {
  blk.text = String(text || "").trim();
  renderBlockLines(blk);
  scrollCaptionsToTop();
}

/**
 * Append text to the open window's block (made on the first text, so empty
 * windows never draw a block). Returns { blk, start } where start = block
 * text length before the append, or null when text is empty.
 */
function appendToWindow(text) {
  const t = String(text || "").trim();
  if (!t) return null;
  if (!currentBlock || !currentBlock.el.isConnected) currentBlock = createBlock();
  const blk = currentBlock;
  const start = blk.text.length;
  setBlockText(blk, joinText(blk.text, t));
  return { blk: blk, start: start };
}

/**
 * Put one transcript hypothesis H into the window, without doubling words
 * that a stale partial already committed (partialCommit):
 *   partial still in the open block → replace it there with H (fixes and extends it);
 *   partial in a closed block      → append only the words of H not in it.
 * isFinal = this segment is finished (used only when committing a final that
 * had no interim). An interim flush always passes false so tracking remains
 * for later words of the same segment after a window close.
 */
function applyHypothesis(H, isFinal) {
  const pc = partialCommit;
  if (pc && pc.block && pc.block === currentBlock && pc.block.el.isConnected && !pc.block.closed) {
    const tail = removeOverlap(pc.frozen, H);
    setBlockText(pc.block, joinText(pc.block.text.slice(0, pc.start), tail));
    pc.full = H;
  } else {
    const tail = pc ? removeOverlap(pc.full, H) : H;
    const at = appendToWindow(tail);
    if (!isFinal && at) {
      partialCommit = { full: H, frozen: pc ? pc.full : "", block: at.blk, start: at.start };
    }
  }
  if (isFinal) partialCommit = null;
}

/**
 * Window clock (setInterval CONFIG.WINDOW_TICK_MS). When WINDOW_SEC is up:
 *   no text          → close (skip) unless an interim is pending (wait, capped);
 *   ends a sentence  → close now;
 *   pause            → close (no interim pending, no text for WINDOW_PAUSE_GAP_MS);
 *   WINDOW_MAX_EXTRA_SEC used up → close and carry the unfinished last sentence.
 */
function windowTick() {
  const now = nowMs();
  const len = windowSec * 1000;
  if (now - winStart < len) return;
  const capped = now - winStart >= len + (Number(CONFIG.WINDOW_MAX_EXTRA_SEC) || 0) * 1000;
  const text = currentBlock && currentBlock.el.isConnected ? currentBlock.text : "";
  if (!text) {
    /* Live row has text: move it onto the card at WINDOW_SEC, do not wait. */
    closeWindow(now, false);
    return;
  }
  if (endsSentence(text)) {
    closeWindow(now, false);
    return;
  }
  const paused = !pendingText && !lastInterimFull && now - lastTextAt >= (CONFIG.WINDOW_PAUSE_GAP_MS || 0);
  if (paused) {
    closeWindow(now, false);
    return;
  }
  if (capped) closeWindow(now, true);
}

/**
 * End the open window and start the next one. A window with no text sends
 * nothing and draws nothing; otherwise its block is finished (one request).
 * carry = hard close mid-sentence: the text after the last sentence end moves
 * into the next window's block (only when a full sentence comes before it,
 * so a window that is one long unfinished sentence is still translated).
 */
function closeWindow(now, carry) {
  /* Move the live row onto this window's card before closing (C-R3). */
  flushInterimToCard();
  const blk = currentBlock;
  currentBlock = null;
  winStart = now || nowMs();
  if (!blk || !blk.text || !blk.el.isConnected) return;
  if (carry) carryUnfinished(blk);
  blk.closed = true;
  finishBlock(blk);
}

/**
 * Move blk's unfinished last sentence into a new open block (currentBlock),
 * keeping partialCommit pointing at the right place.
 */
function carryUnfinished(blk) {
  const sents = sentenceSplit(blk.text);
  const last = sents[sents.length - 1];
  if (sents.length < 2 || !last || last.ended) return;
  const orig = blk.text;
  const carryStart = orig.lastIndexOf(last.text);
  if (carryStart <= 0) return;
  setBlockText(blk, orig.slice(0, carryStart));
  const next = createBlock(blk.lang);
  setBlockText(next, last.text);
  currentBlock = next;
  const pc = partialCommit;
  if (pc && pc.block === blk) {
    if (pc.start >= carryStart) {
      pc.block = next;
      pc.start = Math.max(0, pc.start - carryStart);
    } else {
      /* partial began before the carried sentence: that part is now frozen */
      pc.frozen = joinText(pc.frozen, orig.slice(pc.start, carryStart));
      pc.block = next;
      pc.start = 0;
    }
  }
}

/**
 * Closed block: show the faint "translating…" line and send the window's one
 * request (translation and/or AI ABC), then write the hour log.
 */
function finishBlock(blk) {
  const chatOk = CONFIG.OUTPUT_ENGINE !== "live";
  const inBase = baseLang(blk.lang);
  /* Input and Output the same base language (en-IN → en): no translation */
  const sameLang = translateTarget !== "off" && !!inBase && inBase === baseLang(translateTarget);
  const wantTrans = chatOk && translateTarget !== "off" && !sameLang;
  /* AI romanization (never for English Input); rides in the same request */
  const wantAi =
    chatOk &&
    abcMode === "ai" &&
    inBase !== "en" &&
    blk.lines.some(function (l) {
      return l.indic;
    });
  blk.wantTrans = wantTrans;
  blk.sameLang = sameLang;
  if (sameLang) {
    blk.transRow.hidden = false;
    setBlockTranslation(blk, TEXT.sameLangNote || "", true);
    blk.outBox.classList.add("same-lang");
  } else if (wantTrans) {
    blk.transRow.hidden = false;
    blk.pending = true;
    blk.outBox.classList.add("pending");
    blk.outBox.value = TEXT.translating || "…";
    fitTextarea(blk.outBox);
  }
  const job = wantTrans || wantAi ? translateWindow(blk, wantTrans, wantAi) : Promise.resolve();
  job
    .catch(function () {})
    .then(function () {
      if (blk.pending) setBlockTranslation(blk, TEXT.translateNoModel, true);
      logBlock(blk);
    });
}

/**
 * Fill a block's translation line (note = a short "(no model free)" style note).
 */
function setBlockTranslation(blk, text, note) {
  blk.pending = false;
  blk.noted = !!note;
  blk.outBox.classList.remove("pending");
  blk.outBox.classList.toggle("noted", !!note);
  blk.outBox.value = text || "";
  fitTextarea(blk.outBox);
}

/**
 * Push spoken text into blocks.
 */

/**
 * Current instant in Asia/Kolkata for stamps and hour keys.
 */
function istNow() {
  const fmt = new Intl.DateTimeFormat("en-GB", {
    timeZone: CONFIG.TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  });
  const parts = {};
  fmt.formatToParts(new Date()).forEach(function (x) {
    parts[x.type] = x.value;
  });
  return parts;
}

function hourKeyFromParts(p) {
  return HOUR_PREFIX + p.year + "-" + p.month + "-" + p.day + "_" + p.hour;
}

function stampFromParts(p) {
  return p.year + "-" + p.month + "-" + p.day + " " + p.hour + ":" + p.minute + ":" + p.second + " " + CONFIG.TIME_ZONE_LABEL;
}

function listHourKeys() {
  const keys = [];
  for (let i = 0; i < localStorage.length; i++) {
    const k = localStorage.key(i);
    if (k && k.indexOf(HOUR_PREFIX) === 0) keys.push(k);
  }
  keys.sort();
  keys.reverse();
  return keys;
}

function storageUsedBytes() {
  let n = 0;
  for (let i = 0; i < localStorage.length; i++) {
    const k = localStorage.key(i);
    n += k.length + (localStorage.getItem(k) || "").length;
  }
  return n;
}

/**
 * Append one window block to its IST hour bucket. Entry format (v0.14):
 *   stamp
 *   original line 1
 *   ABC: romanized 1      (only when shown; CONFIG.LOG_ABC_PREFIX)
 *   original line 2 ...
 *   TR: translation       (whole window, only when there is one; CONFIG.LOG_TRANS_PREFIX)
 *   (blank line)
 * Older entries (v0.13: stamp, original, ABC, unprefixed translation) stay as they are.
 * lines = [{ source, roman }]. p = istNow() parts from when the block was made.
 */
function appendHourLog(lines, transText, p) {
  p = p || istNow();
  const key = hourKeyFromParts(p);
  let body = localStorage.getItem(key) || "";
  body += stampFromParts(p);
  (lines || []).forEach(function (l) {
    body += "\n" + l.source;
    if (l.roman) body += "\n" + (CONFIG.LOG_ABC_PREFIX || "") + l.roman;
  });
  if (transText) body += "\n" + (CONFIG.LOG_TRANS_PREFIX || "") + transText;
  body += "\n\n";
  try {
    localStorage.setItem(key, body);
  } catch (err) {
    setStatus(TEXT.logFull, "bad");
  }
  renderLogList();
}

function downloadText(filename, text) {
  const blob = new Blob([text], { type: "text/plain;charset=utf-8" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  a.click();
  setTimeout(function () {
    URL.revokeObjectURL(a.href);
  }, 500);
}

function renderLogList() {
  if (!logList) return;
  logList.innerHTML = "";
  if (logUsed) {
    const kb = Math.round(storageUsedBytes() / 1024);
    logUsed.textContent = fmtText(TEXT.storageUsed, { used: kb, quota: CONFIG.STORAGE_QUOTA_KB });
  }
  listHourKeys().forEach(function (key) {
    const label = key.replace(HOUR_PREFIX, "").replace("_", " ") + ":00";
    const row = document.createElement("div");
    row.className = "log-row";
    const name = document.createElement("span");
    name.textContent = label;
    const viewBtn = document.createElement("button");
    viewBtn.type = "button";
    viewBtn.textContent = TEXT.view;
    viewBtn.onclick = function () {
      if (logView) logView.value = localStorage.getItem(key) || "";
    };
    const dlBtn = document.createElement("button");
    dlBtn.type = "button";
    dlBtn.textContent = TEXT.download;
    dlBtn.onclick = function () {
      downloadText(key.replace(HOUR_PREFIX, CONFIG.LOG_FILE_PREFIX) + ".txt", localStorage.getItem(key) || "");
    };
    const delBtn = document.createElement("button");
    delBtn.type = "button";
    delBtn.textContent = TEXT.delete;
    delBtn.onclick = function () {
      localStorage.removeItem(key);
      renderLogList();
      if (logView) logView.value = "";
    };
    row.appendChild(name);
    row.appendChild(viewBtn);
    row.appendChild(dlBtn);
    row.appendChild(delBtn);
    logList.appendChild(row);
  });
}

function toggleLogPanel() {
  if (!logPanel) return;
  logPanel.classList.toggle("open");
  if (logPanel.classList.contains("open")) renderLogList();
}

function downloadAllAndClear() {
  const keys = listHourKeys();
  if (!keys.length) {
    setStatus(TEXT.noLogs, "bad");
    return;
  }
  if (!confirm(TEXT.confirmDownloadAll)) return;
  let all = "";
  keys.slice().reverse().forEach(function (key) {
    all += "===== " + key.replace(HOUR_PREFIX, "") + " =====\n";
    all += localStorage.getItem(key) || "";
    all += "\n";
  });
  const p = istNow();
  downloadText(CONFIG.LOG_FILE_PREFIX + "all-" + p.year + "-" + p.month + "-" + p.day + ".txt", all);
  keys.forEach(function (key) {
    localStorage.removeItem(key);
  });
  renderLogList();
  if (logView) logView.value = "";
}

/**
 * Clock slot id for SAVE_MINUTES tee (HH:00 HH:05 ... when 5).
 */
function teeSlotId() {
  const p = istNow();
  const step = CONFIG.SAVE_MINUTES;
  const m = String(Math.floor(Number(p.minute) / step) * step).padStart(2, "0");
  return p.year + "-" + p.month + "-" + p.day + "_" + p.hour + ":" + m;
}

function tickTee() {
  const slot = teeSlotId();
  if (slot === lastTeeSlot) return;
  lastTeeSlot = slot;
  renderLogList();
}

/**
 * Write one window block to the hour log: each original line with its ABC
 * line (if shown), then the window's translation.
 */
function logBlock(blk) {
  if (!blk || blk.logged) return;
  blk.logged = true;
  const lines = blk.lines.map(function (l) {
    return {
      source: l.source,
      roman: l.abcRow && !l.abcRow.hidden ? l.abcBox.value.trim() : "",
    };
  });
  /* skip the "(no model free)" / "(add an API key)" notes and the placeholder */
  const trans = blk.wantTrans && !blk.noted && !blk.pending ? blk.outBox.value.trim() : "";
  appendHourLog(lines, trans, blk.stamp);
}

/**
 * Speech text → the open window. isFinal = a no-interim fallback final
 * (segment ends). Interim commits pass false so the same segment can continue
 * across a window boundary without doubling or dropping words.
 */
function commitSpokenText(text, isFinal) {
  const piece = (text || "").trim();
  if (!piece) return;
  applyHypothesis(piece, !!isFinal);
  pendingText = "";
  pendingSince = 0;
}

/**
 * True if `next` is the same speech segment as `prev` (extension, light
 * revision, or a shorter prefix). Interims are cumulative per segment.
 * Unrelated text means the previous segment ended and a new one started.
 */
function continuesSegment(prev, next) {
  if (!prev) return false;
  const fresh = removeOverlap(prev, next);
  if (!fresh) return true;
  if (fresh !== wordsOf(next).join(" ")) return true;
  /* Growing token of the same hypothesis: "R" → "RJD", "hello wor" → "hello world". */
  const a = String(prev).toLowerCase().replace(/\s+/g, " ").trim();
  const b = String(next).toLowerCase().replace(/\s+/g, " ").trim();
  if (b.indexOf(a) === 0 || a.indexOf(b) === 0) return true;
  const pw = wordsOf(prev).map(normWord);
  const nw = wordsOf(next).map(normWord);
  let k = 0;
  while (k < pw.length && k < nw.length && pw[k] === nw[k]) k++;
  if (k < pw.length && k < nw.length && pw[k] && nw[k] && (nw[k].indexOf(pw[k]) === 0 || pw[k].indexOf(nw[k]) === 0)) {
    return true;
  }
  return false;
}

/**
 * Clear per-segment tracking after a final (or a new-segment reset).
 * Does not change text already on the cards.
 */
function endSegmentTracking() {
  lastInterimFull = "";
  segmentHadInterim = false;
  partialCommit = null;
  pendingText = "";
  pendingSince = 0;
}

/**
 * Commit the current live-row interim onto the open card, word for word,
 * appending only words not already committed (no duplicates). Leaves
 * segment tracking in place so a later interim of the same segment, or a
 * window rollover, only adds the new tail.
 */
function flushInterimToCard() {
  const piece = (lastInterimFull || "").trim();
  if (!piece) return;
  commitSpokenText(piece, false);
  if (interimTextEl) interimTextEl.textContent = "";
}

/**
 * A new interim hypothesis for the current (or a new) segment. Updates the
 * live row with only the uncommitted tail. Early-commits after SPLIT_SECONDS
 * or LINE_MAX_WORDS new words, still as interim text (never a server final).
 */
function onInterimTranscript(live) {
  const text = (live || "").trim();
  if (!text) return;
  lastTextAt = nowMs();
  if (lastInterimFull && !continuesSegment(lastInterimFull, text)) {
    flushInterimToCard();
    endSegmentTracking();
  }
  lastInterimFull = text;
  segmentHadInterim = true;
  pendingText = text;
  if (!pendingSince) pendingSince = lastTextAt;
  const fresh = partialCommit ? removeOverlap(partialCommit.full, text) : text;
  if (interimTextEl) interimTextEl.textContent = fresh;
  const words = wordsOf(fresh).length;
  const aged = lastTextAt - pendingSince >= CONFIG.SPLIT_SECONDS * 1000;
  if (fresh && (words >= lineMaxWords() || aged)) {
    commitSpokenText(text, false);
    if (interimTextEl) interimTextEl.textContent = "";
  }
}

/**
 * A server final for the current segment. Never overwrites card text with
 * this final when an interim was seen; flush any leftover live interim
 * instead, then end the segment. If no interim arrived, commit the final
 * so the words are not lost.
 */
function onFinalTranscript(finalText) {
  const text = (finalText || "").trim();
  lastTextAt = nowMs();
  if (segmentHadInterim || lastInterimFull) {
    flushInterimToCard();
  } else if (text) {
    commitSpokenText(text, true);
  }
  endSegmentTracking();
  if (interimTextEl) interimTextEl.textContent = "";
}

/**
 * Copy visible text.
 */
async function copyCaptions() {
  const blocks = lineList.querySelectorAll(".block");
  const chunks = [];
  for (let i = 0; i < blocks.length; i++) {
    const blk = blocks[i].cfn;
    if (!blk) continue;
    const bits = [];
    if (!blk.transRow.hidden && !blk.pending) {
      const t = blk.outBox.value.trim();
      if (t) bits.push(t);
    }
    blk.lines.forEach(function (l) {
      const o = l.origBox.value.trim();
      if (o) bits.push(o);
      if (l.abcRow && !l.abcRow.hidden) {
        const r = l.abcBox.value.trim();
        if (r) bits.push(r);
      }
    });
    if (bits.length) chunks.push(bits.join("\n"));
  }
  const blob = chunks.join("\n\n");
  if (!blob) {
    setStatus(TEXT.nothingToCopy, "bad");
    return;
  }
  try {
    await navigator.clipboard.writeText(blob);
    if (liveNoteEl) liveNoteEl.textContent = TEXT.copied;
  } catch (err) {
    setStatus(TEXT.copyFailed, "bad");
  }
}

/**
 * Clear lines only.
 */
function clearCaptionText() {
  lineList.innerHTML = "";
  /* the open window starts a fresh block for its next line */
  currentBlock = null;
  if (partialCommit) {
    partialCommit.frozen = partialCommit.full;
    partialCommit.block = null;
  }
  interimTextEl.textContent = "";
  if (liveNoteEl && isRunning) {
    liveNoteEl.textContent = TEXT.listeningDots;
    liveNoteEl.className = "on";
  }
}

/**
 * Put the saved API key into #apiKey. Uses STORAGE_KEY_NAME.
 */
function loadSavedKey() {
  const saved = localStorage.getItem(STORAGE_KEY_NAME);
  if (saved) apiKeyInput.value = saved;
}

/**
 * Save #apiKey to localStorage. Used by the Key panel Save button.
 */
function saveKey() {
  const value = apiKeyInput.value.trim();
  if (!value) {
    setStatus(TEXT.pasteKeyFirst, "bad");
    return;
  }
  localStorage.setItem(STORAGE_KEY_NAME, value);
  setStatus(TEXT.keySaved, "ok");
}

/**
 * Remove the saved API key from this browser.
 */
function clearKey() {
  localStorage.removeItem(STORAGE_KEY_NAME);
  apiKeyInput.value = "";
  setStatus(TEXT.keyCleared);
}

/**
 * Show or hide the Settings panel (Input, ABC, Output, Model, Copy, Clear,
 * Log, Key, requests-left). Starts closed; not remembered.
 */
function setSettingsOpen(on) {
  if (!settingsPanel) return;
  settingsPanel.classList.toggle("open", !!on);
  if (settingsBtn) {
    settingsBtn.setAttribute("aria-expanded", on ? "true" : "false");
    settingsBtn.classList.toggle("open", !!on);
  }
}

/**
 * Make .settings-slot a reserved square: width equals its used height
 * (stretched to the top bar / its wrap line). Needed because a percentage
 * height + aspect-ratio on #settingsBtn cannot size the parent.
 */
function syncSettingsSlot() {
  if (!settingsSlot) return;
  const h = settingsSlot.getBoundingClientRect().height;
  if (h > 0) settingsSlot.style.width = h + "px";
}

/**
 * Show or hide the Settings panel.
 */
function toggleSettingsPanel() {
  if (!settingsPanel) return;
  setSettingsOpen(!settingsPanel.classList.contains("open"));
}

/**
 * Show or hide the About modal. Starts closed; not remembered.
 * Focus moves to #aboutCloseBtn on open and back to #aboutBtn on close.
 */
function setAboutOpen(on) {
  if (!aboutModal) return;
  if (on) {
    aboutModal.classList.add("open");
    aboutModal.hidden = false;
    if (aboutCloseBtn && aboutCloseBtn.focus) aboutCloseBtn.focus();
  } else {
    aboutModal.classList.remove("open");
    aboutModal.hidden = true;
    if (aboutBtn && aboutBtn.focus) aboutBtn.focus();
  }
}

function fillOneSourceSelect(sel, value, keyFirst) {
  if (!sel) return;
  sel.innerHTML = "";
  const opts = keyFirst
    ? [["key", TEXT.sourceKey], ["relay", TEXT.sourceRelay]]
    : [["relay", TEXT.sourceRelay], ["key", TEXT.sourceKey]];
  opts.forEach(function (o) {
    const opt = document.createElement("option");
    opt.value = o[0];
    opt.textContent = o[1];
    sel.appendChild(opt);
  });
  sel.value = value;
}

function fillSourceSelects() {
  fillOneSourceSelect(transcribeSelect, transcribeSource, true);
  fillOneSourceSelect(sourceSelect, translateSource, false);
  renderRelayUi();
}

function renderRelayUi() {
  const show = transcribeSource === "relay" || translateSource === "relay";
  if (relayPanel) relayPanel.classList.toggle("open", show);
  if (relayUrlInput) {
    relayUrlInput.value = relayUrlSaved;
    relayUrlInput.placeholder = cleanRelayUrl(CONFIG.DEFAULT_RELAY_URL) || "MOAB relay URL";
  }
}

/** Transcribe via changed: remember it (a fallback never does this). Restart if live. */
function onTranscribeChange() {
  const v = transcribeSelect ? transcribeSelect.value : "";
  transcribeSource = GEMINI_SOURCES.indexOf(v) !== -1 ? v : "key";
  sessionTranscribe = transcribeSource;
  writeStoredSource(STORAGE.TRANSCRIBE_SOURCE, transcribeSource);
  if (relayNoteEl) relayNoteEl.textContent = "";
  renderRelayUi();
  if (isRunning) {
    stopSession().then(function () {
      startSession();
    });
  }
}

/**
 * v0.27: Model dropdown (#modelField) and its RPD note (#rpdNote) show only
 * when the SAVED Translation via (translateSource) is My API key. When it is
 * the MOAB relay they are hidden. Hiding never clears or writes nc_model_v1;
 * showing puts the saved model back into the dropdown.
 * A session fallback to the key does not change translateSource, so it does
 * not show the Model control.
 * Connects to: onSourceChange, boot block at bottom
 */
function renderModelFieldVisibility() {
  const show = translateSource === "key";
  if (modelField) modelField.hidden = !show;
  if (rpdNote) rpdNote.hidden = !show;
  if (show && modelSelect) {
    pinnedModel = loadPinnedModel();
    modelSelect.value = pinnedModel;
  }
}

/** Translation via changed: remember it. Does not restart live captions. */
function onSourceChange() {
  const v = sourceSelect ? sourceSelect.value : "";
  translateSource = GEMINI_SOURCES.indexOf(v) !== -1 ? v : "key";
  sessionSource = translateSource;
  translateFellBack = false;
  writeStoredSource(STORAGE.TRANSLATE_SOURCE, translateSource);
  if (relayNoteEl) relayNoteEl.textContent = "";
  renderRelayUi();
  renderModelFieldVisibility();
}

/** Save the relay URL field (empty = default). Returns true when it is valid. */
function saveRelayUrl() {
  const raw = relayUrlInput ? relayUrlInput.value.trim() : "";
  if (!raw) {
    resetRelayUrl();
    return true;
  }
  const clean = cleanRelayUrl(raw);
  if (!clean) {
    if (relayNoteEl) relayNoteEl.textContent = TEXT.relayUrlBad;
    return false;
  }
  relayUrlSaved = clean;
  try {
    localStorage.setItem(STORAGE.RELAY_URL, clean);
  } catch (err) {}
  if (relayUrlInput) relayUrlInput.value = clean;
  if (relayNoteEl) relayNoteEl.textContent = TEXT.relayUrlSaved;
  return true;
}

function resetRelayUrl() {
  relayUrlSaved = "";
  try {
    localStorage.removeItem(STORAGE.RELAY_URL);
  } catch (err) {}
  if (relayUrlInput) relayUrlInput.value = "";
  if (relayNoteEl) relayNoteEl.textContent = TEXT.relayUrlReset;
}

/** Check button: one health request now (no polling). */
async function onRelayCheck() {
  if (relayUrlInput && relayUrlInput.value.trim() !== relayUrlSaved && !saveRelayUrl()) return;
  if (relayNoteEl) relayNoteEl.textContent = TEXT.relayChecking;
  const r = await checkRelay();
  if (relayNoteEl) relayNoteEl.textContent = r.ok ? TEXT.relayOk : relayErrorText(r.reason);
}

/**
 * Open Settings and focus the Gemini API key field (always visible in Connection).
 * Only called when the user presses Start with no key, not on page load.
 */
function openKeyPanel() {
  setSettingsOpen(true);
  if (apiKeyInput && typeof apiKeyInput.focus === "function") {
    try { apiKeyInput.focus(); } catch (err) {}
  }
}

/**
 * Fill the Input Device list. Only "Microphone" (the default getUserMedia
 * device) for now; more entries can be added later without enumerating yet.
 */
function fillDeviceSelect() {
  if (!deviceSelect) return;
  deviceSelect.innerHTML = "";
  const opt = document.createElement("option");
  opt.value = "microphone";
  opt.textContent = TEXT.deviceMicrophone || "Microphone";
  deviceSelect.appendChild(opt);
  deviceSelect.value = "microphone";
}

/**
 * Input language changed. Restarts the live session if one is running.
 */
function onListenChange() {
  const codes = (CONFIG.INPUT_LANGUAGES || []).map(function (l) {
    return l.code;
  });
  selectedLang = codes.indexOf(listenSelect.value) !== -1 ? listenSelect.value : (CONFIG.DEFAULT_INPUT || "auto");
  try {
    if (STORAGE.INPUT) localStorage.setItem(STORAGE.INPUT, selectedLang);
  } catch (err) {}
  if (isRunning) {
    stopSession().then(function () {
      startSession();
    });
  }
}

/**
 * ABC dropdown (Off / Local / AI). Saves the choice and re-renders the ABC
 * sub-line on every existing block. AI does not re-ask old blocks (quota); they show
 * an AI result only if one arrived earlier, else the local one.
 */
function onAbcChange() {
  abcMode = ABC_MODES.indexOf(abcSelect.value) !== -1 ? abcSelect.value : "local";
  try {
    localStorage.setItem(STORAGE.ABC_MODE, abcMode);
  } catch (err) {}
  renderAllAbc(false);
}

/**
 * Output language changed. Windows that close from now on use this; old blocks stay.
 */
function onTranslateChange() {
  translateTarget = translateSelect.value;
  try {
    if (STORAGE.OUTPUT) localStorage.setItem(STORAGE.OUTPUT, translateTarget);
  } catch (err) {}
}

/**
 * ArrayBuffer → base64 string for Live JSON audio frames.
 * Connects to: sendPcmChunk
 */
function bufferToBase64(buffer) {
  const bytes = new Uint8Array(buffer);
  let binary = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

/**
 * Float32 -1..1 samples → Int16 PCM.
 * Connects to: startSession onaudioprocess → enqueuePcm
 */
function floatToPcm16(float32) {
  const out = new Int16Array(float32.length);
  for (let i = 0; i < float32.length; i++) {
    let s = float32[i];
    if (s > 1) s = 1;
    if (s < -1) s = -1;
    out[i] = s < 0 ? s * 0x8000 : s * 0x7fff;
  }
  return out;
}

/**
 * Linear resample to 16 kHz for Transcribe Live.
 * Connects to: startSession onaudioprocess
 */
function resampleTo16k(input, fromRate) {
  if (fromRate === TARGET_SAMPLE_RATE) return input;
  const ratio = fromRate / TARGET_SAMPLE_RATE;
  const newLen = Math.floor(input.length / ratio);
  const out = new Float32Array(newLen);
  for (let i = 0; i < newLen; i++) {
    const src = i * ratio;
    const i0 = Math.floor(src);
    const i1 = Math.min(i0 + 1, input.length - 1);
    const frac = src - i0;
    out[i] = input[i0] * (1 - frac) + input[i1] * frac;
  }
  return out;
}

/**
 * Buffer PCM until PCM_CHUNK_SAMPLES, then sendPcmChunk.
 * Uses pcmLeftover for the remainder.
 */
function enqueuePcm(samples) {
  const merged = new Int16Array(pcmLeftover.length + samples.length);
  merged.set(pcmLeftover, 0);
  merged.set(samples, pcmLeftover.length);
  let offset = 0;
  while (offset + PCM_CHUNK_SAMPLES <= merged.length) {
    sendPcmChunk(merged.subarray(offset, offset + PCM_CHUNK_SAMPLES));
    offset += PCM_CHUNK_SAMPLES;
  }
  pcmLeftover = merged.slice(offset);
}

/**
 * One ~100 ms PCM frame on the Transcribe WebSocket.
 * Requires sessionReady (set only by the server's setupComplete); frames
 * before that are dropped, never sent into an unready session.
 */
function sendPcmChunk(pcmChunk) {
  if (!socket || socket.readyState !== WebSocket.OPEN || !sessionReady) return;
  const b64 = bufferToBase64(pcmChunk.buffer);
  socket.send(
    JSON.stringify({
      realtimeInput: {
        audio: { data: b64, mimeType: AUDIO.MIME_TYPE },
      },
    })
  );
}

/**
 * Tell the server the mic stream ended. Called from stopSession().
 */
function sendAudioStreamEnd() {
  if (!socket || socket.readyState !== WebSocket.OPEN) return;
  socket.send(JSON.stringify({ realtimeInput: { audioStreamEnd: true } }));
}

/**
 * Input language name for the AI ABC prompt.
 */
function inputLangName(code) {
  const hit = (CONFIG.INPUT_LANGUAGES || []).filter(function (l) {
    return l.code === code;
  })[0];
  return code && code !== "auto" && hit ? hit.label : TEXT.autoSourceName;
}

/* ---------- ABC = AI (kept separate so AI mode can be removed later) ----------
 * The AI romanization rides in the window's single request (no extra call).
 * To drop AI mode: remove this section, the wantAi branches in finishBlock()
 * and translateWindow(), and the "ai" option in the HTML / ABC_MODES.
 */

/**
 * Pull a JSON object out of a model reply (maybe in ``` fences).
 */
function parseAiJson(textOut) {
  const raw = String(textOut || "").trim();
  const a = raw.indexOf("{");
  const b = raw.lastIndexOf("}");
  if (a === -1 || b <= a) return null;
  try {
    return JSON.parse(raw.slice(a, b + 1));
  } catch (err) {
    return null;
  }
}

/**
 * Prompt for one window in AI mode: the window's lines as a JSON array;
 * the reply carries one romanized string per line (+ the translation).
 */
function aiWindowPrompt(blk, wantTrans, langName) {
  return fmtText(wantTrans ? TEXT.aiRomanBothPrompt : TEXT.aiRomanOnlyPrompt, {
    src: inputLangName(blk.lines[0] && blk.lines[0].lang),
    lang: langName,
    lines: JSON.stringify(
      blk.lines.map(function (l) {
        return l.source;
      })
    ),
  });
}

/**
 * Apply an AI reply {roman: [..per line..], translation} to a block.
 * Lines without a usable AI roman keep the local one.
 * Returns { roman: true if any line got one, trans: translation or "" }.
 */
function applyAiWindowReply(blk, textOut) {
  const parsed = parseAiJson(textOut);
  if (!parsed) return { roman: false, trans: "" };
  let romans = parsed.roman;
  if (typeof romans === "string") romans = blk.lines.length === 1 ? [romans] : romans.split(/\n/);
  let any = false;
  if (Array.isArray(romans)) {
    blk.lines.forEach(function (line, i) {
      const r = typeof romans[i] === "string" ? romans[i].trim() : "";
      if (!r || !line.indic) return;
      line.aiRoman = r;
      any = true;
      renderAbc(line);
    });
  }
  const trans = typeof parsed.translation === "string" ? parsed.translation.trim() : "";
  return { roman: any, trans: trans };
}

/* ---------- end ABC = AI ---------- */

/**
 * ONE chat request for one closed window, holding only that window's lines
 * (no earlier blocks as context). wantTrans = Output is on (fills the block's
 * translation line); wantAi = ABC is AI and a line has Indic script (the same
 * request returns JSON with the romanized lines).
 * Model fallback: if a model errors, returns nothing, or is at its RPM/RPD
 * cap, the next On model (pickChatModel skipIds) is tried. If none work, the
 * translation line shows a short note and ABC keeps the local romanization.
 */
async function translateWindow(blk, wantTrans, wantAi) {
  if (!blk || !blk.lines.length) return;
  if (!wantTrans && !wantAi) return;
  const text = blk.lines
    .map(function (l) {
      return l.source;
    })
    .join("\n");
  let viaRelay = sessionSource === "relay";
  let googleKey = viaRelay ? "" : getApiKey() || (CONFIG.KEYS && CONFIG.KEYS.google) || "";
  /* Errors go to Settings, not onto the caption block (v0.24). */
  function note(msg) {
    setSettingsNote(msg, "bad");
    if (wantTrans && blk.pending) setBlockTranslation(blk, "", true);
  }
  if (!viaRelay && !googleKey) {
    /* v0.27: saved My API key but no key → MOAB relay for this page session. */
    if (translateSource === "key" && !translateFellBack) {
      viaRelay = true;
      sessionSource = "relay";
      translateFellBack = true;
      setSettingsNote(TEXT.keyFallback, "bad");
      logSessionEvent(TEXT.keyFallback);
    } else {
      note(TEXT.translateNoKey);
      return;
    }
  }
  const langName = outputLangName(translateTarget);
  /* v0.29: tell the model the spoken language (same name as the AI romanization
     prompts; the Auto hint when Spoken language is Auto) */
  const plainPrompt = fmtText(TEXT.translatePrompt, {
    src: inputLangName(blk.lang || (blk.lines[0] || {}).lang),
    lang: langName,
    text: text,
  });
  let prompt = wantAi ? aiWindowPrompt(blk, wantTrans, langName) : plainPrompt;
  const tried = [];
  let lastError = "";
  for (;;) {
    let model = pickChatModel(tried);
    while (model && model.provider !== "google") {
      tried.push(model.id);
      model = pickChatModel(tried);
    }
    if (!model) break;
    tried.push(model.id);
    modelHits.push({ id: model.id, t: Date.now() });
    bumpRpd(model.id);
    try {
      const body = { contents: [{ parts: [{ text: prompt }] }] };
      if (wantAi) body.generationConfig = { responseMimeType: "application/json" };
      const res = await fetch(chatUrl(sessionSource, model.id, googleKey), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      if (viaRelay && (res.status === 502 || res.status === 503 || res.status === 504 || res.status === 403)) {
        /* relay down / off / no key: retry this model on the API key if we have one */
        lastError = res.status === 403 ? TEXT.relayOrigin : TEXT.relayDown;
        const fallbackKey = getApiKey() || (CONFIG.KEYS && CONFIG.KEYS.google) || "";
        if (fallbackKey && translateSource === "relay" && !translateFellBack) {
          viaRelay = false;
          googleKey = fallbackKey;
          sessionSource = "key";
          translateFellBack = true;
          tried.pop();
          setSettingsNote(TEXT.relayFallback, "bad");
          logSessionEvent(TEXT.relayFallback);
          continue;
        }
        break;
      }
      if (
        !viaRelay &&
        translateSource === "key" &&
        !translateFellBack &&
        (res.status === 401 || res.status === 403 || res.status === 429 || res.status >= 500)
      ) {
        /* v0.27: key call failed (auth, quota/429, server) → MOAB relay, this page session */
        lastError = TEXT.keyFallback;
        viaRelay = true;
        googleKey = "";
        sessionSource = "relay";
        translateFellBack = true;
        tried.pop();
        setSettingsNote(TEXT.keyFallback, "bad");
        logSessionEvent(TEXT.keyFallback);
        continue;
      }
      /* v0.28: streamed reply. Plain Translation shows text as it arrives; the
         AI Romanization JSON is only used once the whole reply is in. */
      const reply = await readChatReply(
        res,
        !wantAi && wantTrans
          ? function (soFar) {
              blk.outBox.classList.remove("pending");
              blk.outBox.value = soFar;
              fitTextarea(blk.outBox);
            }
          : null
      );
      const textOut = reply.text;
      if (!textOut) {
        lastError = reply.error || TEXT.translateFailedShort;
        continue;
      }
      if (!wantAi) {
        setBlockTranslation(blk, textOut.trim(), false);
        return;
      }
      const got = applyAiWindowReply(blk, textOut);
      if (!got.roman && !(wantTrans && got.trans)) {
        lastError = TEXT.translateFailedShort;
        continue;
      }
      if (wantTrans) {
        if (got.trans) {
          setBlockTranslation(blk, got.trans, false);
        } else {
          /* AI gave roman only: translate with the plain prompt next round */
          wantAi = false;
          prompt = plainPrompt;
          continue;
        }
      }
      return;
    } catch (err) {
      lastError = TEXT.translateFailed;
      if (!viaRelay && translateSource === "key" && !translateFellBack) {
        /* v0.27: network error on the key call → MOAB relay, this page session */
        viaRelay = true;
        googleKey = "";
        sessionSource = "relay";
        translateFellBack = true;
        tried.pop();
        setSettingsNote(TEXT.keyFallback, "bad");
        logSessionEvent(TEXT.keyFallback);
      }
    }
  }
  if (lastError) setSettingsNote(lastError, "bad");
  else setSettingsNote(TEXT.rpmCap, "bad");
  if (wantTrans && blk.pending) setBlockTranslation(blk, "", true);
}

/**
 * Parse one Transcribe Live JSON object.
 * setupComplete → onSetupComplete (audio may flow)
 * sessionResumptionUpdate → keep the handle; goAway → renew the session
 * interim text → onInterimTranscript (live row; early commit of the interim
 * after SPLIT_SECONDS or LINE_MAX_WORDS new words)
 * final text → onFinalTranscript (ends the segment; does not rewrite the
 * card if an interim was shown; fills the card from the final only when no
 * interim arrived)
 * lastTextAt feeds the window's pause check (windowTick)
 * Connects to: onSocketMessage
 */
function handleServerMessage(msg) {
  if (msg.sessionResumptionUpdate) onResumptionUpdate(msg.sessionResumptionUpdate);
  if (msg.goAway) {
    onGoAway(msg.goAway);
    return;
  }
  if (msg.setupComplete) {
    onSetupComplete();
    return;
  }
  if (msg.error) {
    setStatus(msg.error.message || JSON.stringify(msg.error), "bad");
    return;
  }
  const content = msg.serverContent;
  if (!content) return;
  if (content.interimInputTranscription && content.interimInputTranscription.text) {
    onInterimTranscript(content.interimInputTranscription.text);
  }
  if (content.inputTranscription && content.inputTranscription.text) {
    onFinalTranscript(content.inputTranscription.text);
  }
}

/**
 * WebSocket onmessage: Blob/text → JSON → handleServerMessage.
 */
async function parseSocketData(event) {
  let raw = event.data;
  if (raw instanceof Blob) raw = await raw.text();
  try {
    return JSON.parse(raw);
  } catch (err) {
    return null;
  }
}

async function onSocketMessage(event) {
  const parsed = await parseSocketData(event);
  if (parsed) handleServerMessage(parsed);
}

/**
 * Input socket always uses Transcribe Live — not Live Translate.
 */
function sendSetup(target) {
  const ws = target || socket;
  const setup = {
    model: "models/" + CONFIG.TRANSCRIBE_MODEL,
    generationConfig: { responseModalities: ["TEXT"] },
    inputAudioTranscription: {
      languageCodes: selectedLang === "auto" ? [] : [selectedLang],
      customVocabulary: CUSTOM_VOCAB,
      mode: CONFIG.TRANSCRIBE_MODE,
    },
  };
  /* Live session resumption: {} asks for handles, {handle} resumes */
  const usedResumption = resumeEnabled;
  const usedHandle = resumeEnabled && !!resumeHandle;
  if (!target) {
    setupUsedResumption = usedResumption;
    setupUsedHandle = usedHandle;
  }
  if (resumeEnabled) setup.sessionResumption = resumeHandle ? { handle: resumeHandle } : {};
  if (CONFIG.CONTEXT_COMPRESSION) {
    setup.contextWindowCompression = CONFIG.CONTEXT_COMPRESSION_CONFIG || { slidingWindow: {} };
  }
  ws.send(JSON.stringify({ setup: setup }));
  return { usedResumption: usedResumption, usedHandle: usedHandle };
}

/**
 * Mic + AudioContext + Transcribe Live socket (user Start / auto start).
 * Connects to: startMeter, ensureAudioGraph, openSocket
 */
async function startSession(opts) {
  if (wantRunning) return;
  /* promptKey is only set from the Start button, never from AUTO_START
     on page load, so the app opens on the captions screen with panels closed. */
  startPrompted = !!(opts && opts.promptKey);
  const tok = ++startToken;
  /* v0.28: no relay health check. Pick the source, open the socket at once and
     let the mic permission / getUserMedia run in parallel. Audio flows only
     when both are ready (frames before setupComplete are dropped, and the
     audio graph is built only after the mic is granted). */
  transcribeFellBack = false;
  const pick = pickTranscribeStart();
  sessionTranscribe = pick.source;
  if (pick.fallback) transcribeFellBack = true;
  if (pick.note) {
    setSettingsNote(pick.note, "bad");
    logSessionEvent(pick.note);
  } else {
    setSettingsNote("");
  }
  wantRunning = true;
  reconnectTries = 0;
  relayEverReady = false;
  relayFails = 0;
  reconnecting = false;
  preSetupFailures = 0;
  pcmLeftover = new Int16Array(0);
  /* first window starts with the session (unless one already has lines) */
  if (!currentBlock) winStart = nowMs();
  setToggleUi(true);
  if (ledEl) ledEl.className = "wait";
  setStatus(TEXT.connecting);
  openSocket();
  try {
    if (!meterStream) await startMeter();
    mediaStream = meterStream;
    if (!mediaStream) throw new Error("no mic");
  } catch (err) {
    if (tok !== startToken) return; /* Stop (or a give-up) already tore it down */
    abandonSocket();
    setStatus(TEXT.micDenied, "bad");
    wantRunning = false;
    setToggleUi(false);
    if (startPrompted) setSettingsOpen(true);
    return;
  }
  if (tok !== startToken || !wantRunning) return; /* Stop pressed while the mic prompt was open */
  ensureAudioGraph();
  /* the socket may have finished its setup before the mic was ready */
  if (sessionReady) markListening();
}

/**
 * Audio graph mic → gain (MIC_GAIN) → ScriptProcessor → 16 kHz PCM (kept across
 * reconnects; built once per Start). Resumes the context if the browser suspended it.
 */
function ensureAudioGraph() {
  if (!audioContext) {
    audioContext = new AudioContext();
    sourceNode = audioContext.createMediaStreamSource(mediaStream);
    sessionGainNode = audioContext.createGain();
    sessionGainNode.gain.value = micGain;
    processorNode = audioContext.createScriptProcessor(AUDIO.PROCESSOR_BUFFER, 1, 1);
    silentGain = audioContext.createGain();
    silentGain.gain.value = 0;
    processorNode.onaudioprocess = function (ev) {
      const input = ev.inputBuffer.getChannelData(0);
      const resampled = resampleTo16k(input, audioContext.sampleRate);
      setMicLevel(resampled);
      enqueuePcm(floatToPcm16(resampled));
    };
    sourceNode.connect(sessionGainNode);
    sessionGainNode.connect(processorNode);
    processorNode.connect(silentGain);
    silentGain.connect(audioContext.destination);
  }
  resumeAudioContexts();
}

/**
 * Open one Live socket and send setup. Audio waits for setupComplete; if it
 * does not come within AUDIO.SETUP_TIMEOUT_MS the connect counts as failed.
 * Events from older sockets are ignored (socketGen).
 */
function openSocket() {
  clearTimeout(reconnectTimer);
  reconnectTimer = 0;
  abandonStandby();
  if (!wantRunning) return;
  const apiKey = getApiKey();
  if (sessionTranscribe !== "relay" && !apiKey && !transcribeFellBack && transcribeSource === "key") {
    /* v0.27: key gone mid-session (e.g. cleared) → MOAB relay */
    switchSessionToRelay();
  } else if (sessionTranscribe !== "relay" && !apiKey) {
    wantRunning = false;
    setToggleUi(false);
    if (startPrompted) {
      openKeyPanel();
      setSettingsNote(TEXT.addKeyFirst, "bad");
    }
    return;
  }
  const gen = ++socketGen;
  sessionReady = false;
  pcmLeftover = new Int16Array(0);
  const ws = new WebSocket(liveWsUrl(sessionTranscribe, apiKey));
  socket = ws;
  /* v0.28: with no relay health check, a relay that never answers the socket
     must still fail over: no open within RELAY_CONNECT_TIMEOUT_MS counts as a
     failed first connect (same path as a close before setupComplete). */
  clearTimeout(connectTimer);
  connectTimer = 0;
  if (sessionTranscribe === "relay") {
    connectTimer = setTimeout(function () {
      if (gen !== socketGen) return;
      setStatus(TEXT.connectionError, "bad");
      abandonSocket();
      handleDisconnect({ preSetup: true, reason: "connect timeout" });
    }, Number(CONFIG.RELAY_CONNECT_TIMEOUT_MS) || 6000);
  }
  ws.onopen = function () {
    if (gen !== socketGen) return;
    clearTimeout(connectTimer);
    sendSetup();
    setStatus(TEXT.connected);
    clearTimeout(setupTimer);
    setupTimer = setTimeout(function () {
      if (gen !== socketGen || sessionReady) return;
      setStatus(TEXT.setupTimeout, "bad");
      abandonSocket();
      handleDisconnect({ preSetup: true, reason: "setup timeout" });
    }, AUDIO.SETUP_TIMEOUT_MS || 5000);
  };
  attachLiveHandlers(ws, gen);
}

/**
 * message / error / close handlers of the live socket for generation gen
 * (used by openSocket and by the GoAway handover). Older sockets are ignored.
 */
function attachLiveHandlers(ws, gen) {
  ws.onmessage = function (ev) {
    if (gen !== socketGen) return;
    onSocketMessage(ev);
  };
  ws.onerror = function () {
    if (gen !== socketGen) return;
    setStatus(TEXT.connectionError, "bad");
  };
  ws.onclose = function (ev) {
    if (gen !== socketGen) return;
    const wasReady = sessionReady;
    socket = null;
    sessionReady = false;
    clearTimeout(connectTimer);
    clearTimeout(setupTimer);
    handleDisconnect({
      preSetup: !wasReady,
      code: ev && ev.code,
      reason: (ev && ev.reason) || "closed" + (ev && ev.code ? " " + ev.code : ""),
    });
  };
}

/**
 * Detach the current socket (its events are ignored from now on) and close it.
 */
function abandonSocket() {
  abandonStandby();
  const ws = socket;
  socketGen++;
  socket = null;
  sessionReady = false;
  clearTimeout(connectTimer);
  clearTimeout(setupTimer);
  if (ws) {
    try {
      ws.close();
    } catch (err) {}
  }
}

/**
 * Server setupComplete: the session is ready, audio may flow.
 */
function onSetupComplete() {
  sessionReady = true;
  clearTimeout(setupTimer);
  if (reconnecting) {
    logSessionEvent(setupUsedHandle ? TEXT.logResumed : TEXT.logReconnected);
    if (liveNoteEl) liveNoteEl.textContent = TEXT.reconnected;
  }
  reconnecting = false;
  reconnectTries = 0;
  preSetupFailures = 0;
  relayFails = 0;
  relayEverReady = true;
  noteReconnect = "";
  renderSessionNote();
  /* v0.28: the socket can be ready before the mic is; then wait for the mic */
  if (processorNode) markListening();
}

/** Socket ready and mic graph running: green LED, "Listening". */
function markListening() {
  if (wantRunning && ledEl) ledEl.className = "on";
  setStatus(TEXT.listening, "ok");
}

/**
 * sessionResumptionUpdate: keep the newest resumable handle.
 */
function onResumptionUpdate(upd) {
  if (!upd) return;
  if (upd.resumable === false) return;
  if (upd.newHandle) resumeHandle = String(upd.newHandle);
}

/**
 * GoAway: the server will drop this connection soon. v0.28: open a second
 * socket (same source, newest resumption handle), wait for ITS setupComplete,
 * then swap. The old socket keeps carrying the audio frames until the swap, so
 * no frame is lost or delayed. If the second socket cannot be set up, or there
 * is no ready socket to hand over from, the earlier behaviour applies: tear
 * down and reconnect at once.
 */
function onGoAway() {
  if (!wantRunning) return;
  if (standby) return; /* a handover is already running */
  logSessionEvent(TEXT.logGoAway);
  const apiKey = getApiKey();
  const canHandOver =
    socket && socket.readyState === WebSocket.OPEN && sessionReady && (sessionTranscribe === "relay" || apiKey);
  if (!canHandOver) {
    goAwayTeardown();
    return;
  }
  const ws = new WebSocket(liveWsUrl(sessionTranscribe, apiKey));
  const sb = { ws: ws, dead: false, swapped: false, timer: 0, gen: 0, usedResumption: false, usedHandle: false };
  standby = sb;
  sb.timer = setTimeout(function () {
    if (sb.dead) return;
    handoverFailed(sb);
  }, AUDIO.SETUP_TIMEOUT_MS || 5000);
  ws.onopen = function () {
    if (sb.dead) return;
    const used = sendSetup(ws);
    sb.usedResumption = used.usedResumption;
    sb.usedHandle = used.usedHandle;
  };
  ws.onmessage = async function (ev) {
    if (sb.dead) return;
    const parsed = await parseSocketData(ev);
    if (!parsed || sb.dead) return;
    if (sb.swapped) {
      /* a message that was still being parsed when the swap happened */
      if (sb.gen === socketGen) handleServerMessage(parsed);
      return;
    }
    if (parsed.setupComplete) swapToStandby(sb);
  };
  ws.onerror = function () {
    /* the close event follows; nothing to do here */
  };
  ws.onclose = function () {
    if (sb.dead || sb.swapped) return;
    handoverFailed(sb);
  };
}

/** The earlier GoAway behaviour: drop the socket and reconnect at once. */
function goAwayTeardown() {
  noteReconnect = TEXT.renewing || "";
  renderSessionNote();
  setStatus(TEXT.renewing);
  abandonSocket();
  handleDisconnect({ preSetup: false, immediate: true, reason: "goAway" });
}

/** Discard the second socket (no-op when there is none). */
function abandonStandby() {
  const sb = standby;
  standby = null;
  if (!sb) return;
  sb.dead = true;
  clearTimeout(sb.timer);
  try {
    sb.ws.close();
  } catch (err) {}
}

/** The second socket failed before it was ready: fall back to teardown + reconnect. */
function handoverFailed(sb) {
  if (standby !== sb) return;
  abandonStandby();
  if (!wantRunning) return;
  goAwayTeardown();
}

/**
 * The second socket sent setupComplete: it becomes THE socket. Frames go to
 * it from the next 100 ms chunk on (the PCM leftover is kept, nothing is
 * resampled or dropped); the old socket is detached and closed.
 */
function swapToStandby(sb) {
  if (standby !== sb || !wantRunning) return;
  standby = null;
  clearTimeout(sb.timer);
  sb.swapped = true;
  const old = socket;
  const gen = ++socketGen; /* events of the old socket are ignored from here */
  sb.gen = gen;
  socket = sb.ws;
  sessionReady = true;
  attachLiveHandlers(sb.ws, gen);
  setupUsedResumption = sb.usedResumption;
  setupUsedHandle = sb.usedHandle;
  clearTimeout(connectTimer);
  clearTimeout(setupTimer);
  /* a new session starts new utterances */
  if (interimTextEl) interimTextEl.textContent = "";
  endSegmentTracking();
  logSessionEvent(sb.usedHandle ? TEXT.logResumed : TEXT.logReconnected);
  reconnecting = false;
  reconnectTries = 0;
  preSetupFailures = 0;
  relayFails = 0;
  relayEverReady = true;
  noteReconnect = "";
  renderSessionNote();
  if (old) {
    try {
      old.close();
    } catch (err) {}
  }
}

/**
 * The socket is gone (close, error, setup timeout, GoAway). The open caption
 * window stays open; only the unfinished interim is dropped (a new session
 * starts new utterances). Reconnects unless the user pressed Stop.
 * A failed setup that used a resumption handle retries fresh; a clear
 * rejection of sessionResumption switches it off for this page load.
 */
function handleDisconnect(info) {
  abandonStandby();
  if (interimTextEl) interimTextEl.textContent = "";
  /* Reconnect starts new utterances: drop an unfinished live interim. */
  endSegmentTracking();
  if (!wantRunning) {
    setToggleUi(false);
    setStatus(TEXT.stoppedServer);
    return;
  }
  const act = relayFailAction(info);
  if (act === "fallback") {
    switchSessionToKey();
    scheduleReconnect(0, info.reason);
    return;
  }
  if (act === "fallback-relay") {
    switchSessionToRelay();
    scheduleReconnect(0, info.reason);
    return;
  }
  if (act === "giveup") {
    giveUpRelay();
    return;
  }
  if (info.preSetup && setupUsedResumption) {
    if (setupUsedHandle) {
      resumeHandle = "";
    } else {
      preSetupFailures++;
      const why = String(info.reason || "");
      if (/resum|unknown name|invalid/i.test(why) || info.code === 1007 || preSetupFailures >= 2) {
        resumeEnabled = false;
      }
    }
  }
  scheduleReconnect(info.immediate ? 0 : null, info.reason);
}

/**
 * Reconnect after a backoff (RECONNECT_BASE_MS doubling to RECONNECT_MAX_MS),
 * at most RECONNECT_MAX_TRIES in a row. delay 0 = at once (GoAway, not counted).
 */
function scheduleReconnect(delay, reason) {
  clearTimeout(reconnectTimer);
  reconnecting = true;
  if (ledEl) ledEl.className = "wait";
  if (delay === 0) {
    reconnectTimer = setTimeout(openSocket, 0);
    return;
  }
  reconnectTries++;
  const maxTries = Number(CONFIG.RECONNECT_MAX_TRIES) || 20;
  if (reconnectTries > maxTries) {
    wantRunning = false;
    reconnecting = false;
    noteReconnect = "";
    renderSessionNote();
    setToggleUi(false);
    setStatus(TEXT.reconnectGaveUp, "bad");
    if (ledEl) ledEl.className = "";
    logSessionEvent(TEXT.logGaveUp);
    return;
  }
  const base = Number(CONFIG.RECONNECT_BASE_MS) || 1000;
  const max = Number(CONFIG.RECONNECT_MAX_MS) || 15000;
  const wait = delay == null ? Math.min(max, base * Math.pow(2, reconnectTries - 1)) : delay;
  noteReconnect = fmtText(TEXT.reconnecting, { n: reconnectTries });
  renderSessionNote();
  setSettingsNote(noteReconnect, "bad");
  logSessionEvent(fmtText(TEXT.logReconnect, { n: reconnectTries, why: reason || "" }));
  reconnectTimer = setTimeout(openSocket, wait);
}

/**
 * One short event entry in the hour log ("<stamp>\n# <text>\n\n").
 */
function logSessionEvent(text) {
  if (!CONFIG.LOG_SESSION_EVENTS || !text) return;
  const p = istNow();
  const key = hourKeyFromParts(p);
  const body =
    (localStorage.getItem(key) || "") + stampFromParts(p) + "\n" + (CONFIG.LOG_EVENT_PREFIX || "") + text + "\n\n";
  try {
    localStorage.setItem(key, body);
  } catch (err) {
    return;
  }
  renderLogList();
}

/**
 * User Stop (or Input change): cancel any pending reconnect, tear down mic
 * graph and socket. Meter stays on.
 */
async function stopSession() {
  wantRunning = false;
  startToken++;
  noteSource = "";
  reconnecting = false;
  clearTimeout(reconnectTimer);
  reconnectTimer = 0;
  clearTimeout(connectTimer);
  clearTimeout(setupTimer);
  abandonStandby();
  sendAudioStreamEnd();
  /* ignore events of the socket being closed */
  socketGen++;
  sessionReady = false;
  resumeHandle = "";
  noteReconnect = "";
  renderSessionNote();
  if (processorNode) {
    processorNode.disconnect();
    processorNode = null;
  }
  if (sourceNode) {
    sourceNode.disconnect();
    sourceNode = null;
  }
  if (silentGain) {
    silentGain.disconnect();
    silentGain = null;
  }
  if (sessionGainNode) {
    sessionGainNode.disconnect();
    sessionGainNode = null;
  }
  if (audioContext) {
    const ctx = audioContext;
    audioContext = null;
    try {
      await ctx.close();
    } catch (err) {}
  }
  /* Keep meterStream running so the bar still moves after Stop */
  mediaStream = null;
  if (socket) {
    try {
      socket.close();
    } catch (err) {
      /* ignore */
    }
    socket = null;
  }
  setToggleUi(false);
  setStatus(TEXT.stopped);
  /* close the open window now so its last live-row lines still get onto the
     card and (if Output is on) to the Translation engine */
  closeWindow(nowMs(), false);
  endSegmentTracking();
}

/**
 * Start/Stop button. Toggles startSession / stopSession.
 */
function onToggleClick() {
  if (isRunning) stopSession();
  else startSession({ promptKey: true });
}

/**
 * Parse csv/text lines into CUSTOM_VOCAB (first column).
 * Connects to: loadVocabCsv
 */
function addVocabLines(text) {
  if (!text) return;
  text.split(/\r?\n/).forEach(function (line) {
    const w = line.split(",")[0].trim();
    if (!w || w.charAt(0) === "#") return;
    if (CUSTOM_VOCAB.indexOf(w) === -1) CUSTOM_VOCAB.push(w);
  });
}

/**
 * Fetch CONFIG.VOCAB_FILES and merge names into CUSTOM_VOCAB for sendSetup().
 */
function loadVocabCsv() {
  const files = CONFIG.VOCAB_FILES || [];
  files.forEach(function (file) {
    fetch(file)
      .then(function (res) {
        return res.ok ? res.text() : "";
      })
      .then(addVocabLines)
      .catch(function () {});
  });
}

/**
 * Fetch CONFIG.ROMAN_WORD_FILES (roman_xx.csv) into CFN_ROMAN, then
 * recompute the ABC lines made before the lists arrived.
 */
function loadRomanWords() {
  if (!window.CFN_ROMAN) return;
  const files = CONFIG.ROMAN_WORD_FILES || {};
  Object.keys(files).forEach(function (lang) {
    fetch(files[lang])
      .then(function (res) {
        return res.ok ? res.text() : "";
      })
      .then(function (text) {
        if (text && window.CFN_ROMAN.addWords(lang, text)) renderAllAbc(true);
      })
      .catch(function () {});
  });
}

function exportTestApi() {
  globalThis.CFN_TEST_API = {
    /* v0.28 (tests only): one PCM frame / readiness / handover state */
    sendPcm: sendPcmChunk,
    stopSession: stopSession,
    isReady: function () {
      return sessionReady;
    },
    hasStandby: function () {
      return !!standby;
    },
    handleServerMessage: handleServerMessage,
    closeWindow: closeWindow,
    windowTick: windowTick,
    flushInterimToCard: flushInterimToCard,
    setNow: function (ms) {
      nowOverride = ms || 0;
    },
    now: nowMs,
    setWinStart: function (ms) {
      winStart = ms;
    },
    liveText: function () {
      return interimTextEl ? String(interimTextEl.textContent || "") : "";
    },
    /* Newest block is first in the DOM; return chronological card originals. */
    cards: function () {
      const out = [];
      if (!lineList) return out;
      const kids = lineList.children || [];
      for (let i = kids.length - 1; i >= 0; i--) {
        const blk = kids[i].cfn;
        if (blk && blk.text) out.push(blk.text);
      }
      return out;
    },
    /* v0.23 Gain slider (tests only) */
    gain: {
      load: loadMicGain,
      set: setMicGain,
      value: function () {
        return micGain;
      },
    },
    /* v0.23 Gemini source hooks (tests only) */
    source: {
      readSavedTranscribe: readSavedTranscribeSource,
      readSavedTranslate: readSavedTranslateSource,
      readSavedSource: readSavedTranslateSource,
      savedTranscribe: function () {
        return transcribeSource;
      },
      savedTranslate: function () {
        return translateSource;
      },
      saved: function () {
        return translateSource;
      },
      setSavedTranscribe: function (v) {
        transcribeSource = v;
        sessionTranscribe = v;
      },
      setSavedTranslate: function (v) {
        translateSource = v;
        sessionSource = v;
      },
      setSaved: function (v) {
        translateSource = v;
        sessionSource = v;
      },
      sessionTranscribe: function () {
        return sessionTranscribe;
      },
      session: function () {
        return sessionSource;
      },
      setSession: function (o) {
        if ("transcribe" in o) sessionTranscribe = o.transcribe;
        if ("source" in o) sessionSource = o.source;
        if ("wantRunning" in o) wantRunning = o.wantRunning;
        if ("everReady" in o) relayEverReady = o.everReady;
        if ("fails" in o) relayFails = o.fails;
        if ("input" in o) selectedLang = o.input; /* v0.29 (tests only) */
        if ("target" in o) translateTarget = o.target; /* v0.29 (tests only) */
      },
      note: function () {
        return noteSource;
      },
      setRelayUrl: function (v) {
        relayUrlSaved = cleanRelayUrl(v);
      },
      relayBase: relayBase,
      cleanRelayUrl: cleanRelayUrl,
      liveWsUrl: liveWsUrl,
      chatUrl: chatUrl,
      checkRelay: checkRelay,
      pickTranscribeStart: pickTranscribeStart,
      failAction: relayFailAction,
      /* v0.27: fallback bookkeeping (tests only) */
      resetFallbacks: function () {
        transcribeFellBack = false;
        translateFellBack = false;
      },
      resetModelHits: function () {
        modelHits.length = 0;
      },
      fellBack: function () {
        return { transcribe: transcribeFellBack, translate: translateFellBack };
      },
      handleDisconnect: handleDisconnect,
      startSession: startSession,
      onTranscribeChange: onTranscribeChange,
      onSourceChange: onSourceChange,
      /* v0.27: Model / RPD note visibility (tests only) */
      renderModelFieldVisibility: renderModelFieldVisibility,
      saveRelayUrl: saveRelayUrl,
      translateWindow: translateWindow,
      settingsNote: function () {
        return settingsNoteEl ? String(settingsNoteEl.textContent || "") : "";
      },
      settingsNoteHidden: function () {
        return !settingsNoteEl || !!settingsNoteEl.hidden || !String(settingsNoteEl.textContent || "").trim();
      },
      sessionNote: function () {
        return sessionNoteEl ? String(sessionNoteEl.textContent || "") : "";
      },
      settingsOpen: function () {
        return !!(settingsPanel && settingsPanel.classList.contains("open"));
      },
      keyPanelOpen: function () {
        /* Key field is always in Settings → Connection; "open" means Settings is open. */
        return !!(settingsPanel && settingsPanel.classList.contains("open"));
      },
      keyFieldFocused: function () {
        return !!(apiKeyInput && (document.activeElement === apiKeyInput || apiKeyInput._focused));
      },
      fillDeviceSelect: fillDeviceSelect,
      migrateLegacyStorage: migrateLegacyStorage,
    },
    reset: function () {
      if (lineList) lineList.innerHTML = "";
      currentBlock = null;
      blockSeq = 0;
      winStart = nowMs();
      lastTextAt = 0;
      endSegmentTracking();
      if (interimTextEl) interimTextEl.textContent = "";
    },
  };
  fillDeviceSelect();
}

if (globalThis.CFN_TEST) {
  exportTestApi();
} else {
if (gainSlider) {
  gainSlider.min = String(Number(CONFIG.MIC_GAIN_MIN) || 0.5);
  gainSlider.max = String(Number(CONFIG.MIC_GAIN_MAX) || 4);
  gainSlider.value = String(micGain);
  if (TEXT.gainTitle) gainSlider.title = TEXT.gainTitle;
  gainSlider.addEventListener("input", function () {
    setMicGain(gainSlider.value, true);
  });
}
setMicGain(micGain, false);
saveKeyBtn.addEventListener("click", saveKey);
if (transcribeSelect) transcribeSelect.addEventListener("change", onTranscribeChange);
if (sourceSelect) sourceSelect.addEventListener("change", onSourceChange);
if (relaySaveBtn) relaySaveBtn.addEventListener("click", saveRelayUrl);
if (relayResetBtn) relayResetBtn.addEventListener("click", resetRelayUrl);
if (relayCheckBtn) relayCheckBtn.addEventListener("click", onRelayCheck);
clearKeyBtn.addEventListener("click", clearKey);
if (keyToggleBtn) keyToggleBtn.addEventListener("click", openKeyPanel);
if (settingsBtn) {
  settingsBtn.addEventListener("click", function (ev) {
    ev.stopPropagation();
    toggleSettingsPanel();
  });
}
syncSettingsSlot();
window.addEventListener("resize", syncSettingsSlot);
document.addEventListener("click", function (ev) {
  if (!settingsPanel || !settingsPanel.classList.contains("open")) return;
  const t = ev.target;
  if (settingsPanel.contains(t)) return;
  if (settingsBtn && (t === settingsBtn || settingsBtn.contains(t))) return;
  if (aboutModal && (t === aboutModal || aboutModal.contains(t))) return;
  setSettingsOpen(false);
});
document.addEventListener("keydown", function (ev) {
  if (ev.key !== "Escape") return;
  if (aboutModal && aboutModal.classList.contains("open")) {
    setAboutOpen(false);
    return;
  }
  setSettingsOpen(false);
});
if (aboutBtn) {
  aboutBtn.addEventListener("click", function () {
    setAboutOpen(true);
  });
}
if (aboutCloseBtn) {
  aboutCloseBtn.addEventListener("click", function () {
    setAboutOpen(false);
  });
}
if (aboutModal) {
  aboutModal.addEventListener("click", function (ev) {
    if (ev.target === aboutModal) setAboutOpen(false);
  });
}
listenSelect.addEventListener("change", onListenChange);
abcSelect.addEventListener("change", onAbcChange);
translateSelect.addEventListener("change", onTranslateChange);
if (modelSelect) modelSelect.addEventListener("change", onModelChange);
toggleBtn.addEventListener("click", onToggleClick);
copyBtn.addEventListener("click", copyCaptions);
clearTextBtn.addEventListener("click", clearCaptionText);
if (logBtn) logBtn.addEventListener("click", toggleLogPanel);
if (logDownloadAllBtn) logDownloadAllBtn.addEventListener("click", downloadAllAndClear);

migrateLegacyStorage();
fillLanguageSelects();
fillDeviceSelect();
if (abcSelect) abcSelect.value = abcMode;
if (translateSelect) translateSelect.value = translateTarget;
loadSavedKey();
renderKeyPlaceholder();
fillSourceSelects();
loadRomanWords();
loadVocabCsv();
fillModelSelect();
renderRpd();
renderModelFieldVisibility();
renderLogList();
setInterval(tickTee, CONFIG.TEE_CHECK_MS);
setInterval(windowTick, CONFIG.WINDOW_TICK_MS || 100);
startMeter();
if (CONFIG.AUTO_START) startSession();
}
