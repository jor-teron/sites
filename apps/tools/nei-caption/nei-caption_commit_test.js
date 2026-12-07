/**
 * NEI Caption v0.27 — node simulation of live-row → card commit logic.
 * Loads nei-caption_config.js and nei-caption_logic.js with a minimal
 * DOM stub (no mic, no network). Run: node nei-caption_commit_test.js
 */
"use strict";

const fs = require("fs");
const path = require("path");
const vm = require("vm");
const assert = require("assert");

const dir = __dirname;

function makeEl(id) {
  const elm = {
    id: id || "",
    tagName: "DIV",
    textContent: "",
    value: "",
    hidden: false,
    className: "",
    isConnected: true,
    children: [],
    childNodes: [],
    firstChild: null,
    parentNode: null,
    dataset: {},
    style: { height: "auto", setProperty: function () {} },
    scrollHeight: 0,
    cfn: null,
    classList: {
      _s: new Set(),
      add: function (c) {
        this._s.add(c);
        elm.className = Array.from(this._s).join(" ");
      },
      remove: function (c) {
        this._s.delete(c);
        elm.className = Array.from(this._s).join(" ");
      },
      toggle: function (c, on) {
        if (on === undefined) on = !this._s.has(c);
        if (on) this.add(c);
        else this.remove(c);
      },
      contains: function (c) {
        return this._s.has(c);
      },
    },
    appendChild: function (c) {
      this.children.push(c);
      this.childNodes = this.children;
      if (!this.firstChild) this.firstChild = c;
      c.parentNode = this;
      return c;
    },
    insertBefore: function (c, ref) {
      const i = ref ? this.children.indexOf(ref) : 0;
      this.children.splice(i < 0 ? 0 : i, 0, c);
      this.childNodes = this.children;
      this.firstChild = this.children[0] || null;
      c.parentNode = this;
      return c;
    },
    querySelectorAll: function (sel) {
      const out = [];
      const want = sel.charAt(0) === "." ? sel.slice(1) : sel;
      const walk = function (n) {
        const cls = String(n.className || "").split(/\s+/);
        if (cls.indexOf(want) !== -1) out.push(n);
        (n.children || []).forEach(walk);
      };
      (this.children || []).forEach(walk);
      return out;
    },
    addEventListener: function () {},
    setAttribute: function () {},
    focus: function () { elm._focused = true; },
    getBoundingClientRect: function () { return { height: 0, width: 0, top: 0, left: 0 }; },
  };
  Object.defineProperty(elm, "innerHTML", {
    get: function () {
      return this._innerHTML || "";
    },
    set: function (v) {
      this._innerHTML = v;
      if (v === "") {
        this.children = [];
        this.childNodes = [];
        this.firstChild = null;
      }
    },
  });
  return elm;
}

const store = {};
const localStorage = {
  getItem: function (k) {
    return Object.prototype.hasOwnProperty.call(store, k) ? store[k] : null;
  },
  setItem: function (k, v) {
    store[k] = String(v);
  },
  removeItem: function (k) {
    delete store[k];
  },
  get length() {
    return Object.keys(store).length;
  },
  key: function (i) {
    return Object.keys(store)[i];
  },
};

const byId = {};
[
  "apiKey",
  "saveKeyBtn",
  "clearKeyBtn",
  "keyToggleBtn",
  "keyPanel",
  "deviceSelect",
  "sourceSelect",
  "listenSelect",
  "abcSelect",
  "translateSelect",
  "toggleBtn",
  "interimText",
  "lineList",
  "status",
  "liveNote",
  "sessionNote",
  "led",
  "copyBtn",
  "clearTextBtn",
  "captionBox",
  "micFill",
  "rpdNote",
  "modelSelect",
  "logBtn",
  "logPanel",
  "logList",
  "logView",
  "logUsed",
  "logDownloadAllBtn",
  "gainSlider",
  "gainValue",
  "transcribeSelect",
  "settingsNote",
  "settingsPanel",
  "settingsBtn",
].forEach(function (id) {
  byId[id] = makeEl(id);
});

const document = {
  getElementById: function (id) {
    if (!byId[id]) byId[id] = makeEl(id);
    return byId[id];
  },
  createElement: function (tag) {
    const e = makeEl("");
    e.tagName = String(tag || "div").toUpperCase();
    return e;
  },
};

const sandbox = {
  console: console,
  Date: Date,
  Intl: Intl,
  Number: Number,
  String: String,
  Object: Object,
  Array: Array,
  Math: Math,
  JSON: JSON,
  parseInt: parseInt,
  parseFloat: parseFloat,
  setTimeout: setTimeout,
  clearTimeout: clearTimeout,
  setInterval: function () {
    return 0;
  },
  clearInterval: function () {},
  fetch: function () {
    return Promise.reject(new Error("no fetch in test"));
  },
  localStorage: localStorage,
  document: document,
  CFN_TEST: true,
  btoa: function (s) {
    return Buffer.from(s, "binary").toString("base64");
  },
  atob: function (s) {
    return Buffer.from(s, "base64").toString("binary");
  },
};
sandbox.globalThis = sandbox;
sandbox.window = sandbox;
sandbox.self = sandbox;

function load(name) {
  const code = fs.readFileSync(path.join(dir, name), "utf8");
  vm.runInNewContext(code, sandbox, { filename: name });
}

load("nei-caption_config.js");
load("nei-caption_logic.js");

const api = sandbox.CFN_TEST_API;
if (!api) {
  throw new Error("CFN_TEST_API was not exported — logic.js boot hook missing?");
}

