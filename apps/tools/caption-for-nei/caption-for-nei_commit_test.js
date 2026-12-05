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

console.log("");
console.log(passed + " passed, " + failed + " failed");
if (failed) process.exit(1);
