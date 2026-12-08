/**
 * NEI Caption — nei-caption_config.js
 * Version: 0.29
 * First release: 27 Sep 2026
 * Last edit: 8 Dec 2026
 * Credit: personal project (Karbi Anglong / Assam)
 *
 * Loaded first (before the nei-caption_roman*.js files and nei-caption_logic.js).
 * window.CFN_CONFIG is merged into CONFIG and also read by the romanizer.
 * Edit tunables, languages, storage keys and UI text here; leave the logic file for logic.
 * Never put a real API key in this file (the site is public). Use Settings → Connection,
 * or the shared (restricted) key file ../../../shared/script/api_keys.js (v0.17).
 * v0.23: Gemini source = MOAB relay or My API key.
 * v0.24: Settings grouped; Transcribe via and Translation via are separate (relay or My API key).
 * v0.25: renamed to NEI Caption; localStorage keys use the nc_ prefix.
 * v0.26: Model dropdown lives in Settings → Translation, not Transcribe.
 * v0.27: Model dropdown and RPD note show only when Translation via is My API key.
 * v0.27: DEFAULT_TRANSLATE_SOURCE is "key"; key → relay fallback added.
 * v0.28: Start opens the socket at once (no relay health check), in parallel with the mic prompt; translation streams (SSE); relay connect timeout 6 s; GoAway swaps to a pre-connected second socket (gapless). Audio is untouched.
 * v0.28: RELAY_CONNECT_TIMEOUT_MS added; GoAway hands over to a second socket (gapless).
 * v0.29: the plain translation prompt names the spoken language ({src} = Spoken / Input language, the Auto hint when Auto).
 */
