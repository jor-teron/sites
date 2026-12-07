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
  assert.strictEqual(byId.gainValue.textContent, "1.5\u00d7");
  g.set(2, true);
  delete store[cfg.STORAGE.MIC_GAIN];
});

/* ---- v0.23: Gemini source (MOAB relay default, My API key, auto fallback) ---- */
const src = api.source;
const cfg23 = sandbox.window.CFN_CONFIG;
const TEXT23 = cfg23.TEXT;
const FAKE_KEY = "TESTKEY-not-a-real-key-123";
const DEFAULT_RELAY = "https://debian.tail94ffdb.ts.net/server/relay/gemini";

function resetSource() {
  delete store[cfg23.STORAGE.GEMINI_SOURCE];
  delete store[cfg23.STORAGE.RELAY_URL];
  byId.apiKey.value = "";
  byId.keyPanel.classList.remove("open");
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

function tick(ms) {
  return new Promise(function (resolve) {
    setTimeout(resolve, ms || 5);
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
  await checkAsync("v0.23 defaults: source relay, storage keys, default relay URL", async function () {
    assert.strictEqual(cfg23.DEFAULT_GEMINI_SOURCE, "relay");
    assert.strictEqual(cfg23.STORAGE.GEMINI_SOURCE, "cfn_gemini_source_v1");
    assert.strictEqual(cfg23.STORAGE.RELAY_URL, "cfn_relay_url_v1");
    assert.strictEqual(cfg23.STORAGE.API_KEY, "cfn_gemini_api_key_v01");
    assert.strictEqual(cfg23.DEFAULT_RELAY_URL, DEFAULT_RELAY);
    assert.strictEqual(src.readSavedSource(), "relay");
    store[cfg23.STORAGE.GEMINI_SOURCE] = "key";
    assert.strictEqual(src.readSavedSource(), "key");
    store[cfg23.STORAGE.GEMINI_SOURCE] = "junk";
    assert.strictEqual(src.readSavedSource(), "relay");
  });

  await checkAsync("URL builders: relay URLs carry no key=, key URLs do", async function () {
    assert.strictEqual(src.relayBase(), DEFAULT_RELAY);
    assert.strictEqual(src.liveWsUrl("relay", FAKE_KEY), "wss://debian.tail94ffdb.ts.net/server/relay/gemini/ws");
    assert.strictEqual(
      src.chatUrl("relay", "gemini-3.5-flash-lite", FAKE_KEY),
      DEFAULT_RELAY + "/v1beta/models/gemini-3.5-flash-lite:generateContent"
    );
    ["liveWsUrl", "chatUrl"].forEach(function (fn) {
      const u = fn === "liveWsUrl" ? src.liveWsUrl("relay", FAKE_KEY) : src.chatUrl("relay", "m", FAKE_KEY);
      assert.ok(u.indexOf("key=") === -1 && u.indexOf(FAKE_KEY) === -1, "relay URL leaks a key: " + fn);
    });
    assert.strictEqual(
      src.liveWsUrl("key", "abc"),
      cfg23.WS_BASE + "?key=abc"
    );
    assert.strictEqual(
      src.chatUrl("key", "gemini-3.5-flash-lite", "abc"),
      "https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent?key=abc"
    );
    src.setRelayUrl("http://127.0.0.1:9999/server/relay/gemini/");
    assert.strictEqual(src.relayBase(), "http://127.0.0.1:9999/server/relay/gemini");
    assert.strictEqual(src.liveWsUrl("relay", ""), "ws://127.0.0.1:9999/server/relay/gemini/ws");
    assert.strictEqual(src.cleanRelayUrl("ftp://x"), "");
    assert.strictEqual(src.cleanRelayUrl("https://h/p?key=1"), "");
    assert.strictEqual(src.cleanRelayUrl("not a url"), "");
    assert.strictEqual(src.cleanRelayUrl("  https://h/p//  "), "https://h/p");
  });

  await checkAsync("checkRelay: ok, no key, off, origin, offline, hang", async function () {
    let asked = "";
    sandbox.fetch = function (url) {
      asked = url;
      return healthResponse(200, { ok: true, key_configured: true });
    };
    assert.deepStrictEqual(JSON.parse(JSON.stringify(await src.checkRelay())), { ok: true });
    assert.strictEqual(asked, DEFAULT_RELAY + "/health");
    sandbox.fetch = function () {
      return healthResponse(200, { ok: true, key_configured: false });
    };
    assert.strictEqual((await src.checkRelay()).reason, "nokey");
    sandbox.fetch = function () {
      return healthResponse(503, undefined); /* plain text "module off" */
    };
    assert.strictEqual((await src.checkRelay()).reason, "off");
    sandbox.fetch = function () {
      return healthResponse(403, { error: "origin not allowed" });
    };
    assert.strictEqual((await src.checkRelay()).reason, "origin");
    sandbox.fetch = function () {
      return healthResponse(502, { error: "x" });
    };
    assert.strictEqual((await src.checkRelay()).reason, "offline");
    sandbox.fetch = function () {
      return Promise.reject(new TypeError("network"));
    };
    assert.strictEqual((await src.checkRelay()).reason, "offline");
    sandbox.fetch = function () {
      return new Promise(function () {}); /* never answers */
    };
    const t0 = Date.now();
    assert.strictEqual((await src.checkRelay()).reason, "offline");
    assert.ok(Date.now() - t0 < 6000, "health check timed out too late");
  });

  await checkAsync("chooseSource: relay ok / key fallback / no key / saved key source", async function () {
    sandbox.fetch = function () {
      return healthResponse(200, { ok: true, key_configured: true });
    };
    assert.strictEqual((await src.chooseSource()).source, "relay");
    sandbox.fetch = function () {
      return Promise.reject(new TypeError("offline"));
    };
    byId.apiKey.value = FAKE_KEY;
    let pick = await src.chooseSource();
    assert.strictEqual(pick.source, "key");
    assert.strictEqual(pick.note, TEXT23.relayFallback);
    assert.strictEqual(src.saved(), "relay", "saved choice must not change");
    byId.apiKey.value = "";
    pick = await src.chooseSource();
    assert.strictEqual(pick.source, "");
    assert.strictEqual(pick.error, TEXT23.relayUnavailable);
    src.setSaved("key");
    let called = false;
    sandbox.fetch = function () {
      called = true;
      return Promise.reject(new Error("should not be called"));
    };
    assert.strictEqual((await src.chooseSource()).source, "key");
    assert.strictEqual(called, false, "key source must not touch the relay");
  });

  await checkAsync("Start, relay down, key saved: starts on the key, saved choice kept, short note", async function () {
    byId.apiKey.value = FAKE_KEY;
    sandbox.fetch = function () {
      return Promise.reject(new TypeError("offline"));
    };
    await src.startSession({ promptKey: true });
    assert.strictEqual(src.session(), "key");
    assert.strictEqual(src.saved(), "relay");
    assert.strictEqual(store[cfg23.STORAGE.GEMINI_SOURCE], undefined, "fallback must not save a choice");
    assert.strictEqual(src.note(), "MOAB relay unavailable, using your API key");
    assert.ok(!byId.keyPanel.classList.contains("open"), "no Key panel when the key works");
  });

  await checkAsync("Start, relay key_configured false / module off, key saved: key fallback", async function () {
    byId.apiKey.value = FAKE_KEY;
    sandbox.fetch = function () {
      return healthResponse(200, { ok: true, key_configured: false });
    };
    await src.startSession({});
    assert.strictEqual(src.session(), "key");
    src.setSession({ wantRunning: false });
    sandbox.fetch = function () {
      return healthResponse(503, undefined);
    };
    src.setSaved("relay");
    await src.startSession({});
    assert.strictEqual(src.session(), "key");
    assert.strictEqual(src.saved(), "relay");
  });

  await checkAsync("Start, relay down, no key: short error and the Key panel (button only)", async function () {
    sandbox.fetch = function () {
      return Promise.reject(new TypeError("offline"));
    };
    await src.startSession({}); /* page load: no panel */
    assert.strictEqual(src.note(), TEXT23.relayUnavailable);
    assert.ok(!byId.keyPanel.classList.contains("open"), "no Key prompt on load");
    await src.startSession({ promptKey: true }); /* Start button */
    assert.strictEqual(src.note(), TEXT23.relayUnavailable);
    assert.ok(byId.keyPanel.classList.contains("open"), "Start button offers the Key panel");
    assert.strictEqual(src.saved(), "relay");
  });

  await checkAsync("Start, relay ok, no key: stays on the relay, no note, no Key panel", async function () {
    sandbox.fetch = function () {
      return healthResponse(200, { ok: true, key_configured: true });
    };
    await src.startSession({});
    assert.strictEqual(src.session(), "relay");
    assert.strictEqual(src.note(), "");
    assert.ok(!byId.keyPanel.classList.contains("open"));
  });

  await checkAsync("Start with My API key and no key: no health call, no Key panel on load", async function () {
    src.setSaved("key");
    let called = false;
    sandbox.fetch = function () {
      called = true;
      return Promise.reject(new Error("no"));
    };
    await src.startSession({});
    assert.strictEqual(called, false);
    assert.ok(!byId.keyPanel.classList.contains("open"));
    await src.startSession({ promptKey: true });
    assert.ok(byId.keyPanel.classList.contains("open"));
  });

  await checkAsync("relay socket fails on first connect, key saved: falls back to the key", async function () {
    byId.apiKey.value = FAKE_KEY;
    let opened = 0;
    sandbox.openSocket = function () {
      opened++;
    };
    src.setSession({ source: "relay", wantRunning: true, everReady: false, fails: 0 });
    src.handleDisconnect({ preSetup: true, reason: "closed 1006" });
    assert.strictEqual(src.session(), "key");
    assert.strictEqual(src.saved(), "relay");
    assert.strictEqual(src.note(), TEXT23.relayFallback);
    await tick(20);
    assert.strictEqual(opened, 1, "reconnects once, on the key");
    delete sandbox.openSocket;
  });

  await checkAsync("relay reconnects: 3 failed tries in a row before the key takes over", async function () {
    byId.apiKey.value = FAKE_KEY;
    sandbox.openSocket = function () {};
    src.setSession({ source: "relay", wantRunning: true, everReady: true, fails: 0 });
    src.handleDisconnect({ preSetup: false, reason: "mid-session drop" });
    assert.strictEqual(src.session(), "relay", "a drop after ready keeps the relay");
    src.handleDisconnect({ preSetup: true, reason: "x" });
    src.handleDisconnect({ preSetup: true, reason: "x" });
    assert.strictEqual(src.session(), "relay");
    src.handleDisconnect({ preSetup: true, reason: "x" });
    assert.strictEqual(src.session(), "key");
    assert.strictEqual(src.saved(), "relay");
    delete sandbox.openSocket;
  });

  await checkAsync("relay reconnects, no key: keeps retrying (no give-up after it worked)", async function () {
    sandbox.openSocket = function () {};
    src.setSession({ source: "relay", wantRunning: true, everReady: true, fails: 0 });
    for (let i = 0; i < 5; i++) src.handleDisconnect({ preSetup: true, reason: "x" });
    assert.strictEqual(src.session(), "relay");
    assert.strictEqual(src.failAction({ preSetup: true }), "retry");
    delete sandbox.openSocket;
  });

  await checkAsync("relay first connect fails, no key: stops with the short relay error", async function () {
    src.setSession({ source: "relay", wantRunning: true, everReady: false, fails: 0 });
    src.handleDisconnect({ preSetup: true, reason: "closed 1006" });
    await tick(30);
    assert.strictEqual(src.note(), TEXT23.relayUnavailable);
    assert.strictEqual(src.session(), "relay");
  });

  await checkAsync("failAction ignores key sessions", async function () {
    src.setSession({ source: "key", everReady: false, fails: 0 });
    assert.strictEqual(src.failAction({ preSetup: true }), "retry");
  });

  await checkAsync("Gemini select: choice is saved; relay URL saved and validated", async function () {
    byId.sourceSelect.value = "key";
    src.onSourceChange();
    assert.strictEqual(src.saved(), "key");
    assert.strictEqual(store[cfg23.STORAGE.GEMINI_SOURCE], "key");
    byId.sourceSelect.value = "relay";
    src.onSourceChange();
    assert.strictEqual(store[cfg23.STORAGE.GEMINI_SOURCE], "relay");
    byId.relayUrl.value = "http://localhost:9999/server/relay/gemini/";
    assert.strictEqual(src.saveRelayUrl(), true);
    assert.strictEqual(store[cfg23.STORAGE.RELAY_URL], "http://localhost:9999/server/relay/gemini");
    byId.relayUrl.value = "nope";
    assert.strictEqual(src.saveRelayUrl(), false);
    assert.strictEqual(store[cfg23.STORAGE.RELAY_URL], "http://localhost:9999/server/relay/gemini");
    byId.relayUrl.value = "";
    assert.strictEqual(src.saveRelayUrl(), true);
    assert.strictEqual(store[cfg23.STORAGE.RELAY_URL], undefined);
    assert.strictEqual(src.relayBase(), DEFAULT_RELAY);
  });

  await checkAsync("translate: relay sends no key and needs none; key source adds ?key=", async function () {
    function makeBlk() {
      const box = makeEl("out");
      return { lines: [{ source: "hello" }], pending: true, outBox: box, text: "hello" };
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

  await checkAsync("translate via relay: 503 stops after one try (no model hammering)", async function () {
    let n = 0;
    sandbox.fetch = function () {
      n++;
      return healthResponse(503, undefined);
    };
    src.setSession({ source: "relay" });
    const blk = { lines: [{ source: "hello" }], pending: true, outBox: makeEl("out"), text: "hello" };
    await src.translateWindow(blk, true, false);
    assert.strictEqual(n, 1);
  });

  console.log("");
  console.log(passed + " passed, " + failed + " failed");
  if (failed) process.exit(1);
})();
