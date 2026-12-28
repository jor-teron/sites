/* ============================================================
   FILE: modules/writer-history.js
   DF25: was modules/draftly-history.js (global Draftly is now Writer).
   PROJECT: Writer
   ROLE: App-managed undo / redo. Pagination and Shift+Enter
         change the DOM outside the browser's own history, so
         Writer keeps whole-document snapshots instead.
   DEPENDS: config, editor, pages, flow, storage, ui, lists
   ISOLATION: Wraps editor / list commands to checkpoint first.
              If a module is missing, that wrap is skipped.
   ============================================================ */

/* Shared namespace. */
/* (before DF25) var Draftly = window.Draftly || {}; window.Draftly = Draftly; */
var Writer = window.Writer || {};
window.Writer = Writer;

Writer.history = {};

/* Steps kept, byte budget for history strings/dead images, and typing pause. */
Writer.history.limit = 100;
Writer.history.maxBytes = 16 * 1024 * 1024;
Writer.history.typingMs = 450;

Writer.history._minAssetLen = 256;
Writer.history._tokPrefix = 'data:writer-asset;id=' + Math.random().toString(36).slice(2, 8) + '-';
Writer.history._tokRe = new RegExp(Writer.history._tokPrefix + '(\\d+)', 'g');
Writer.history._imgRe = /data:image\/[a-z0-9.+-]+;base64,[A-Za-z0-9+\/=]+/gi;
Writer.history._assets = new Map();
Writer.history._assetIds = new Map();
Writer.history._nextAssetId = 1;

Writer.history.undoStack = [];
Writer.history.redoStack = [];
Writer.history.current = null;
Writer.history.timer = null;
Writer.history.applying = false;
Writer.history.dirty = false;
Writer.history._pendingCount = 0;
Writer.history._pendingNext = false;

/* Replace large embedded data:image URLs with lightweight session tokens so
   snapshots never duplicate megabytes of base64 image data. */
