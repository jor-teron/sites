/**
 * Caption for NEI C-R3 — node simulation of live-row → card commit logic.
 * Loads caption-for-nei_config.js and caption-for-nei_logic.js with a minimal
 * DOM stub (no mic, no network). Run: node caption-for-nei_commit_test.js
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
    focus: function () {},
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

load("caption-for-nei_config.js");
load("caption-for-nei_logic.js");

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
  assert.strictEqual(cfg.STORAGE.ABC_MODE, "cfn_abc_mode_v1");
  assert.strictEqual(cfg.STORAGE.OUTPUT, "cfn_output_v1");
  assert.strictEqual(cfg.STORAGE.INPUT, "cfn_input_v1");
  assert.strictEqual(cfg.STORAGE.MODEL, "cfn_model_v1");
  assert.strictEqual(cfg.STORAGE.MIC_GAIN, "cfn_mic_gain_v1");
  assert.strictEqual(cfg.DEFAULT_INPUT, "auto");
  assert.strictEqual(cfg.PINNED_MODEL, "auto");
});

check("v0.23 Gain: default 2.0, saved cfn_mic_gain_v1 is loaded, set saves live", function () {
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

/* ---- v0.24: live captions always use the API key; relay is for translation only ---- */
const src = api.source;
const cfg24 = sandbox.window.CFN_CONFIG;
const TEXT24 = cfg24.TEXT;
const FAKE_KEY = "TESTKEY-not-a-real-key-123";
const DEFAULT_RELAY = "https://debian.tail94ffdb.ts.net/server/relay/gemini";
const GOOGLE_WS = cfg24.WS_BASE;