function interim(text) {
  api.handleServerMessage({
    serverContent: { interimInputTranscription: { text: text } },
  });
}

function final_(text) {
  api.handleServerMessage({
    serverContent: { inputTranscription: { text: text } },
  });
}

/* vm sandbox arrays have a different realm; copy into this context. */
function cards() {
  return JSON.parse(JSON.stringify(api.cards()));
}
function live() {
  return String(api.liveText() || "");
}

let failed = 0;
let passed = 0;

function check(name, fn) {
  api.reset();
  api.setNow(1_000);
  api.setWinStart(1_000);
  try {
    fn();
    passed++;
    console.log("ok  " + name);
  } catch (err) {
    failed++;
    console.error("FAIL " + name);
    console.error("    " + (err && err.stack ? err.stack : err));
  }
}

check("final differs from interim: card keeps RJD, not Ar-gentina day", function () {
  interim("R");
  interim("RJD");
  final_("Ar-gentina day");
  assert.deepStrictEqual(cards(), ["RJD"]);
  assert.strictEqual(live(), "");
});

check("no interim: card is filled from the final so words are not lost", function () {
  final_("only the final arrived");
  assert.deepStrictEqual(cards(), ["only the final arrived"]);
});

check("multiple segments: each card uses its interim, not the finals", function () {
  interim("RJD");
  final_("Ar-gentina day");
  interim("hello there");
  final_("hallo their");
  assert.deepStrictEqual(cards(), ["RJD hello there"]);
});

check("window rollover: no duplicates, no lost words, card = live interim", function () {
  interim("hello");
  interim("hello world");
  api.setNow(1_000 + 5_000);
  api.windowTick();
  assert.deepStrictEqual(cards(), ["hello world"]);
  assert.strictEqual(live(), "");

  interim("hello world how");
  interim("hello world how are you");
  assert.strictEqual(live(), "how are you");
  api.setNow(1_000 + 11_000);
  api.windowTick();
  assert.deepStrictEqual(cards(), ["hello world", "how are you"]);
  const joined = cards().join(" ");
  assert.strictEqual(joined, "hello world how are you");
  assert.ok(!/\b(hello|world|how|are|you)\b.*\b\1\b/.test(joined), "duplicate word in " + joined);
});

check("final after rollover must not rewrite the closed card", function () {
  interim("RJD is here");
  api.setNow(1_000 + 5_000);
  api.windowTick();
  assert.deepStrictEqual(cards(), ["RJD is here"]);
  final_("Ar-gentina is here");
  assert.deepStrictEqual(cards(), ["RJD is here"]);
});

check("same-message interim then a different final: card is the interim", function () {
  api.handleServerMessage({
    serverContent: {
      interimInputTranscription: { text: "RJD" },
      inputTranscription: { text: "Ar-gentina day" },
    },
  });
  assert.deepStrictEqual(cards(), ["RJD"]);
});

check("defaults: WINDOW_SEC and SPLIT_SECONDS are 5, Output off, ABC local", function () {
  const cfg = sandbox.window.CFN_CONFIG;
  assert.strictEqual(cfg.WINDOW_SEC, 5);
  assert.strictEqual(cfg.SPLIT_SECONDS, 5);
  assert.strictEqual(cfg.DEFAULT_OUTPUT, "off");
  assert.strictEqual(cfg.ABC_MODE, "local");
  assert.strictEqual(cfg.TRANSCRIBE_MODE, "VERBATIM");
  assert.strictEqual(cfg.STORAGE.ABC_MODE, "nc_abc_mode_v1");
  assert.strictEqual(cfg.STORAGE.OUTPUT, "nc_output_v1");
  assert.strictEqual(cfg.STORAGE.INPUT, "nc_input_v1");
  assert.strictEqual(cfg.STORAGE.MODEL, "nc_model_v1");
  assert.strictEqual(cfg.STORAGE.MIC_GAIN, "nc_mic_gain_v1");
  assert.strictEqual(cfg.DEFAULT_INPUT, "auto");
  assert.strictEqual(cfg.PINNED_MODEL, "auto");
});

check("v0.26: Model sits in Translation after Translation via, not in Transcribe", function () {
  const html = fs.readFileSync(path.join(dir, "nei-caption.html"), "utf8");
  const transcribe = html.match(/id="transcribeGroup"[\s\S]*?<\/section>/)[0];
  const translation = html.match(/id="translationGroup"[\s\S]*?<\/section>/)[0];
  assert.ok(transcribe.indexOf('id="listenSelect"') !== -1);
  assert.ok(transcribe.indexOf('id="transcribeSelect"') !== -1);
  assert.ok(transcribe.indexOf('id="modelSelect"') === -1, "Model must leave Transcribe");
  assert.ok(transcribe.indexOf('id="rpdNote"') === -1, "RPD note follows the Model control");
  assert.ok(translation.indexOf('id="translateSelect"') !== -1);
  assert.ok(translation.indexOf('id="sourceSelect"') !== -1);
  assert.ok(translation.indexOf('id="modelSelect"') !== -1);
  const iLang = translation.indexOf('id="translateSelect"');
  const iVia = translation.indexOf('id="sourceSelect"');
  const iModel = translation.indexOf('id="modelSelect"');
  assert.ok(iLang < iVia && iVia < iModel, "Translation order: language, via, Model");
});