Writer.history.dehydrate = function dehydrate(html) {
  var h = Writer.history;
  if (!html || html.length < h._minAssetLen || !/data:image\//i.test(html)) return html;
  return html.replace(h._imgRe, function (m) {
    if (m.length < h._minAssetLen) return m;
    var id = h._assetIds.get(m);
    if (!id) {
      id = h._nextAssetId++;
      h._assetIds.set(m, id);
      h._assets.set(id, m);
    }
    return h._tokPrefix + id;
  });
};

/* Restore embedded data:image URLs before writing a snapshot back to the DOM. */
Writer.history.hydrate = function hydrate(html) {
  var h = Writer.history;
  if (!html || !h._assets.size || html.indexOf(h._tokPrefix) === -1) return html;
  h._tokRe.lastIndex = 0;
  return html.replace(h._tokRe, function (m, id) {
    var val = h._assets.get(Number(id));
    return val != null ? val : m;
  });
};

/* Collect asset IDs referenced inside a list of snapshot objects. */
Writer.history._collectAssetIds = function _collectAssetIds(html, into) {
  var h = Writer.history;
  if (!html || !h._assets.size || html.indexOf(h._tokPrefix) === -1) return;
  h._tokRe.lastIndex = 0;
  var m;
  while ((m = h._tokRe.exec(html))) into.add(Number(m[1]));
};

/* Free stored base64 images no longer referenced by any live snapshot. */
Writer.history.pruneAssets = function pruneAssets() {
  var h = Writer.history;
  if (!h._assets.size) return;
  var live = new Set();
  var i;
  if (h.current) h._collectAssetIds(h.current.html, live);
  for (i = 0; i < h.undoStack.length; i++) h._collectAssetIds(h.undoStack[i].html, live);
  for (i = 0; i < h.redoStack.length; i++) h._collectAssetIds(h.redoStack[i].html, live);
  h._assets.forEach(function (val, id) {
    if (!live.has(id)) {
      h._assets.delete(id);
      h._assetIds.delete(val);
    }
  });
};

/* Estimate UTF-16 bytes of dead images referenced only in undo/redo stacks. */
Writer.history._deadAssetBytes = function _deadAssetBytes() {
  var h = Writer.history;
  if (!h._assets.size) return 0;
  var currentIds = new Set();
  var stackIds = new Set();
  var i;
  if (h.current) h._collectAssetIds(h.current.html, currentIds);
  for (i = 0; i < h.undoStack.length; i++) h._collectAssetIds(h.undoStack[i].html, stackIds);
  for (i = 0; i < h.redoStack.length; i++) h._collectAssetIds(h.redoStack[i].html, stackIds);
  var bytes = 0;
  stackIds.forEach(function (id) {
    if (currentIds.has(id)) return;
    var val = h._assets.get(id);
    if (val) bytes += val.length * 2;
  });
  return bytes;
};

/* Enforce step count and memory budget on undoStack, then prune orphan images. */
Writer.history.trim = function trim() {
  var h = Writer.history;
  var dropped = false;
  var i;
  while (h.undoStack.length > h.limit) {
    h.undoStack.shift();
    dropped = true;
  }
  if (h.undoStack.length > 1) {
    var strBytes = 0;
    for (i = 0; i < h.undoStack.length; i++) strBytes += h.undoStack[i].html.length * 2;
    for (i = 0; i < h.redoStack.length; i++) strBytes += h.redoStack[i].html.length * 2;
    var deadBytes = h._deadAssetBytes();
    while (h.undoStack.length > 1 && (strBytes + deadBytes) > h.maxBytes) {
      var old = h.undoStack.shift();
      strBytes -= old.html.length * 2;
      dropped = true;
      if (h._assets.size && old.html.indexOf(h._tokPrefix) !== -1) {
        deadBytes = h._deadAssetBytes();
      }
    }
  }
  if (dropped && h._assets.size) h.pruneAssets();
};

/* Caret as a character offset across all pages (text + <br> = 1). */
Writer.history.caretOffset = function caretOffset() {
  var sel = window.getSelection();
  if (!sel || !sel.rangeCount) return null;
  var r = sel.getRangeAt(0);
  if (!Writer.editor.isInEditor(r.startContainer)) return null;
  var eds = Writer.flow.editors();
  var count = 0;
  var i, w, n, inEd;
  var probe = document.createRange();
  for (i = 0; i < eds.length; i++) {
    inEd = eds[i].contains(r.startContainer);
    w = document.createTreeWalker(eds[i], NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
    while ((n = w.nextNode())) {
      if (n.nodeType === 3) {
        if (inEd) {
          if (n === r.startContainer) return count + r.startOffset;
          probe.selectNode(n);
          if (probe.compareBoundaryPoints(Range.START_TO_START, r) > 0) return count;
        }
        count += n.nodeValue.length;
      } else if (n.tagName === 'BR') {
        if (inEd) {
          probe.selectNode(n);
          if (probe.compareBoundaryPoints(Range.START_TO_START, r) >= 0) return count;
        }
        count += 1;
      }
    }
    if (inEd) return count;
  }
  return count;
};

/* Put the caret at a saved character offset after reflow. */
Writer.history.setCaret = function setCaret(offset) {
  var eds = Writer.flow.editors();
  if (!eds.length) return;
  var target = eds[0];
  var node = null;
  var pos = 0;
  var left = offset == null ? 0 : offset;
  var i, w, n, last = null;
  for (i = 0; i < eds.length && !node; i++) {
    w = document.createTreeWalker(eds[i], NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
    while ((n = w.nextNode())) {
      if (n.nodeType === 3) {
        last = { node: n, pos: n.nodeValue.length, ed: eds[i] };
        if (left <= n.nodeValue.length) { node = n; pos = left; target = eds[i]; break; }
        left -= n.nodeValue.length;
      } else if (n.tagName === 'BR') {
        if (left === 0) {
          node = n.parentNode;
          pos = Array.prototype.indexOf.call(node.childNodes, n);
          target = eds[i];
          break;
        }
        left -= 1;
        last = { node: n.parentNode, pos: Array.prototype.indexOf.call(n.parentNode.childNodes, n) + 1, ed: eds[i] };
      }
    }
  }
  if (!node && last) { node = last.node; pos = last.pos; target = last.ed; }
  try {
    target.focus({ preventScroll: true });
    var sel = window.getSelection();
    if (node) sel.collapse(node, pos);
    else sel.collapse(target, 0);
  } catch (e) {}
  Writer.editor.activeEditor = target;
  Writer.editor.saveSelection();
};

/* Snapshot of the whole document (images deduplicated into session asset map). */
Writer.history.snapshot = function snapshot() {
  return {
    html: Writer.history.dehydrate(Writer.pages.combinedHtml()),
    caret: Writer.history.caretOffset()
  };
};

/* Enable / disable the toolbar buttons. */
Writer.history.sync = function sync() {
  var u = document.getElementById('undoBtn');
  var r = document.getElementById('redoBtn');
  if (u) u.disabled = !Writer.history.canUndo();
  if (r) r.disabled = !Writer.history.redoStack.length;
};

Writer.history.canUndo = function canUndo() {
  if (Writer.history.undoStack.length) return true;
  return !!(Writer.history.dirty && Writer.history.timer && Writer.history.current);
};

/* Record the document now if it differs from the last step. */
Writer.history.commit = function commit() {
  var h = Writer.history;
  clearTimeout(h.timer);
  h.timer = null;
  h.dirty = false;
  if (h.applying || !Writer.app || !Writer.app.ready) { h._pendingNext = false; return; }
  var snap = h.snapshot();
  if (!h.current) {
    h.current = snap;
    h._pendingCount = 0;
    h._pendingNext = false;
    h.sync();
    return;
  }
  if (snap.html === h.current.html) {
    h.current.caret = snap.caret;
    h._pendingNext = false;
    h.sync();
    return;
  }
  h.undoStack.push(h.current);
  if (h._pendingNext) h._pendingCount++;
  else h._pendingCount = 0;
  h._pendingNext = false;
  var hadRedoAssets = h._assets.size > 0 && h.redoStack.length > 0;
  h.redoStack = [];
  h.current = snap;
  h.trim();
  if (hadRedoAssets && h._assets.size) h.pruneAssets();
  h.sync();
};

/* Drop redundant undo step(s) created purely by abandoned pending style spans,
   without serializing the whole document via combinedHtml(). */
Writer.history.dropPendingStep = function dropPendingStep() {
  var h = Writer.history;
  if (h.applying || h.dirty || !h._pendingCount || !h.undoStack.length) return false;
  var n = Math.min(h._pendingCount, h.undoStack.length);
  var restored = null;
  while (n > 0) {
    restored = h.undoStack.pop();
    n--;
  }
  h._pendingCount = 0;
  h._pendingNext = false;
  if (restored) {
    h.current = restored;
    h.current.caret = h.caretOffset();
  }
  if (h._assets.size) h.pruneAssets();
  h.sync();
  return true;
};

/* Before a command: close the pending typing step. */
Writer.history.checkpoint = function checkpoint() {
  Writer.history.commit();
};

/* After typing: group keystrokes into one step. */
Writer.history.schedule = function schedule() {
  var h = Writer.history;
  if (h.applying) return;
  h.dirty = true;
  if (!h._pendingNext) h._pendingCount = 0;
  clearTimeout(h.timer);
  h.timer = setTimeout(h.commit, h.typingMs);
  h.sync();
};

/* Forget all steps (open, new, delete-switch). */
Writer.history.reset = function reset() {
  var h = Writer.history;
  clearTimeout(h.timer);
  h.timer = null;
  h.dirty = false;
  h._pendingCount = 0;
  h._pendingNext = false;
  h.undoStack = [];
  h.redoStack = [];
  h._assets.clear();
  h._assetIds.clear();
  h._nextAssetId = 1;
  h.current = (Writer.app && Writer.app.ready) ? h.snapshot() : null;
  h.sync();
};

/* Load a snapshot, reflow, restore the caret, mark dirty. */
Writer.history.apply = function apply(snap) {
  var h = Writer.history;
  h.applying = true;
  try {
    Writer.pages.rebuildSinglePage();
    var editor = Writer.pages.firstEditor();
    editor.innerHTML = h.hydrate(snap.html) || Writer.config.defaultHtml;
    Writer.editor.stripMarks(editor);
    Writer.flow.caret = null;
    Writer.pages.layoutAll();
    h.setCaret(snap.caret);
    if (Writer.ui) Writer.ui.updateToolbarState();
  } catch (err) {
    console.warn('writer: history apply failed', err);
  }
  h.applying = false;
  /* Dirty: autosave on the normal input timer. */
  if (Writer.app && Writer.app.ready) {
    clearTimeout(Writer.app.inputTimer);
    Writer.app.inputTimer = setTimeout(function () {
      Writer.storage.save();
    }, Writer.config.inputDebounceMs);
  }
  h.sync();
};

Writer.history.undo = function undo() {
  var h = Writer.history;
  h.commit();
  if (!h.undoStack.length) return false;
  h._pendingCount = 0;
  h._pendingNext = false;
  h.redoStack.push(h.current);
  h.current = h.undoStack.pop();
  h.apply(h.current);
  return true;
};

Writer.history.redo = function redo() {
  var h = Writer.history;
  h.commit();
  if (!h.redoStack.length) return false;
  h._pendingCount = 0;
  h._pendingNext = false;
  h.undoStack.push(h.current);
  h.current = h.redoStack.pop();
  h.trim();
  h.apply(h.current);
  return true;
};

/* Wrap one command so it starts a fresh step. */
Writer.history.wrap = function wrap(obj, name) {
  if (!obj || typeof obj[name] !== 'function') return;
  var orig = obj[name];
  obj[name] = function () {
    Writer.history.checkpoint();
    var out = orig.apply(this, arguments);
    Writer.history.commit();
    return out;
  };
};

/* Keys, beforeinput, input and toolbar. */
Writer.history.init = function init() {
  var h = Writer.history;
  var e;
  /* (before DW23) var list = ['execCmd', 'setFontFamily', 'applyFontSize', 'onPaste', 'insertLineBreak', 'setScript']; */
  /* (before DW24) var list = ['execCmd', 'setFontFamily', 'applyFontSize', 'onPaste', 'insertLineBreak', 'insertParagraph', 'setScript']; */
  var list = ['execCmd', 'setFontFamily', 'applyFontSize', 'onPaste', 'insertLineBreak', 'insertParagraph', 'setAlign', 'setScript'];
  for (e = 0; e < list.length; e++) h.wrap(Writer.editor, list[e]);
  h.wrap(Writer.lists, 'apply');
  h.wrap(Writer.lists, 'applySuffix');

  /* HO1: Ctrl/Cmd+Z, Ctrl+Y, Ctrl/Cmd+Shift+Z go through ../shared/office-quick.js (writer-quick.js). */

  document.addEventListener('beforeinput', function (ev) {
    if (!Writer.editor.isInEditor(ev.target)) return;
    if (ev.inputType === 'historyUndo') { ev.preventDefault(); h.undo(); }
    else if (ev.inputType === 'historyRedo') { ev.preventDefault(); h.redo(); }
  }, true);

  document.addEventListener('input', function (ev) {
    if (!Writer.editor.isInEditor(ev.target)) return;
    var t = ev.inputType || '';
    if (/^(insertText|insertCompositionText|deleteContent|deleteWord|deleteSoftLine|deleteHardLine)/.test(t) || !t) h.schedule();
    else h.commit();
  });

  var bind = function (id, fn) {
    var b = document.getElementById(id);
    if (!b) return;
    b.addEventListener('mousedown', function (ev) { ev.preventDefault(); });
    b.addEventListener('click', function (ev) { ev.preventDefault(); fn(); });
  };
  bind('undoBtn', h.undo);
  bind('redoBtn', h.redo);
  h.sync();
};

Writer.history.init();