function resetSource() {
  delete store[cfg24.STORAGE.GEMINI_SOURCE];
  delete store[cfg24.STORAGE.RELAY_URL];
  byId.apiKey.value = "";
  byId.keyPanel.classList.remove("open");
  byId.settingsPanel.classList.remove("open");
  byId.settingsNote.textContent = "";
  byId.settingsNote.hidden = true;
  byId.sessionNote.textContent = "";
  byId.sessionNote.hidden = true;
  byId.sourceSelect.value = "relay";
  src.setSaved("relay");
  src.setRelayUrl("");
  src.setSession({ wantRunning: false, everReady: false, fails: 0 });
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
  await checkAsync("v0.24 defaults: translate-via relay, live still needs a key, storage keys", async function () {
    assert.strictEqual(cfg24.DEFAULT_GEMINI_SOURCE, "relay");
    assert.strictEqual(cfg24.STORAGE.GEMINI_SOURCE, "cfn_gemini_source_v1");
    assert.strictEqual(cfg24.STORAGE.RELAY_URL, "cfn_relay_url_v1");
    assert.strictEqual(cfg24.STORAGE.API_KEY, "cfn_gemini_api_key_v01");
    assert.strictEqual(cfg24.DEFAULT_RELAY_URL, DEFAULT_RELAY);
    assert.strictEqual(src.readSavedSource(), "relay");
  });

  await checkAsync("live WS always goes to Google with key=, never to the relay", async function () {
    const u = src.liveWsUrl(FAKE_KEY);
    assert.strictEqual(u, GOOGLE_WS + "?key=" + FAKE_KEY);
    assert.ok(u.indexOf("debian") === -1 && u.indexOf("relay") === -1, "live URL must not be the relay");
    assert.ok(u.indexOf("generativelanguage.googleapis.com") !== -1);
    /* even if the saved source is relay, live still uses the key on Google */
    src.setSaved("relay");
    assert.strictEqual(src.liveWsUrl(FAKE_KEY), GOOGLE_WS + "?key=" + encodeURIComponent(FAKE_KEY));
    src.setRelayUrl("https://debian.tail94ffdb.ts.net/server/relay/gemini");
    assert.strictEqual(src.liveWsUrl(FAKE_KEY).indexOf("debian") === -1, true);
  });

  await checkAsync("chat URL: relay has no key=; key source talks to Google", async function () {
    assert.strictEqual(
      src.chatUrl("relay", "gemini-3.5-flash-lite", FAKE_KEY),
      DEFAULT_RELAY + "/v1beta/models/gemini-3.5-flash-lite:generateContent"
    );
    assert.ok(src.chatUrl("relay", "m", FAKE_KEY).indexOf("key=") === -1);
    assert.ok(src.chatUrl("relay", "m", FAKE_KEY).indexOf(FAKE_KEY) === -1);
    assert.strictEqual(
      src.chatUrl("key", "gemini-3.5-flash-lite", "abc"),
      "https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent?key=abc"
    );
  });

  await checkAsync("Start without a key: Settings + Key panel, message only in Settings, not on the caption screen", async function () {
    let fetched = 0;
    sandbox.fetch = function () {
      fetched++;
      return Promise.reject(new TypeError("offline"));
    };
    await src.startSession({}); /* page load: no panel, no homepage error */
    assert.strictEqual(src.settingsNote(), "");
    assert.strictEqual(src.sessionNote(), "");
    assert.ok(!src.keyPanelOpen(), "no Key prompt on load");
    assert.ok(!src.settingsOpen(), "Settings stays closed on load");
    assert.strictEqual(fetched, 0, "Start must not health-check the relay for live captions");
    await src.startSession({ promptKey: true });
    assert.ok(src.keyPanelOpen(), "Start button opens the Key panel");
    assert.ok(src.settingsOpen(), "Start button opens Settings");
    assert.strictEqual(src.settingsNote(), TEXT24.addKeyFirst);
    assert.strictEqual(src.sessionNote(), "", "no error on the caption screen / top bar");
    assert.ok(src.settingsNoteHidden() === false);
    assert.strictEqual(fetched, 0);
    assert.strictEqual(src.saved(), "relay");
  });

  await checkAsync("Start with a key: no relay health check, even when Translate via is MOAB relay", async function () {
    byId.apiKey.value = FAKE_KEY;
    src.setSaved("relay");
    let fetched = 0;
    sandbox.fetch = function (url) {
      fetched++;
      return Promise.reject(new TypeError("should not be called: " + url));
    };
    await src.startSession({ promptKey: true });
    assert.strictEqual(fetched, 0, "live Start must not call the relay");
    assert.strictEqual(src.sessionNote(), "", "no error banner on the caption screen");
    /* test env has no mic, so Start ends with a Settings error, not a homepage one */
    assert.ok(src.settingsNote() === TEXT24.micDenied || src.settingsNote() === "");
    if (src.settingsNote() === TEXT24.micDenied) {
      assert.ok(src.settingsOpen());
    }
  });

  await checkAsync("chooseTranslateSource: relay ok / key fallback / no key; does not change the saved choice", async function () {
    sandbox.fetch = function () {
      return healthResponse(200, { ok: true, key_configured: true });
    };
    assert.strictEqual((await src.chooseSource()).source, "relay");
    sandbox.fetch = function () {
      return healthResponse(200, { ok: true, key_configured: false });
    };
    byId.apiKey.value = FAKE_KEY;
    let pick = await src.chooseSource();
    assert.strictEqual(pick.source, "key");
    assert.strictEqual(pick.note, TEXT24.relayFallback);
    assert.strictEqual(src.saved(), "relay", "saved choice must not change");
    byId.apiKey.value = "";
    pick = await src.chooseSource();
    assert.strictEqual(pick.source, "");
    assert.strictEqual(pick.error, TEXT24.relayNoKey);
    src.setSaved("key");
    let called = false;
    sandbox.fetch = function () {
      called = true;
      return Promise.reject(new Error("should not be called"));
    };
    assert.strictEqual((await src.chooseSource()).source, "key");
    assert.strictEqual(called, false);
  });

  await checkAsync("Translate via select: choice is saved; relay URL saved and validated", async function () {
    byId.sourceSelect.value = "key";
    src.onSourceChange();
    assert.strictEqual(src.saved(), "key");
    assert.strictEqual(store[cfg24.STORAGE.GEMINI_SOURCE], "key");
    byId.sourceSelect.value = "relay";
    src.onSourceChange();
    assert.strictEqual(store[cfg24.STORAGE.GEMINI_SOURCE], "relay");
    byId.relayUrl.value = "http://localhost:9999/server/relay/gemini/";
    assert.strictEqual(src.saveRelayUrl(), true);
    assert.strictEqual(store[cfg24.STORAGE.RELAY_URL], "http://localhost:9999/server/relay/gemini");
    byId.relayUrl.value = "nope";
    assert.strictEqual(src.saveRelayUrl(), false);
    byId.relayUrl.value = "";
    assert.strictEqual(src.saveRelayUrl(), true);
    assert.strictEqual(src.relayBase(), DEFAULT_RELAY);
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
    assert.strictEqual(seen.length, 1);
    assert.ok(seen[0].indexOf(DEFAULT_RELAY + "/v1beta/models/") === 0, seen[0]);
    assert.ok(seen[0].indexOf("key=") === -1);
    assert.strictEqual(b1.outBox.value, "namaste");
    byId.apiKey.value = FAKE_KEY;
    src.setSession({ source: "key" });
    await src.translateWindow(makeBlk(), true, false);
    assert.ok(seen[1].indexOf("https://generativelanguage.googleapis.com/") === 0);
    assert.ok(seen[1].indexOf("?key=" + FAKE_KEY) !== -1);
  });

  await checkAsync("translate via relay 503 + saved key: fallback to the key, error stays in Settings", async function () {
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
    assert.ok(seen.length >= 2, "relay fail should retry on the key");
    assert.ok(seen[0].indexOf("debian") !== -1);
    assert.ok(seen[1].indexOf("generativelanguage.googleapis.com") !== -1);
    assert.strictEqual(blk.outBox.value, "hello");
    assert.strictEqual(src.settingsNote(), TEXT24.relayFallback);
    assert.strictEqual(src.sessionNote(), "", "no error on the caption screen");
    assert.strictEqual(src.saved(), "relay");
  });

  await checkAsync("translate via relay 503, no key: Settings error, caption block stays empty", async function () {
    src.setSession({ source: "relay" });
    sandbox.fetch = function () {
      return healthResponse(503, undefined);
    };
    const blk = { lines: [{ source: "hello" }], pending: true, outBox: makeEl("out"), text: "hello" };
    await src.translateWindow(blk, true, false);
    assert.strictEqual(blk.outBox.value, "", "do not write the error onto the caption block");
    assert.ok(src.settingsNote().length > 0);
    assert.strictEqual(src.sessionNote(), "");
  });

  await checkAsync("setStatus bad: Settings note only, sessionNote / homepage stay empty", async function () {
    /* startSession already uses setSettingsNote; also check the test hook after a key error */
    await src.startSession({ promptKey: true });
    assert.strictEqual(src.settingsNote(), TEXT24.addKeyFirst);
    assert.strictEqual(src.sessionNote(), "");
    /* #status in the real page has the hidden attribute and setStatus never unhides it */
  });

  console.log("");
  console.log(passed + " passed, " + failed + " failed");
  if (failed) process.exit(1);
})();