check("v0.23 Gain: default 2.0, saved nc_mic_gain_v1 is loaded, set saves live", function () {
  const cfg = sandbox.window.CFN_CONFIG;
  const g = api.gain;
  delete store[cfg.STORAGE.MIC_GAIN];
  assert.strictEqual(g.load(), 2);
  store[cfg.STORAGE.MIC_GAIN] = "3.5";
  assert.strictEqual(g.load(), 3.5);
  store[cfg.STORAGE.MIC_GAIN] = "9";
  assert.strictEqual(g.load(), 4, "clamped to MIC_GAIN_MAX");
  g.set(1.5, true);
  assert.strictEqual(g.value(), 1.5);
  assert.strictEqual(store[cfg.STORAGE.MIC_GAIN], "1.5");
  assert.strictEqual(byId.gainValue.textContent, "1.5×");
  g.set(2, true);
  delete store[cfg.STORAGE.MIC_GAIN];
});

/* ---- v0.24: Transcribe via and Translation via are separate ---- */
const src = api.source;
const cfg24 = sandbox.window.CFN_CONFIG;
const TEXT24 = cfg24.TEXT;
const FAKE_KEY = "TESTKEY-not-a-real-key-123";
const DEFAULT_RELAY = "https://debian.tail94ffdb.ts.net/server/relay/gemini";
const GOOGLE_WS = cfg24.WS_BASE;
const RELAY_WS = "wss://debian.tail94ffdb.ts.net/server/relay/gemini/ws";

function resetSource() {
  delete store[cfg24.STORAGE.TRANSCRIBE_SOURCE];
  delete store[cfg24.STORAGE.TRANSLATE_SOURCE];
  delete store[cfg24.STORAGE.GEMINI_SOURCE];
  delete store[cfg24.STORAGE.RELAY_URL];
  byId.apiKey.value = "";
  byId.keyPanel.classList.remove("open");
  byId.settingsPanel.classList.remove("open");
  byId.apiKey._focused = false;
  byId.settingsNote.textContent = "";
  byId.settingsNote.hidden = true;
  byId.sessionNote.textContent = "";
  byId.sessionNote.hidden = true;
  byId.transcribeSelect.value = "key";
  byId.sourceSelect.value = "relay";
  src.setSavedTranscribe("key");
  src.setSavedTranslate("relay");
  src.setRelayUrl("");
  src.setSession({ transcribe: "key", source: "relay", wantRunning: false, everReady: false, fails: 0 });
  src.resetFallbacks();
  src.resetModelHits();
  sandbox.fetch = function () {
    return Promise.reject(new Error("no fetch in test"));
  };
}

function healthResponse(status, body) {
  return Promise.resolve({
    status: status,
    ok: status >= 200 && status < 300,
    json: function () {
      if (body === undefined) return Promise.reject(new Error("not json"));
      return Promise.resolve(body);
    },
  });
}

async function checkAsync(name, fn) {
  api.reset();
  resetSource();
  try {
    await fn();
    passed++;
    console.log("ok  " + name);
  } catch (err) {
    failed++;
    console.error("FAIL " + name);
    console.error("    " + (err && err.stack ? err.stack : err));
  } finally {
    resetSource();
  }
}

