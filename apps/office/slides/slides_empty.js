/* ============================================================
   FILE: slides_empty.js
   PROJECT: Presentation
   ROLE: PN6 "no presentation open" state (Writer DW18, Spreadsheet SH40).
         File > Close and Delete end here. A fresh window starts here
         unless Hub Office ?new=1 asks for Untitled, a #drive=&file= link
         names a file, or standalone still has a last localStorage deck.
         No stage is shown; a centred panel offers New, Open... and Recent
         (Documents .hop via SLHop.list). The ribbon and stage are off, the
         Hub title is just "Presentation", and nothing is saved, so no stray
         Untitled .hop appears.
         Pure rules (next, canEdit, canWrite, bootMode, hashHasFile,
         keyAction, closeNeedsConfirm, closeDecision, flushWrites,
         recentRows, deckBlank) are tested in test-pn6-close.cjs;
         enter / leave touch the page.
   DEPENDS: (at run time) SLHop, SLSave, OfficeQuick. Load after
         slides_hop.js, before slides_app.js.
   ============================================================ */
(function (root) {
  'use strict';

  var E = {};

  /* The one flag. empty === true means no presentation is open. */
  E.state = { empty: false };

  /* File menu items that need a deck. New, Open deck, Import and Settings stay on. */
  E.MENU_OFF = ['rename', 'save', 'saveas', 'export', 'pptx', 'odp', 'png', 'pdf', 'print', 'printnotes', 'close', 'deldeck'];
  /* Parts of the window that are switched off (inert) while empty. */
  E.PARTS_OFF = ['of-ribbon', 'of-tabs', 'list', 'work', 'b-name', 'saved'];
  E.RECENT_MAX = 8;
  E.EXT = /\.(hop|pptx|odp)$/i;

  /* Transitions. close / delete / boot-empty → empty; new / open / blank / boot-* → a deck. */
  E.next = function next(state, action) {
    var cur = !!(state && state.empty);
    switch (action) {
      case 'close':
      case 'delete':
      case 'boot-empty':
        return { empty: true };
      case 'new':
      case 'open':
      case 'blank':
      case 'boot-file':
      case 'boot-blank':
        return { empty: false };
      default:
        return { empty: cur };
    }
  };

  E.canEdit = function canEdit(state) { return !(state && state.empty); };
  /* Autosave, Save, Save As and the leave-page flush write only when a deck is open. */
  E.canWrite = function canWrite(state) { return !(state && state.empty); };

  /* What a fresh window shows.
     o.officeNew: Hub Office ?new=1 tab → blank Untitled.
     o.hashFile: a #drive=&file= / Hub open-with link names a file → open it.
     o.hasLast: standalone still has a last (or newest) localStorage deck → restore it.
     Otherwise → empty. */
  E.bootMode = function bootMode(o) {
    o = o || {};
    if (o.officeNew) return 'blank';
    if (o.hashFile) return 'file';
    if (o.hasLast) return 'last';
    return 'empty';
  };

  /* True when the hash names a file Presentation can open. parse = FsRef.parse. */
  E.hashHasFile = function hashHasFile(hash, parse) {
    if (!hash || typeof parse !== 'function') return false;
    var ref = null;
    try { ref = parse(String(hash)); } catch (e) { ref = null; }
    return !!(ref && ref.name && E.EXT.test(String(ref.name)));
  };

  /* Keys while empty. null = let it through.
     'new' / 'open' run those; 'toast' = Save / Print with nothing open; 'block' = an edit key. */
  E.keyAction = function keyAction(state, ev) {
    if (!(state && state.empty) || !ev) return null;
    if (!(ev.ctrlKey || ev.metaKey) || ev.altKey) return null;
    var k = String(ev.key || '').toLowerCase();
    if (k === 'n' && !ev.shiftKey) return 'new';
    if (k === 'o' && !ev.shiftKey) return 'open';
    if (k === 's' || k === 'p') return 'toast';
    if ('zybiuejlkdhf'.indexOf(k) !== -1 && k.length === 1) return 'block';
    if (k === 'enter' || k === 'backspace' || k === 'delete') return 'block';
    return null;
  };

  /* SH40a-style: Close asks (Save As / Discard / Cancel) when the deck has
     edits and the save before Close cannot write them back (no file target).
     o.dirty: not blank. o.canSaveBack: flushWrites(...). */
  E.closeDecision = function closeDecision(o) {
    o = o || {};
    if (!o.dirty) return 'close';
    return o.canSaveBack ? 'close' : 'confirm';
  };

  /* Close asks first only when the flush cannot keep the edits:
     o.willWrite false (no bound .hop), o.blank false and o.changed true. */
  E.closeNeedsConfirm = function closeNeedsConfirm(o) {
    o = o || {};
    if (o.willWrite) return false;
    if (o.blank) return false;
    return !!o.changed;
  };

  /* Does the save before Close write the bound .hop?
     Only an already-picked file (handle) or a Hub Documents dest.
     Close never creates a new .hop. */
  E.flushWrites = function flushWrites(o) {
    o = o || {};
    var kind = o.destKind || '';
    return kind === 'handle' || kind === 'hub';
  };

  /* Recent rows for the panel: newest first (SLHop.list order), at most RECENT_MAX. */
  E.recentRows = function recentRows(rows, stem) {
    var s = typeof stem === 'function' ? stem : function (n) { return String(n || '').replace(/\.hop$/i, ''); };
    return (rows || []).filter(function (r) { return r && r.name; }).slice(0, E.RECENT_MAX)
      .map(function (r) { return { name: r.name, label: s(r.name) }; });
  };

  function richEmpty(v) {
    if (v == null || v === '') return true;
    if (typeof v === 'string') return !String(v).trim();
    if (typeof v === 'object') {
      var paras = v.paragraphs, i, p, j, r;
      if (Array.isArray(paras)) {
        for (i = 0; i < paras.length; i++) {
          p = paras[i];
          if (!p) continue;
          if (Array.isArray(p.runs)) {
            for (j = 0; j < p.runs.length; j++) {
              r = p.runs[j];
              if (r && String(r.text || '').trim()) return false;
            }
          } else if (p.text && String(p.text).trim()) return false;
        }
        return true;
      }
      if (v.text != null) return !String(v.text).trim();
    }
    return !String(v).trim();
  }

  /* True when there is nothing to keep: 0–1 slides and no title / body / notes / objects. */
  E.deckBlank = function deckBlank(deck) {
    if (!deck) return true;
    var slides = deck.slides || [];
    if (slides.length > 1) return false;
    if (!slides.length) return true;
    var s = slides[0] || {};
    if (!richEmpty(s.title) || !richEmpty(s.body) || !richEmpty(s.body2)) return false;
    if (String(s.notes || '').trim()) return false;
    if ((s.pics && s.pics.length) || (s.texts && s.texts.length) || (s.tboxes && s.tboxes.length)) return false;
    if ((s.shapes && s.shapes.length) || (s.tables && s.tables.length)) return false;
    return true;
  };

  E.isEmpty = function isEmpty() { return !!E.state.empty; };

  /* ----- Page side (not run under node) ----- */
  function el(id) { return root.document ? root.document.getElementById(id) : null; }
  function hooks() { return E.hooks || {}; }

  function setParts(off) {
    var doc = root.document;
    E.PARTS_OFF.forEach(function (id) {
      var n = el(id);
      if (!n) return;
      if (off) { n.setAttribute('inert', ''); n.setAttribute('aria-hidden', 'true'); }
      else { n.removeAttribute('inert'); n.removeAttribute('aria-hidden'); }
    });
    if (doc) {
      E.MENU_OFF.forEach(function (a) {
        var nodes = doc.querySelectorAll('#menu-deck [data-a="' + a + '"]');
        Array.prototype.forEach.call(nodes, function (b) {
          if (off) { b.disabled = true; b.setAttribute('aria-disabled', 'true'); }
          else { b.disabled = false; b.removeAttribute('aria-disabled'); }
        });
      });
    }
    var panel = el('empty-panel');
    if (panel) panel.hidden = !off;
    if (doc && doc.body) doc.body.classList.toggle('slides-empty', !!off);
  }

  /* Drop a #drive=&file= link so a restored Hub window does not reopen the closed file. */
  function clearFileHash() {
    var loc = root.location, hist = root.history;
    if (!loc || !hist || typeof hist.replaceState !== 'function' || !loc.hash) return;
    if (!E.hashHasFile(loc.hash, root.FsRef && root.FsRef.parse)) return;
    try { hist.replaceState(null, '', String(loc.href).split('#')[0]); } catch (e) {}
  }
  E.dropHash = clearFileHash;

  /* Show the empty state. The caller has already flushed the save. */
  E.enter = function enter(action) {
    var h = hooks();
    E.state = E.next(E.state, action || 'close');
    if (root.SLHop) {
      if (typeof root.SLHop.detach === 'function') root.SLHop.detach();
      root.SLHop.skipWrite = true;
      root.SLHop.autoName = '';
    }
    if (h.dummy) { try { h.dummy(); } catch (e) {} }
    /* boot-empty must keep the hash so openFromHash can still read it. */
    if (action !== 'boot-empty') clearFileHash();
    setParts(true);
    if (h.afterEnter) { try { h.afterEnter(action); } catch (e) {} }
    E.renderRecent();
    var nb = el('empty-new');
    if (nb && nb.focus) { try { nb.focus({ preventScroll: true }); } catch (e) { nb.focus(); } }
    if (root.OfficeQuick && root.OfficeQuick.refresh) { try { root.OfficeQuick.refresh(); } catch (e) {} }
    return true;
  };

  /* Leave the empty state before a deck is drawn (New, Open..., a recent file, a link). */
  E.leave = function leave(action) {
    if (!E.state.empty) return false;
    E.state = E.next(E.state, action || 'open');
    if (root.SLHop) root.SLHop.skipWrite = false;
    setParts(false);
    if (root.SLEdit && typeof root.SLEdit.fit === 'function') { try { root.SLEdit.fit(); } catch (e) {} }
    if (root.OfficeQuick && root.OfficeQuick.refresh) { try { root.OfficeQuick.refresh(); } catch (e) {} }
    return true;
  };

  /* Fill the panel's Recent list (Hub Documents .hop files, newest first). */
  E.renderRecent = function renderRecent() {
    var box = el('empty-recent');
    var hop = root.SLHop;
    if (!box || !root.document) return Promise.resolve();
    var pending = (hop && hop.list) ? Promise.resolve(hop.list()) : Promise.resolve([]);
    return pending.then(function (rows) {
      var list = E.recentRows(rows, hop && hop.stem);
      box.innerHTML = '';
      if (!list.length) {
        var hub = !!(hop && hop.inHub && hop.inHub() && hop.canLocal && hop.canLocal());
        var p = root.document.createElement('div');
        p.className = 'slides-empty-none';
        p.textContent = hub ? 'No .hop files in Documents' : 'No recent presentations here. Use Open... to pick a file.';
        box.appendChild(p);
        return;
      }
      list.forEach(function (r) {
        var b = root.document.createElement('button');
        b.type = 'button';
        b.className = 'slides-empty-item';
        b.title = 'Open ' + r.label;
        b.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 5h9l3 3v11H4z"/><path d="M13 5v4h4"/></svg>';
        var span = root.document.createElement('span');
        span.textContent = r.label;
        b.appendChild(span);
        b.addEventListener('click', function () { if (hop && hop.openName) hop.openName(r.name); });
        box.appendChild(b);
      });
    }).catch(function () { box.innerHTML = ''; });
  };

  /* Panel buttons and the empty-state keys. */
  E.bind = function bind(h) {
    if (h) E.hooks = h;
    var doc = root.document;
    if (!doc) return;
    var nb = el('empty-new'), ob = el('empty-open');
    if (nb) nb.addEventListener('click', function () { if (E.hooks && E.hooks.newHere) E.hooks.newHere(); });
    if (ob) ob.addEventListener('click', function () { if (E.hooks && E.hooks.openFile) E.hooks.openFile(); });
    /* Window capture, before OfficeQuick and the editor see the key. */
    root.addEventListener('keydown', function (ev) {
      var a = E.keyAction(E.state, ev);
      if (!a) return;
      ev.preventDefault();
      if (ev.stopImmediatePropagation) ev.stopImmediatePropagation();
      if (ev.repeat) return;
      if (a === 'new' && E.hooks && E.hooks.newHere) E.hooks.newHere();
      else if (a === 'open' && E.hooks && E.hooks.openFile) E.hooks.openFile();
      else if (a === 'toast' && String(ev.key || '').toLowerCase() !== 'p') {
        if (E.hooks && E.hooks.toast) E.hooks.toast('No presentation open');
      }
    }, true);
    if (E.state.empty) { setParts(true); E.renderRecent(); }
  };

  if (typeof module === 'object' && module.exports) module.exports = E;
  if (root) root.SLEmpty = E;
})(typeof window !== 'undefined' ? window : (typeof globalThis !== 'undefined' ? globalThis : this));