window.CFN_CONFIG = {
  /*
   * Mic (v0.17). MIC_GAIN = software boost (GainNode) before the audio goes to
   * Google and to the level bar, clamped to MIC_GAIN_MIN … MIC_GAIN_MAX. The Gain
   * slider (in Settings since v0.23) changes it live; its value is saved
   * (STORAGE.MIC_GAIN). The mic level meter stays on the top bar.
   * getUserMedia switches: noise suppression off keeps quiet / far voices,
   * auto gain on lets the browser level the mic, echo cancel as before (on).
   */
  MIC_GAIN: 2.0,
  MIC_GAIN_MIN: 0.5,
  MIC_GAIN_MAX: 4,
  MIC_NOISE_SUPPRESSION: false,
  MIC_AUTO_GAIN: true,
  MIC_ECHO_CANCEL: true,

  /*
   * Shared key (v0.17): window.SITES_KEYS.GEMINI from ../../../shared/script/api_keys.js
   * (optional file). Order: key saved in this browser → shared key (when non-empty
   * and not this placeholder) → ask (Key panel).
   */
  SHARED_KEY_PLACEHOLDER: "PASTE_YOUR_KEY_HERE",

  /*
   * Lines inside a block (v0.15). The window's text is split into one display
   * line per sentence at . ? ! । ॥ (and full-width ？ ！ 。). "." / "?" / "!"
   * split only before a space or the end, so decimals (3.5) stay whole, and
   * not after the abbreviations below. A sentence longer than LINE_MAX_WORDS
   * words (no punctuation) is cut into LINE_MAX_WORDS-word lines.
   * (LINE_MAX_WORDS replaces WORD_SPLIT from v0.14 and earlier.)
   */
  LINE_MAX_WORDS: 15,
  /* Words (lower case, no final dot) whose "." never ends a sentence.
     Single letters (initials such as "J.") never end one either. */
  ABBREVIATIONS: ["mr", "mrs", "ms", "dr", "prof", "sr", "jr", "st", "vs", "e.g", "i.e", "approx", "govt", "dept"],
  /*
   * Stale partial: an interim transcript is committed into the window after
   * SPLIT_SECONDS, or once it has LINE_MAX_WORDS new words. A later interim
   * of the same segment replaces / extends that text (no duplicates). The
   * server's final does not rewrite the card (C-R3). Tied to WINDOW_SEC.
   */
  SPLIT_SECONDS: 5,

  /*
   * Time-windowed blocks. Every line finalised during one window goes into
   * that window's block, and the window gets ONE chat request (only its own
   * text, no earlier blocks). Empty windows send nothing and draw nothing.
   * v0.15: set here only (no top-bar field; the old window-sec key is ignored).
   */
  WINDOW_SEC: 5,
  /*
   * When WINDOW_SEC is up:
   *   window text ends at a sentence end → close now;
   *   else wait for a sentence end or a pause (no interim pending and no new
   *   text for WINDOW_PAUSE_GAP_MS), at most WINDOW_MAX_EXTRA_SEC more;
   *   at that hard close the unfinished last sentence (text after the last
   *   sentence end) moves into the next window. If the whole window is one
   *   unfinished sentence it is translated anyway.
   */
  WINDOW_PAUSE_GAP_MS: 600,
  WINDOW_MAX_EXTRA_SEC: 1.25,
  /* How often (ms) the window clock is checked */
  WINDOW_TICK_MS: 100,
  /* Block accent colours (left border + faint tint), cycled block by block.
     Pick colours that read well on the dark theme. */
  BLOCK_COLORS: ["#3d8bfd", "#3dd68c", "#f5a524", "#c77dff", "#ff7a90", "#2ec4d6"],
  /* Background tint strength of a block (0 = none, 1 = solid accent) */
  BLOCK_TINT_ALPHA: 0.08,
  /* Call startSession() on load if a key is saved. Never opens the Key panel on load. */
  AUTO_START: true,
  /* Append/tee hour log on these clock minutes (0,5,10,...) */
  SAVE_MINUTES: 5,
  /* How often (ms) the tee slot is checked (setInterval tickTee) */
  TEE_CHECK_MS: 15000,
  /*
   * ABC (romanized line under each original line) default mode: "off" | "local" | "ai".
   * local = nei-caption_roman.js (rules + word lists, no network).
   * ai = ask the chat model too (falls back to local). The user's choice is
   * remembered in localStorage (STORAGE.ABC_MODE) and wins over this.
   * Input English: no ABC line at all (any mode), and AI never asks for it.
   */
  ABC_MODE: "local",
  /* Do not play translated audio */
  SPEAKER: false,
  /* sendSetup() Input WebSocket model */
  TRANSCRIBE_MODEL: "gemini-3.5-transcribe-live",
  /*
   * sendSetup() inputAudioTranscription.mode.
   * VERBATIM is word for word with no rewriting, and each input_transcription
   * is a new segment that gets appended once. SMART was cumulative and rewrote
   * speech, which caused the duplicate text.
   */
  /* (before C-R1) TRANSCRIBE_MODE: "SMART", */
  TRANSCRIBE_MODE: "VERBATIM",
  /*
   * Auto reconnect (v0.16). When the Live socket closes or errors while Start
   * is on (Stop not pressed), reconnect after RECONNECT_BASE_MS, doubling each
   * try up to RECONNECT_MAX_MS (1 s, 2 s, 4 s, 8 s, 15 s, 15 s …). Give up after
   * RECONNECT_MAX_TRIES tries in a row; the count resets on every good session.
   * The mic and AudioContext stay alive; the open caption window stays open.
   * A server GoAway (connection ending soon) opens a second socket, waits for its
   * setupComplete and then swaps (v0.28); if that fails it reconnects at once.
   */
  RECONNECT_BASE_MS: 1000,
  RECONNECT_MAX_MS: 15000,
  RECONNECT_MAX_TRIES: 20,
  /*
   * Live API session resumption: setup asks for sessionResumption, the latest
   * handle from sessionResumptionUpdate is sent on reconnect. Google documents
   * it for the Live API in general, not explicitly for the transcribe model, so
   * if a setup with it fails, the handle is dropped (fresh session) and after a
   * clear rejection it is switched off for this page load.
   */
  SESSION_RESUMPTION: true,
  /* contextWindowCompression (slidingWindow). Off: not documented for the
     transcribe model (sessions there are ~10 min anyway). */
  CONTEXT_COMPRESSION: false,
  CONTEXT_COMPRESSION_CONFIG: { slidingWindow: {} },
  /* Write reconnect events into the hour log as "<stamp>\n# <event>" entries */
  LOG_SESSION_EVENTS: true,
  LOG_EVENT_PREFIX: "# ",
  /* Parked Live Translate id (unused while OUTPUT_ENGINE is chat) */
  TRANSLATE_MODEL: "gemini-3.5-live-translate-preview",
  /* chat = translateLine(). live = unused Live Translate path */
  OUTPUT_ENGINE: "chat",
  /* Model dropdown (Settings → Translation) default: "auto" or a MODELS[].id.
     The user's choice is remembered in localStorage (STORAGE.MODEL).
     This is the chat model for Translation and Romanization AI, not the
     Live transcribe model (TRANSCRIBE_MODEL). */
  PINNED_MODEL: "auto",
  /* loadVocabCsv() fetches these into CUSTOM_VOCAB */
  VOCAB_FILES: ["city.csv", "town.csv", "surname.csv", "vocab.csv"],

  /* Local romanizer (ABC line) */
  /* Word lists (native,roman) per language; whole words win over the rules */
  ROMAN_WORD_FILES: {
    hi: "roman_hi.csv",
    ne: "roman_ne.csv",
    as: "roman_as.csv",
    bn: "roman_bn.csv",
  },
  /* Input "auto" (or a script that does not match Input): which rules to use */
  ROMAN_AUTO_DEVANAGARI_LANG: "hi",
  ROMAN_AUTO_BENGALI_SCRIPT_LANG: "as",
  /*
   * Everyday phone-typing style. Final = last letter of a word.
   * Assamese/Bengali set their own long vowels in the beng data file
   * (a / i / u); override per language below with ROMAN_LANG[lang].style.
   */
  ROMAN_STYLE: {
    longA: "aa", longAFinal: "a",   /* naam, mera */
    longI: "ee", longIFinal: "i",   /* jeevan, hindi */
    longU: "oo", longUFinal: "u",   /* joote, tu */
    va: "v",                        /* व: "v" or "w" */
    nasal: "n",                     /* ं ँ ঁ */
    nasalLabial: "m",               /* ं before p/b/m: sambandh */
  },
  /*
   * Per-language overrides on top of nei-caption_roman_deva.js /
   * _beng.js langs (keys: inherent, consonants, initialVowels, style,
   * glideY, diphthong, medialBlockAfterInitial, keepFinalAfterCluster, suffixes).
   */
  ROMAN_LANG: {
    hi: { inherent: "a" },
    ne: { inherent: "a" },
    /* Assamese: inherent "o", word-initial অ → "a" (অসম → axom),
       চ/ছ → "s", স/শ/ষ → "x" */
    as: {
      inherent: "o",
      initialVowels: { "অ": "a" },
      consonants: { "চ": "s", "ছ": "s", "স": "x", "শ": "x", "ষ": "x" },
    },
    /* Bengali: inherent "o", স → "s", শ/ষ → "sh" */
    bn: {
      inherent: "o",
      consonants: { "স": "s", "শ": "sh", "ষ": "sh" },
    },
  },

  /* Endpoints */
  /* Live WebSocket endpoint (transcribe + optional translate); "?key=" is appended */
  WS_BASE:
    "wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContent",
  /* Chat translate REST base; "<model>:generateContent?key=" is appended */
  CHAT_API_BASE: "https://generativelanguage.googleapis.com/v1beta/models/",

  /*
   * Transcribe via / Translation via (v0.24). Each is "key" (My API key, straight
   * to Google) or "relay" (MOAB's Gemini relay; the key stays on the server).
   * Choices are remembered separately. A leftover v0.23 Gemini-source value is
   * migrated to Translation via only; Transcribe via defaults to "key".
   * Relay URL: base only, no key. Live = <base>/ws (http→ws, https→wss);
   * chat = <base>/v1beta/models/<model>:generateContent; health = <base>/health.
   */
  DEFAULT_TRANSCRIBE_SOURCE: "key",
  DEFAULT_TRANSLATE_SOURCE: "key",
  /* Kept as an alias of DEFAULT_TRANSLATE_SOURCE (v0.23 name). */
  DEFAULT_GEMINI_SOURCE: "key",
  DEFAULT_RELAY_URL: "https://debian.tail94ffdb.ts.net/server/relay/gemini",
  /* Health check timeout (transcribe-via-relay Start, Check button, translate fallback) */
  RELAY_HEALTH_TIMEOUT_MS: 4000,
  /* v0.28: a relay Live socket that has not opened within this long counts as a
     failed first connect (replaces the health check before Start) */
  RELAY_CONNECT_TIMEOUT_MS: 6000,
  /* Relay Live socket fails this many times in a row before a saved key takes over
     (1 on the first connect of a session, this many after it was ready). */
  RELAY_RECONNECT_FALLBACK_TRIES: 3,

  /* Audio pipeline */
  AUDIO: {
    /* Target sample rate required by live transcription */
    SAMPLE_RATE: 16000,
    /* PCM chunk size in samples (~100 ms at 16 kHz) */
    CHUNK_SAMPLES: 1600,
    /* mimeType sent with each realtimeInput audio frame */
    MIME_TYPE: "audio/pcm;rate=16000",
    /* ScriptProcessor buffer size (startSession) */
    PROCESSOR_BUFFER: 4096,
    /* Analyser fftSize for the always-on mic meter */
    METER_FFT_SIZE: 512,
    /* RMS → percent multiplier for the mic bar */
    METER_GAIN: 140,
    /* getUserMedia audio constraints (echo / noise / auto gain: MIC_* switches at the top) */
    MIC_CONSTRAINTS: { channelCount: 1 },
    /*
     * v0.16: audio is sent only after the server's setupComplete. If it has not
     * come this long after the socket opened, the connect counts as failed and
     * the reconnect logic takes over (replaces SETUP_FALLBACK_MS = 800).
     */
    SETUP_TIMEOUT_MS: 5000,
    /* After AudioContext.resume(), check this long later; still "suspended" →
       show TEXT.tapToStartAudio and resume on the first tap / key press */
    RESUME_CHECK_MS: 400,
  },

  /*
   * Input languages (Transcribe Live). code = BCP-47 sent in
   * inputAudioTranscription.languageCodes; "auto" sends [] (auto-detect).
   * Codes from Google's Gemini 3.5 Transcribe Live supported-language list.
   * script = writing system the transcript comes back in (Assamese and
   * Bengali share the Bengali script U+0980–U+09FF; Hindi and Nepali share
   * Devanagari U+0900–U+097F), so script alone cannot tell them apart.
   */
  INPUT_LANGUAGES: [
    { code: "auto", label: "Auto" },
    { code: "en-IN", label: "English", script: "Latin" },
    { code: "as-IN", label: "Assamese", script: "Bengali" },
    { code: "hi-IN", label: "Hindi", script: "Devanagari" },
    { code: "bn-IN", label: "Bengali", script: "Bengali" },
    { code: "ne-NP", label: "Nepali", script: "Devanagari" },
  ],
  /* Input dropdown default ("auto" or an INPUT_LANGUAGES code).
     The user's choice is remembered in localStorage (STORAGE.INPUT). */
  DEFAULT_INPUT: "auto",

  /*
   * Output (chat translate) targets. code = dropdown value,
   * name = language name used in TEXT.translatePrompt. "off" = no translate.
   */
  OUTPUT_LANGUAGES: [
    { code: "off", label: "Off" },
    { code: "en", label: "English", name: "English" },
    { code: "hi", label: "Hindi", name: "Hindi" },
    { code: "as", label: "Assamese", name: "Assamese" },
    { code: "bn", label: "Bengali", name: "Bengali" },
    { code: "ne", label: "Nepali", name: "Nepali" },
  ],
  /* Output dropdown default. When Output is the same base language as Input
     (en-IN → en, hi-IN → hi, …) no translation request is sent (TEXT.sameLangNote). */
  DEFAULT_OUTPUT: "off",
  /* Used when an Output code has no name */
  FALLBACK_OUTPUT_NAME: "English",

  /*
   * localStorage keys (prefix nc_). Hour logs are HOUR_PREFIX + YYYY-MM-DD_HH (IST).
   */
  STORAGE: {
    API_KEY: "nc_gemini_api_key_v01",
    RPD: "nc_rpd_utc_v1",
    HOUR_PREFIX: "nc_hour_",
    /* ABC mode chosen on the top bar: off | local | ai */
    ABC_MODE: "nc_abc_mode_v1",
    /* Output / Translation engine target: off | en | hi | as | bn | ne (v0.18).
       New key, so a first visit still uses DEFAULT_OUTPUT ("off"). Saved
       choices are remembered; ABC's existing key is not bumped. */
    OUTPUT: "nc_output_v1",
    /* Mic gain from the Gain slider (v0.17; the slider is in Settings since v0.23) */
    MIC_GAIN: "nc_mic_gain_v1",
    /* Input language: auto or an INPUT_LANGUAGES code */
    INPUT: "nc_input_v1",
    /* Model dropdown: auto or a MODELS[].id that is On */
    MODEL: "nc_model_v1",
    /* Transcribe via (v0.24): key | relay. Default "key". */
    TRANSCRIBE_SOURCE: "nc_transcribe_source_v1",
    /* Translation via (v0.24): relay | key. Default "key" since v0.27. Stored as nc_translate_source_v1. */
    TRANSLATE_SOURCE: "nc_translate_source_v1",
    /* v0.23 single source; migrated to TRANSLATE_SOURCE only, then left in place. */
    GEMINI_SOURCE: "nc_gemini_source_v1",
    /* Relay URL override (v0.23); empty = DEFAULT_RELAY_URL */
    RELAY_URL: "nc_relay_url_v1",
  },
  /* Rough browser quota shown in the Log panel */
  STORAGE_QUOTA_KB: 5000,
  /*
   * One-time migration onto the nc_ prefix (v0.25). Old names appear only here.
   * migrateLegacyStorage() copies old → new only when the new key is empty,
   * then removes the old key. Leftover Live Subtitle for Assam (lsa_*) keys
   * are also copied onto the same nc_ keys.
   */
  LEGACY_STORAGE_KEYS: {
    cfn_gemini_api_key_v01: "nc_gemini_api_key_v01",
    cfn_rpd_utc_v1: "nc_rpd_utc_v1",
    cfn_abc_mode_v1: "nc_abc_mode_v1",
    cfn_output_v1: "nc_output_v1",
    cfn_mic_gain_v1: "nc_mic_gain_v1",
    cfn_input_v1: "nc_input_v1",
    cfn_model_v1: "nc_model_v1",
    cfn_transcribe_source_v1: "nc_transcribe_source_v1",
    cfn_translate_source_v1: "nc_translate_source_v1",
    cfn_gemini_source_v1: "nc_gemini_source_v1",
    cfn_relay_url_v1: "nc_relay_url_v1",
    lsa_gemini_api_key_v01: "nc_gemini_api_key_v01",
    lsa_rpd_utc_v1: "nc_rpd_utc_v1",
  },
  /* Prefix migration: every cfn_* key → nc_* (including hour logs); lsa_hour_* → nc_hour_* */
  LEGACY_STORAGE_PREFIXES: {
    cfn_: "nc_",
    lsa_hour_: "nc_hour_",
  },

  /* Time zone for log stamps and hour buckets */
  TIME_ZONE: "Asia/Kolkata",
  TIME_ZONE_LABEL: "IST",
  /* Downloaded log file names: <prefix>YYYY-MM-DD_HH.txt and <prefix>all-YYYY-MM-DD.txt */
  LOG_FILE_PREFIX: "nc-",
  /* Hour log entry (one per window block): stamp, then each original line with
     "ABC: <roman>" under it (when shown), then "TR: <translation>" (when there is one) */
  LOG_ABC_PREFIX: "ABC: ",
  LOG_TRANS_PREFIX: "TR: ",

  /* Defaults when a MODELS entry leaves rpm / rpd out */
  DEFAULT_RPM: 15,
  DEFAULT_RPD: 500,

  /* Optional extra keys; Google key usually from the Key panel. Keep empty in git. */
  KEYS: {
    google: "",
    groq: "",
    openrouter: "",
  },
  /*
   * Chat Output models. pickChatModel() takes the first that is On,
   * under rpm (modelHits / 60s) and under rpd (UTC day store).
   * Each time window (block) is ONE request; if a model errors or is at its
   * cap, the next On model is tried for that window.
   */
  MODELS: [
    { id: "gemini-3.5-flash-lite", provider: "google", rpm: 15, rpd: 500, on: true, label: "3.5 Lite" },
    { id: "gemini-3.1-flash-lite", provider: "google", rpm: 15, rpd: 500, on: true, label: "3.1 Lite" },
    { id: "gemini-2.5-flash-lite", provider: "google", rpm: 15, rpd: 10000, on: false, label: "2.5 Lite" },
    { id: "llama-3.1-8b-instant", provider: "groq", rpm: 60, rpd: 10000, on: false, label: "Groq 8B" },
    { id: "google/gemini-2.0-flash-lite-preview", provider: "openrouter", rpm: 20, rpd: 10000, on: false, label: "OR Lite" },
  ],

  /* UI and status text */
  TEXT: {
    start: "Start",
    stop: "Stop",
    auto: "Auto",
    micDenied: "Mic permission denied.",
    logFull: "Log storage full. Download logs.",
    noLogs: "No logs.",
    confirmDownloadAll: "Download all hour logs as one txt, then delete them?",
    view: "View",
    download: "Download",
    delete: "Delete",
    storageUsed: "Storage ~{used} KB / {quota} KB",
    nothingToCopy: "Nothing to copy.",
    copied: "Copied",
    copyFailed: "Copy failed.",
    listeningDots: "Listening..",
    pasteKeyFirst: "Paste a key first.",
    keySaved: "Key saved on this device.",
    keyCleared: "Key cleared.",
    rpmCap: "All chat models at RPM cap. Wait.",
    providerOff: "Turn that provider on and add KEYS in nei-caption_config.js",
    translateFailedShort: "Translation failed",
    translateFailed: "Translation failed.",
    /* Faint placeholder in a block's translation line while its request runs */
    translating: "translating…",
    /* Small grey note in a block when Spoken language and Translation are the same
       (no translation request is sent) */
    sameLangNote: "same language, no translation",
    /* Translation line when no model could translate the window */
    translateNoModel: "(no model free — try later)",
    translateNoKey: "(add an API key for Translation)",
    /* v0.29: {src} = Spoken / Input language name (TEXT.autoSourceName on Auto);
       {lang} = OUTPUT_LANGUAGES[].name, {text} = the window's lines (one per row) */
    translatePrompt:
      "The speech is in {src}. Translate into {lang}. The lines are one short stretch of live speech; translate them together as one text. Choose word meanings from the sentence's context, as {src} speakers mean them. Return only the translation.\n\n{text}",
    /* Romanization = AI (same single request per window): {src} = Spoken language name,
       {lang} = Translation language name, {lines} = JSON array of the window's lines */
    aiRomanBothPrompt:
      "Live speech in {src}, one line per item of this JSON array:\n{lines}\n1) For each item, write it in everyday Latin letters the way people type it on a phone (not formal transliteration). 2) Translate all items together into {lang} as one text. Reply only with JSON: {\"roman\": [\"one string per item, same order\"], \"translation\": \"...\"}",
    aiRomanOnlyPrompt:
      "Live speech in {src}, one line per item of this JSON array:\n{lines}\nFor each item, write it in everyday Latin letters the way people type it on a phone (not formal transliteration). Reply only with JSON: {\"roman\": [\"one string per item, same order\"]}",
    /* {src} fallback when Spoken language is Auto */
    autoSourceName: "an Indian language (Assamese, Hindi, Bengali or Nepali)",
    listening: "Listening",
    addKeyFirst: "Add an API key first.",
    /* Translation via and MOAB relay (v0.24). These strings are shown only in Settings → Connection, never on the caption screen. */
    sourceRelay: "MOAB relay",
    sourceKey: "My API key",
    deviceMicrophone: "Microphone",
    relayChecking: "Checking MOAB relay…",
    relayOk: "MOAB relay is ready.",
    relayFallback: "MOAB relay unavailable, using your API key",
    /* v0.27: the other direction (saved My API key, no key or key call failed) */
    keyFallback: "API key unavailable, using MOAB relay",
    relayUnavailable: "MOAB relay unavailable (laptop offline?)",
    relayNoKey: "MOAB relay has no Gemini key",
    relayOff: "MOAB relay is off",
    relayOrigin: "MOAB relay: this page is not allowed",
    relayAddKeyHint: "Add your own API key in Connection, or try again later.",
    relayDown: "MOAB relay unavailable",
    relayUrlSaved: "Relay URL saved.",
    relayUrlReset: "Relay URL reset to the default.",
    relayUrlBad: "Enter a URL that starts with https:// (or http://).",
    sharedKeyPlaceholder: "Using the shared key — paste your own to override",
    gainTitle: "Mic boost (software gain before sending)",
    connecting: "Connecting…",
    connected: "Connected",
    connectionError: "Connection error.",
    stoppedServer: "Stopped",
    /* Session note on the top bar (v0.16) */
    tapToStartAudio: "Tap anywhere to start audio",
    /* {n} = try number */
    reconnecting: "Reconnecting… ({n})",
    reconnected: "Reconnected",
    renewing: "Renewing session…",
    reconnectGaveUp: "Connection lost. Press Start.",
    setupTimeout: "No answer from the server (setup timeout).",
    /* Hour-log event lines (after LOG_EVENT_PREFIX); {n} = try, {why} = reason */
    logReconnect: "Reconnecting ({n}): {why}",
    logReconnected: "Reconnected",
    logResumed: "Reconnected (session resumed)",
    logGoAway: "Server GoAway, renewing session",
    logGaveUp: "Reconnect gave up",
    stopped: "Stopped.",
  },
};