(async function () {
  await checkAsync("device list is Microphone only (default mic)", async function () {
    const kids = byId.deviceSelect.children || [];
    assert.strictEqual(kids.length, 1);
    assert.strictEqual(kids[0].value, "microphone");
    assert.strictEqual(kids[0].textContent, TEXT24.deviceMicrophone);
    assert.strictEqual(byId.deviceSelect.value, "microphone");
  });

  await checkAsync("user-facing text says Translation, not Output", async function () {
    assert.strictEqual(TEXT24.translateFailed, "Translation failed.");
    assert.strictEqual(TEXT24.translateFailedShort, "Translation failed");
    assert.strictEqual(TEXT24.translateNoKey, "(add an API key for Translation)");
    assert.ok(TEXT24.relayAddKeyHint.indexOf("Key button") === -1);
    assert.ok(TEXT24.missingKey === undefined || TEXT24.missingKey.indexOf("Output") === -1);
  });

  await checkAsync("defaults: Transcribe via key, Translation via key (v0.27), storage keys", async function () {
    assert.strictEqual(cfg24.DEFAULT_TRANSCRIBE_SOURCE, "key");
    assert.strictEqual(cfg24.DEFAULT_TRANSLATE_SOURCE, "key");
    assert.strictEqual(cfg24.STORAGE.TRANSCRIBE_SOURCE, "nc_transcribe_source_v1");
    assert.strictEqual(cfg24.STORAGE.TRANSLATE_SOURCE, "nc_translate_source_v1");
    assert.strictEqual(cfg24.STORAGE.GEMINI_SOURCE, "nc_gemini_source_v1");
    assert.strictEqual(src.readSavedTranscribe(), "key");
    assert.strictEqual(src.readSavedTranslate(), "key");
    /* a saved choice is kept, even when it differs from the new default */
    store[cfg24.STORAGE.TRANSLATE_SOURCE] = "relay";
    store[cfg24.STORAGE.TRANSCRIBE_SOURCE] = "relay";
    assert.strictEqual(src.readSavedTranslate(), "relay");
    assert.strictEqual(src.readSavedTranscribe(), "relay");
    delete store[cfg24.STORAGE.TRANSLATE_SOURCE];
    delete store[cfg24.STORAGE.TRANSCRIBE_SOURCE];
  });

  await checkAsync("v0.25: copy cfn_ keys to nc_ when empty, then remove the old keys", async function () {
    const hourOld = "cfn_hour_2026-12-07_18";
    const hourNew = "nc_hour_2026-12-07_18";
    const pairs = [
      ["cfn_gemini_api_key_v01", cfg24.STORAGE.API_KEY, FAKE_KEY],
      ["cfn_mic_gain_v1", cfg24.STORAGE.MIC_GAIN, "3.5"],
      ["cfn_abc_mode_v1", cfg24.STORAGE.ABC_MODE, "ai"],
      ["cfn_input_v1", cfg24.STORAGE.INPUT, "hi-IN"],
      ["cfn_output_v1", cfg24.STORAGE.OUTPUT, "en"],
      ["cfn_model_v1", cfg24.STORAGE.MODEL, "auto"],
      ["cfn_transcribe_source_v1", cfg24.STORAGE.TRANSCRIBE_SOURCE, "relay"],
      ["cfn_translate_source_v1", cfg24.STORAGE.TRANSLATE_SOURCE, "key"],
      ["cfn_relay_url_v1", cfg24.STORAGE.RELAY_URL, "http://127.0.0.1:9/server/relay/gemini"],
    ];
    pairs.forEach(function (row) {
      delete store[row[1]];
      store[row[0]] = row[2];
    });
    delete store[hourNew];
    store[hourOld] = "# hour log\n";
    src.migrateLegacyStorage();
    pairs.forEach(function (row) {
      assert.strictEqual(store[row[1]], row[2], "copied " + row[0]);
      assert.strictEqual(store[row[0]], undefined, "removed " + row[0]);
    });
    assert.strictEqual(store[hourNew], "# hour log\n");
    assert.strictEqual(store[hourOld], undefined, "removed hour log prefix key");
    /* new key already set: do not overwrite, still drop the old key */
    store[cfg24.STORAGE.ABC_MODE] = "local";
    store["cfn_abc_mode_v1"] = "off";
    src.migrateLegacyStorage();
    assert.strictEqual(store[cfg24.STORAGE.ABC_MODE], "local");
    assert.strictEqual(store["cfn_abc_mode_v1"], undefined);
    /* leftover lsa_ key also moves when nc_ is empty */
    delete store[cfg24.STORAGE.API_KEY];
    store["lsa_gemini_api_key_v01"] = FAKE_KEY;
    src.migrateLegacyStorage();
    assert.strictEqual(store[cfg24.STORAGE.API_KEY], FAKE_KEY);
    assert.strictEqual(store["lsa_gemini_api_key_v01"], undefined);
  });


  await checkAsync("migrate leftover GEMINI_SOURCE to Translation via only, not Transcribe via", async function () {
    delete store[cfg24.STORAGE.TRANSLATE_SOURCE];
    delete store[cfg24.STORAGE.TRANSCRIBE_SOURCE];
    store[cfg24.STORAGE.GEMINI_SOURCE] = "key";
    assert.strictEqual(src.readSavedTranslate(), "key");
    assert.strictEqual(store[cfg24.STORAGE.TRANSLATE_SOURCE], "key", "legacy value is copied to the new translate key");
    /* use relay as the legacy value so transcribe default cannot be confused with it */
    delete store[cfg24.STORAGE.TRANSLATE_SOURCE];
    store[cfg24.STORAGE.GEMINI_SOURCE] = "relay";
    assert.strictEqual(src.readSavedTranslate(), "relay");
    assert.strictEqual(src.readSavedTranscribe(), "key", "transcribe is not migrated from the old single source");
    assert.strictEqual(store[cfg24.STORAGE.GEMINI_SOURCE], "relay", "old key is left in place");
  });

  await checkAsync("live WS: key → Google with key=; relay → MOAB /ws with no key=", async function () {
    assert.strictEqual(src.liveWsUrl("key", FAKE_KEY), GOOGLE_WS + "?key=" + FAKE_KEY);
    assert.ok(src.liveWsUrl("key", FAKE_KEY).indexOf("debian") === -1);
    assert.strictEqual(src.liveWsUrl("relay", FAKE_KEY), RELAY_WS);
    assert.ok(src.liveWsUrl("relay", FAKE_KEY).indexOf("key=") === -1);
    assert.ok(src.liveWsUrl("relay", FAKE_KEY).indexOf(FAKE_KEY) === -1);
    src.setRelayUrl("http://127.0.0.1:9999/server/relay/gemini/");
    assert.strictEqual(src.liveWsUrl("relay", ""), "ws://127.0.0.1:9999/server/relay/gemini/ws");
  });

  await checkAsync("chat URL: relay has no key=; key source talks to Google", async function () {
    assert.strictEqual(
      src.chatUrl("relay", "gemini-3.5-flash-lite", FAKE_KEY),
      DEFAULT_RELAY + "/v1beta/models/gemini-3.5-flash-lite:generateContent"
    );
    assert.ok(src.chatUrl("relay", "m", FAKE_KEY).indexOf("key=") === -1);
    assert.strictEqual(
      src.chatUrl("key", "gemini-3.5-flash-lite", "abc"),
      "https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent?key=abc"
    );
  });

  await checkAsync("Start, Transcribe via key, no key, relay down: tries the relay, then Settings + focus key field on button only", async function () {
    src.setSavedTranscribe("key");
    let fetched = 0;
    sandbox.fetch = function () {
      fetched++;
      return Promise.reject(new TypeError("offline"));
    };
    await src.startSession({});
    assert.strictEqual(src.settingsNote(), TEXT24.addKeyFirst);
    assert.strictEqual(src.sessionNote(), "");
    assert.ok(!src.keyPanelOpen(), "no Key prompt on load");
    assert.ok(!src.settingsOpen());
    assert.strictEqual(fetched, 1, "v0.27: no key → one relay health check");
    await src.startSession({ promptKey: true });
    assert.ok(src.keyPanelOpen());
    assert.ok(src.settingsOpen());
    assert.ok(src.keyFieldFocused(), "Start with no key focuses the API key field");
    assert.strictEqual(src.settingsNote(), TEXT24.addKeyFirst);
    assert.strictEqual(src.sessionNote(), "");
    assert.strictEqual(fetched, 2);
  });

  await checkAsync("Start, Transcribe via key and a key saved: no relay health check", async function () {
    byId.apiKey.value = FAKE_KEY;
    src.setSavedTranscribe("key");
    src.setSavedTranslate("relay");
    let fetched = 0;
    sandbox.fetch = function (url) {
      fetched++;
      return Promise.reject(new TypeError("should not be called: " + url));
    };
    await src.startSession({ promptKey: true });
    assert.strictEqual(fetched, 0);
    assert.strictEqual(src.sessionTranscribe(), "key");
    assert.strictEqual(src.sessionNote(), "");
  });

  await checkAsync("Start, Transcribe via relay, health ok, no key: starts on the relay", async function () {
    src.setSavedTranscribe("relay");
    sandbox.fetch = function (url) {
      assert.ok(String(url).indexOf("/health") !== -1);
      return healthResponse(200, { ok: true, key_configured: true });
    };
    await src.startSession({});
    assert.strictEqual(src.sessionTranscribe(), "relay");
    assert.strictEqual(src.savedTranscribe(), "relay");
    assert.ok(!src.keyPanelOpen());
  });

  await checkAsync("Start, Transcribe via relay down + saved key: fallback this session, saved choice kept, error in Settings only", async function () {
    byId.apiKey.value = FAKE_KEY;
    src.setSavedTranscribe("relay");
    sandbox.fetch = function () {
      return Promise.reject(new TypeError("offline"));
    };
    await src.startSession({ promptKey: true });
    assert.strictEqual(src.sessionTranscribe(), "key");
    assert.strictEqual(src.savedTranscribe(), "relay");
    assert.strictEqual(src.sessionNote(), "");
    /* test env has no mic, so a later micDenied may replace the fallback line */
    assert.ok(
      src.settingsNote() === TEXT24.relayFallback || src.settingsNote() === TEXT24.micDenied,
      src.settingsNote()
    );
  });

  await checkAsync("Start, Transcribe via relay down, no key: Settings error, focus key field on button only", async function () {
    src.setSavedTranscribe("relay");
    sandbox.fetch = function () {
      return healthResponse(200, { ok: true, key_configured: false });
    };
    await src.startSession({});
    assert.strictEqual(src.settingsNote(), TEXT24.relayNoKey);
    assert.strictEqual(src.sessionNote(), "");
    assert.ok(!src.keyPanelOpen(), "no Key prompt on load");
    await src.startSession({ promptKey: true });
    assert.ok(src.keyPanelOpen());
    assert.ok(src.settingsOpen());
    assert.ok(src.keyFieldFocused(), "Start with no key focuses the API key field");
    assert.strictEqual(src.settingsNote(), TEXT24.relayNoKey);
    assert.strictEqual(src.sessionNote(), "");
    assert.strictEqual(src.savedTranscribe(), "relay");
  });

  await checkAsync("relay Live socket fails on first connect, key saved: falls back to the key", async function () {
    byId.apiKey.value = FAKE_KEY;
    src.setSession({ transcribe: "relay", wantRunning: true, everReady: false, fails: 0 });
    src.handleDisconnect({ preSetup: true, reason: "closed 1006" });
    assert.strictEqual(src.sessionTranscribe(), "key");
    assert.strictEqual(src.savedTranscribe(), "key"); /* resetSource default; this test set only session */
  });

  await checkAsync("relay Live socket first-connect fallback keeps the saved Transcribe via choice", async function () {
    byId.apiKey.value = FAKE_KEY;
    src.setSavedTranscribe("relay");
    src.setSession({ transcribe: "relay", wantRunning: true, everReady: false, fails: 0 });
    src.handleDisconnect({ preSetup: true, reason: "closed 1006" });
    assert.strictEqual(src.sessionTranscribe(), "key");
    assert.strictEqual(src.savedTranscribe(), "relay");
    assert.strictEqual(src.settingsNote(), TEXT24.relayFallback);
    assert.strictEqual(src.sessionNote(), "");
  });

  await checkAsync("chooseTranslateSource: relay ok / key fallback; saved translate choice unchanged", async function () {
    sandbox.fetch = function () {
      return healthResponse(200, { ok: true, key_configured: true });
    };
    src.setSavedTranslate("relay");
    assert.strictEqual((await src.chooseSource()).source, "relay");
    sandbox.fetch = function () {
      return healthResponse(200, { ok: true, key_configured: false });
    };
    byId.apiKey.value = FAKE_KEY;
    const pick = await src.chooseSource();
    assert.strictEqual(pick.source, "key");
    assert.strictEqual(pick.note, TEXT24.relayFallback);
    assert.strictEqual(src.savedTranslate(), "relay");
  });

  await checkAsync("selects save independently; relay URL row / validation unchanged", async function () {
    byId.transcribeSelect.value = "relay";
    src.onTranscribeChange();
    assert.strictEqual(src.savedTranscribe(), "relay");
    assert.strictEqual(store[cfg24.STORAGE.TRANSCRIBE_SOURCE], "relay");
    assert.strictEqual(src.savedTranslate(), "relay");
    byId.sourceSelect.value = "key";
    src.onSourceChange();
    assert.strictEqual(src.savedTranslate(), "key");
    assert.strictEqual(store[cfg24.STORAGE.TRANSLATE_SOURCE], "key");
    assert.strictEqual(src.savedTranscribe(), "relay", "changing translate does not change transcribe");
    byId.relayUrl.value = "http://localhost:9999/server/relay/gemini/";
    assert.strictEqual(src.saveRelayUrl(), true);
    assert.strictEqual(store[cfg24.STORAGE.RELAY_URL], "http://localhost:9999/server/relay/gemini");
  });

  await checkAsync("translate: relay sends no key; key source adds ?key=", async function () {
    function makeBlk() {
      return { lines: [{ source: "hello" }], pending: true, outBox: makeEl("out"), text: "hello" };
    }
    const seen = [];
    sandbox.fetch = function (url) {
      seen.push(String(url));
      return Promise.resolve({
        status: 200,
        ok: true,
        json: function () {
          return Promise.resolve({ candidates: [{ content: { parts: [{ text: "namaste" }] } }] });
        },
      });
    };
    src.setSession({ source: "relay" });
    const b1 = makeBlk();
    await src.translateWindow(b1, true, false);
    assert.ok(seen[0].indexOf(DEFAULT_RELAY + "/v1beta/models/") === 0, seen[0]);
    assert.ok(seen[0].indexOf("key=") === -1);
    assert.strictEqual(b1.outBox.value, "namaste");
    byId.apiKey.value = FAKE_KEY;
    src.setSession({ source: "key" });
    await src.translateWindow(makeBlk(), true, false);
    assert.ok(seen[1].indexOf("generativelanguage.googleapis.com") !== -1);
    assert.ok(seen[1].indexOf("?key=" + FAKE_KEY) !== -1);
  });

  await checkAsync("translate via relay 503 + saved key: fallback, Settings only, block keeps the translation", async function () {
    byId.apiKey.value = FAKE_KEY;
    src.setSession({ source: "relay" });
    const seen = [];
    sandbox.fetch = function (url) {
      seen.push(String(url));
      if (String(url).indexOf("debian") !== -1) return healthResponse(503, undefined);
      return Promise.resolve({
        status: 200,
        ok: true,
        json: function () {
          return Promise.resolve({ candidates: [{ content: { parts: [{ text: "hello" }] } }] });
        },
      });
    };
    const blk = { lines: [{ source: "hello" }], pending: true, outBox: makeEl("out"), text: "hello" };
    await src.translateWindow(blk, true, false);
    assert.ok(seen.length >= 2);
    assert.ok(seen[0].indexOf("debian") !== -1);
    assert.ok(seen[1].indexOf("generativelanguage.googleapis.com") !== -1);
    assert.strictEqual(blk.outBox.value, "hello");
    assert.strictEqual(src.settingsNote(), TEXT24.relayFallback);
    assert.strictEqual(src.sessionNote(), "");
    assert.strictEqual(src.savedTranslate(), "relay");
  });

  /* ---- v0.27: Model + RPD note only when Translation via = My API key ---- */
  const cfg27 = sandbox.window.CFN_CONFIG;
  const modelIds27 = (cfg27.MODELS || []).filter(function (m) { return m.on; }).map(function (m) { return m.id; });
  const savedModel27 = modelIds27[0];

  function setVia27(v) {
    byId.sourceSelect.value = v;
    src.onSourceChange();
  }

  check("v0.27: Model field + RPD note hide for Translation via relay, show for API key; saved model kept", function () {
    assert.ok(savedModel27, "need at least one On model");
    store[cfg27.STORAGE.MODEL] = savedModel27;
    setVia27("relay");
    assert.strictEqual(byId.modelField.hidden, true, "Model field hidden on relay");
    assert.strictEqual(byId.rpdNote.hidden, true, "RPD note hidden on relay");
    assert.strictEqual(store[cfg27.STORAGE.MODEL], savedModel27, "hidden must not clear nc_model_v1");
    setVia27("key");
    assert.strictEqual(byId.modelField.hidden, false, "Model field shown on API key");
    assert.strictEqual(byId.rpdNote.hidden, false, "RPD note shown on API key");
    assert.strictEqual(byId.modelSelect.value, savedModel27, "saved model restored in the dropdown");
    assert.strictEqual(store[cfg27.STORAGE.MODEL], savedModel27);
    setVia27("relay");
    assert.strictEqual(byId.modelField.hidden, true);
    assert.strictEqual(byId.rpdNote.hidden, true);
    assert.strictEqual(store[cfg27.STORAGE.MODEL], savedModel27, "switching back to relay keeps nc_model_v1");
  });

  check("v0.27: a session fallback to the key does not show Model while saved Translation via is relay", function () {
    setVia27("relay");
    src.setSession({ source: "key" });
    src.renderModelFieldVisibility();
    assert.strictEqual(byId.modelField.hidden, true);
    assert.strictEqual(byId.rpdNote.hidden, true);
    src.setSession({ source: "relay" });
  });

  check("v0.27: changing Transcribe via does not change Model visibility", function () {
    setVia27("key");
    byId.transcribeSelect.value = "relay";
    src.onTranscribeChange();
    assert.strictEqual(byId.modelField.hidden, false);
    byId.transcribeSelect.value = "key";
    src.onTranscribeChange();
    assert.strictEqual(byId.modelField.hidden, false);
  });

  /* Fresh page load in a new sandbox, with preset localStorage. */
  function freshLoad27(preset) {
    const st = Object.assign({}, preset);
    const ls = {
      getItem: function (k) { return Object.prototype.hasOwnProperty.call(st, k) ? st[k] : null; },
      setItem: function (k, v) { st[k] = String(v); },
      removeItem: function (k) { delete st[k]; },
      get length() { return Object.keys(st).length; },
      key: function (i) { return Object.keys(st)[i]; },
    };
    const els = {};
    const doc = {
      getElementById: function (id) { if (!els[id]) els[id] = makeEl(id); return els[id]; },
      createElement: function (tag) { const e = makeEl(""); e.tagName = String(tag || "div").toUpperCase(); return e; },
      addEventListener: function () {},
    };
    const sb = {
      console: console, Date: Date, Intl: Intl, Number: Number, String: String, Object: Object, Array: Array,
      Math: Math, JSON: JSON, parseInt: parseInt, parseFloat: parseFloat,
      setTimeout: setTimeout, clearTimeout: clearTimeout,
      setInterval: function () { return 0; }, clearInterval: function () {},
      fetch: function () { return Promise.reject(new Error("no fetch in test")); },
      localStorage: ls, document: doc,
      btoa: sandbox.btoa, atob: sandbox.atob,
    };
    sb.globalThis = sb; sb.window = sb; sb.self = sb;
    sb.addEventListener = function () {};
    sb.removeEventListener = function () {};
    ["nei-caption_config.js", "nei-caption_logic.js"].forEach(function (n) {
      vm.runInNewContext(fs.readFileSync(path.join(dir, n), "utf8"), sb, { filename: n });
    });
    return { els: els, st: st };
  }

  check("v0.27: initial load with saved Translation via = relay hides Model and RPD note, keeps nc_model_v1", function () {
    const r = freshLoad27({ nc_translate_source_v1: "relay", nc_model_v1: savedModel27 });
    assert.strictEqual(r.els.modelField.hidden, true);
    assert.strictEqual(r.els.rpdNote.hidden, true);
    assert.strictEqual(r.st.nc_model_v1, savedModel27);
  });

  check("v0.27: initial load with no saved Translation via (default My API key) shows Model and RPD note", function () {
    const r = freshLoad27({ nc_model_v1: savedModel27 });
    assert.strictEqual(r.els.modelField.hidden, false);
    assert.strictEqual(r.els.rpdNote.hidden, false);
    assert.strictEqual(r.els.modelSelect.value, savedModel27);
  });

  check("v0.27: initial load with saved Translation via = key shows Model with the saved nc_model_v1 value", function () {
    const r = freshLoad27({ nc_translate_source_v1: "key", nc_model_v1: savedModel27 });
    assert.strictEqual(r.els.modelField.hidden, false);
    assert.strictEqual(r.els.rpdNote.hidden, false);
    assert.strictEqual(r.els.modelSelect.value, savedModel27);
    assert.strictEqual(r.st.nc_model_v1, savedModel27);
  });

  check("v0.27: HTML wraps Model in #modelField; CSS lets [hidden] win over .field display:flex; live keeps TRANSCRIBE_MODEL", function () {
    const html = fs.readFileSync(path.join(dir, "nei-caption.html"), "utf8");
    assert.ok(/<label class="field" id="modelField">\s*<span>Model<\/span>\s*<select id="modelSelect">/.test(html));
    const css = fs.readFileSync(path.join(dir, "nei-caption.css"), "utf8");
    assert.ok(/#modelField\[hidden\],\s*#rpdNote\[hidden\]\s*\{\s*display:\s*none;\s*\}/.test(css));
    const logic = fs.readFileSync(path.join(dir, "nei-caption_logic.js"), "utf8");
    assert.ok(logic.indexOf('model: "models/" + CONFIG.TRANSCRIBE_MODEL') !== -1);
  });

  /* ---- v0.27: My API key default for both; key → relay fallback ---- */
  function okChat27(url, seen) {
    seen.push(String(url));
    return Promise.resolve({
      status: 200, ok: true,
      json: function () { return Promise.resolve({ candidates: [{ content: { parts: [{ text: "namaste" }] } }] }); },
    });
  }
  function errChat27(url, status, seen) {
    seen.push(String(url));
    return Promise.resolve({
      status: status, ok: false,
      json: function () { return Promise.resolve({ error: { code: status, message: "err " + status } }); },
    });
  }
  function blk27() {
    return { lines: [{ source: "hello" }], pending: true, outBox: makeEl("out"), text: "hello" };
  }
  const isRelay27 = function (u) { return u.indexOf("debian") !== -1; };
  const isGoogle27 = function (u) { return u.indexOf("generativelanguage.googleapis.com") !== -1; };

  await checkAsync("v0.27 fresh install: both Transcribe via and Translation via are My API key", async function () {
    const r = freshLoad27({});
    assert.strictEqual(r.st.nc_translate_source_v1, undefined);
    assert.strictEqual(cfg24.DEFAULT_TRANSCRIBE_SOURCE, "key");
    assert.strictEqual(cfg24.DEFAULT_TRANSLATE_SOURCE, "key");
    assert.strictEqual(cfg24.DEFAULT_GEMINI_SOURCE, "key");
  });

  await checkAsync("v0.27 Start, Transcribe via key, no key, relay healthy: live runs on the relay this session", async function () {
    src.setSavedTranscribe("key");
    let health = 0;
    sandbox.fetch = function (url) {
      if (String(url).indexOf("/health") !== -1) health++;
      return healthResponse(200, { ok: true, key_configured: true });
    };
    await src.startSession({ promptKey: true });
    assert.strictEqual(health, 1);
    assert.strictEqual(src.sessionTranscribe(), "relay");
    assert.strictEqual(src.savedTranscribe(), "key", "saved choice kept");
    assert.strictEqual(src.fellBack().transcribe, true);
    /* Settings may be open only because the test env has no mic (micDenied) */
    assert.ok(src.settingsNote() === TEXT24.keyFallback || src.settingsNote() === TEXT24.micDenied, src.settingsNote());
  });

  await checkAsync("v0.27 key Live socket fails on first connect: falls back to the MOAB relay, saved choice kept", async function () {
    byId.apiKey.value = FAKE_KEY;
    src.setSavedTranscribe("key");
    src.setSession({ transcribe: "key", wantRunning: true, everReady: false, fails: 0 });
    src.handleDisconnect({ preSetup: true, reason: "closed 1006" });
    assert.strictEqual(src.sessionTranscribe(), "relay");
    assert.strictEqual(src.savedTranscribe(), "key");
    assert.strictEqual(src.settingsNote(), TEXT24.keyFallback);
    /* relay also fails: no bounce back to the key */
    src.setSession({ wantRunning: true, everReady: false, fails: 0 });
    src.handleDisconnect({ preSetup: true, reason: "closed 1006" });
    assert.strictEqual(src.sessionTranscribe(), "relay");
  });

  await checkAsync("v0.27 relay Live socket fallback to key: key then fails, no bounce back to relay", async function () {
    byId.apiKey.value = FAKE_KEY;
    src.setSavedTranscribe("relay");
    src.setSession({ transcribe: "relay", wantRunning: true, everReady: false, fails: 0 });
    src.handleDisconnect({ preSetup: true, reason: "closed 1006" });
    assert.strictEqual(src.sessionTranscribe(), "key");
    src.setSession({ wantRunning: true, everReady: false, fails: 0 });
    src.handleDisconnect({ preSetup: true, reason: "closed 1006" });
    assert.strictEqual(src.sessionTranscribe(), "key");
  });

  await checkAsync("v0.27 translate, Translation via key, no key: uses the MOAB relay", async function () {
    src.setSavedTranslate("key");
    src.setSession({ source: "key" });
    const seen = [];
    sandbox.fetch = function (url) { return okChat27(url, seen); };
    const b = blk27();
    await src.translateWindow(b, true, false);
    assert.strictEqual(seen.length, 1);
    assert.ok(isRelay27(seen[0]), seen[0]);
    assert.ok(seen[0].indexOf("key=") === -1);
    assert.strictEqual(b.outBox.value, "namaste");
    assert.strictEqual(src.session(), "relay");
    assert.strictEqual(src.savedTranslate(), "key");
    assert.strictEqual(src.settingsNote(), TEXT24.keyFallback);
  });

  for (const status of [429, 403, 401, 503]) {
    await checkAsync("v0.27 translate, key call fails with " + status + ": retries on the MOAB relay", async function () {
      byId.apiKey.value = FAKE_KEY;
      src.setSavedTranslate("key");
      src.setSession({ source: "key" });
      const seen = [];
      sandbox.fetch = function (url) {
        return isRelay27(String(url)) ? okChat27(url, seen) : errChat27(url, status, seen);
      };
      const b = blk27();
      await src.translateWindow(b, true, false);
      assert.ok(seen.length >= 2, seen.join(" "));
      assert.ok(isGoogle27(seen[0]), seen[0]);
      assert.ok(isRelay27(seen[seen.length - 1]), seen.join(" "));
      assert.strictEqual(b.outBox.value, "namaste");
      assert.strictEqual(src.session(), "relay");
      assert.strictEqual(src.savedTranslate(), "key");
    });
  }

  await checkAsync("v0.27 translate, key call network error: retries on the MOAB relay", async function () {
    byId.apiKey.value = FAKE_KEY;
    src.setSavedTranslate("key");
    src.setSession({ source: "key" });
    const seen = [];
    sandbox.fetch = function (url) {
      if (isRelay27(String(url))) return okChat27(url, seen);
      seen.push(String(url));
      return Promise.reject(new TypeError("Failed to fetch"));
    };
    const b = blk27();
    await src.translateWindow(b, true, false);
    assert.ok(isGoogle27(seen[0]));
    assert.ok(isRelay27(seen[seen.length - 1]));
    assert.strictEqual(b.outBox.value, "namaste");
    assert.strictEqual(src.session(), "relay");
  });

  await checkAsync("v0.27 translate: key fails → relay fails → no bounce back to the key", async function () {
    src.resetModelHits();
    byId.apiKey.value = FAKE_KEY;
    src.setSavedTranslate("key");
    src.setSession({ source: "key" });
    const seen = [];
    sandbox.fetch = function (url) { return errChat27(url, 429, seen); };
    await src.translateWindow(blk27(), true, false);
    assert.ok(seen.some(isGoogle27) && seen.some(isRelay27));
    const afterFirst = seen.filter(isGoogle27).length;
    assert.strictEqual(afterFirst, 1, "key tried once: " + seen.join(" "));
    assert.strictEqual(src.session(), "relay");
  });

  await checkAsync("v0.27 Model stays visible when saved Translation via = key, even after a session fallback to relay", async function () {
    src.setSavedTranslate("key");
    src.setSession({ source: "relay" });
    src.renderModelFieldVisibility();
    assert.strictEqual(byId.modelField.hidden, false);
    assert.strictEqual(byId.rpdNote.hidden, false);
  });

  console.log("");
  console.log(passed + " passed, " + failed + " failed");
  if (failed) process.exit(1);
})();
