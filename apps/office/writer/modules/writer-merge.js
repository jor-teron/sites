/* ============================================================
   FILE: modules/writer-merge.js
   DF25: was modules/draftly-merge.js (global Draftly is now Writer).
   PROJECT: Writer
   ROLE: Mail merge engine (CSV, Excel .xlsx since MM3, Spreadsheet .hos since MM8). No ribbon / DOM wiring here
         (that is writer-merge-ui.js).
         - state: the table (header, rows) of the CSV or of one sheet, current row, settings
         - data sources: Hub drive (shared/fs, no picker), picked file handle, file input
         - placeholders {{Column Name}} (trimmed, case-insensitive), {{#}} = row number
         - merged HTML of a row (values are inserted as text, never as HTML)
         - file names: pattern, safe characters, de-duplication
         - settings in localStorage (namespaced key writer_merge_settings)
   DEPENDS: Writer.csv, Writer.xlsx, Writer.hos (MM8), Writer.flow / pages / editor (for the document HTML)
   ============================================================ */

/* (before DF25) var Draftly = window.Draftly || {}; window.Draftly = Draftly; */
var Writer = window.Writer || {};
window.Writer = Writer;

Writer.merge = {
  settingsKey: 'writer_merge_settings',   /* (before DF25) settingsKey: 'draftly_merge_settings', */
  pollMs: 3000,
  maxRowsExport: 2000,       /* hard cap for "Export all" */
  confirmRows: 200,          /* ask before exporting more rows than this */
  rowToken: '#',             /* {{#}} = 1-based row number */
  /* (before MM8) data: null,                /* { name, kind: 'csv'|'xlsx', header, rows, delimiter, sheet, warnings, note, hash, stamp } or null */
  data: null,                /* { name, kind: 'csv'|'xlsx'|'hos', header, rows, delimiter, sheet, warnings, note, hash, stamp } or null */
  sheets: [],                /* sheet names of the open workbook (empty for CSV); the picker shows when there are 2+ */
  source: null,              /* { kind: 'drive' | 'handle' | 'file', name, getFile(), ... } */
  row: 0,                    /* current row index (0-based) */
  settings: { src: null, delim: 'auto', pattern: '', fmt: 'zip', row: 0, sheet: '' },
  changed: false,            /* the file on disk differs from what was loaded */
  error: '',                 /* last problem to show in the status line */
  errorCode: '',             /* 'access' | 'drive' | 'missing' (FsRef) | 'stale' (file from <input>) | '' */
  listeners: []
};

(function () {
  var M = Writer.merge;
  var RE = /\{\{\s*([^{}]*?)\s*\}\}/g;

  M.onChange = function (fn) { M.listeners.push(fn); };
  M.emit = function (what) {
    M.listeners.forEach(function (fn) { try { fn(what); } catch (e) { console.warn('writer merge:', e); } });
  };

  /* ----- settings ----- */
  M.loadSettings = function () {
    try {
      var raw = JSON.parse(localStorage.getItem(M.settingsKey) || 'null');
      if (raw && typeof raw === 'object') {
        var s = M.settings;
        if (raw.src && typeof raw.src === 'object' && typeof raw.src.name === 'string') {
          if (raw.src.kind === 'drive' && typeof raw.src.drive === 'string' && typeof raw.src.path === 'string') {
            s.src = { kind: 'drive', drive: raw.src.drive, path: raw.src.path, name: raw.src.name };
          } else if (raw.src.kind === 'local') {
            s.src = { kind: 'local', name: raw.src.name };
          }
        }
        if (['auto', ',', ';', '\t'].indexOf(raw.delim) !== -1) s.delim = raw.delim;
        if (typeof raw.pattern === 'string') s.pattern = raw.pattern.slice(0, 200);
        if (raw.fmt === 'zip' || raw.fmt === 'combined') s.fmt = raw.fmt;
        if (isFinite(raw.row) && raw.row >= 0) s.row = Math.floor(raw.row);
        if (typeof raw.sheet === 'string') s.sheet = raw.sheet.slice(0, 100);
      }
    } catch (e) { /* ignore a bad value */ }
    return M.settings;
  };
  M.saveSettings = function () {
    M.settings.row = M.row;
    try { localStorage.setItem(M.settingsKey, JSON.stringify(M.settings)); } catch (e) { /* storage blocked */ }
  };

  /* ----- data ----- */
  function hash(s) {   /* djb2: enough to see that the content changed */
    var h = 5381, i;
    for (i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0;
    return s.length + ':' + (h >>> 0);
  }
  function stampOf(file) { return file.size + ':' + file.lastModified; }

  /* Bytes (the .xlsx hash covers the file itself): djb2 over a Uint8Array. */
  function hashBytes(buf) {
    var b = new Uint8Array(buf), h = 5381, i;
    for (i = 0; i < b.length; i++) h = ((h << 5) + h + b[i]) | 0;
    return b.length + ':' + (h >>> 0);
  }

  /* Table of an .xlsx buffer for the wanted sheet (name or ''): resolves { p, sheets, sheet, note }. */
  function readWorkbook(buf, want) {
    return Writer.xlsx.open(buf).then(function (wb) {
      var idx = wb.sheets.indexOf(want), note = '';
      if (idx < 0) {
        if (want) note = 'Sheet "' + want + '" is not in the file: showing "' + wb.sheets[0] + '"';
        idx = 0;
      }
      return wb.table(idx).then(function (p) { return { p: p, sheets: wb.sheets, sheet: wb.sheets[idx], note: note }; });
    });
  }

  /* MM8: table of a Spreadsheet .hos (sniffed JSON data) for the wanted sheet: resolves { p, sheets, sheet, note }. */
  function readHos(data, want) {
    return Promise.resolve().then(function () {
      var wb = Writer.hos.open(data);
      var idx = wb.sheets.indexOf(want), note = '';
      if (idx < 0) {
        if (want) note = 'Sheet "' + want + '" is not in the file: showing "' + wb.sheets[0] + '"';
        idx = 0;
      }
      return { p: wb.table(idx), sheets: wb.sheets, sheet: wb.sheets[idx], note: note };
    });
  }

  /* Read the source file again. Resolves { changed, rows, error }. keepRow: keep M.row where possible. */
  M.readSource = function (opts) {
    opts = opts || {};
    var src = M.source;
    if (!src) return Promise.resolve({ error: 'No file chosen' });
    return Promise.resolve().then(function () { return src.getFile(); }).then(function (file) {
      return file.arrayBuffer().then(function (buf) { return { file: file, buf: buf }; });
    }).then(function (r) {
      var isX = Writer.xlsx && Writer.xlsx.kind(r.buf) !== 'other';
      /* MM8: a Spreadsheet .hos (or a Writer .how, refused) is JSON: found by content, not by name */
      var hs = !isX && Writer.hos ? Writer.hos.sniff(r.buf) : null;
      var isH = !!(hs && (hs.kind === 'hos' || hs.kind === 'how'));
      if (!isX && !isH && Writer.hos && /\.hos$/i.test(src.name || '')) {
        throw Object.assign(new Error('This .hos file could not be read: it is not a Spreadsheet file'), { userMessage: 'This .hos file could not be read: it is not a Spreadsheet file', code: 'hos' });
      }
      var dec = null, h;
      if (isX) h = hashBytes(r.buf) + ':x:' + (M.settings.sheet || '');
      else if (isH) h = hash(hs.text) + ':h:' + (M.settings.sheet || '');
      else { dec = Writer.csv.decode(r.buf); h = hash(dec.text) + ':' + M.settings.delim; }
      var same = M.data && M.data.hash === h && M.data.name === src.name;
      if (same && !opts.force) {
        M.data.stamp = stampOf(r.file); M.changed = false; M.error = ''; M.errorCode = '';
        return { changed: false };
      }
      var pr;
      if (isX) pr = readWorkbook(r.buf, M.settings.sheet);
      else if (isH) pr = readHos(hs.data, M.settings.sheet);
      else pr = Promise.resolve({ p: Writer.csv.parse(dec.text, M.settings.delim), sheets: [], sheet: '', note: '' });
      return pr.then(function (w) {
        var p = w.p;
        /* (before MM8) if (isX) M.sheets = w.sheets; else M.sheets = []; */
        if (isX || isH) M.sheets = w.sheets; else M.sheets = [];
        if (!p.ok) {
          if (opts.dropData) M.data = null;
          M.error = p.error; M.changed = false; M.emit(opts.dropData ? 'data' : 'error');
          return { changed: false, error: p.error };
        }
        var prev = M.data;
        /* (before MM8) M.data = { name: src.name, kind: isX ? 'xlsx' : 'csv', header: p.header, rows: p.rows, delimiter: isX ? '' : p.delimiter,
          sheet: w.sheet, warnings: p.warnings, note: isX ? w.note : dec.note, hash: h, stamp: stampOf(r.file) }; */
        M.data = { name: src.name, kind: isX ? 'xlsx' : isH ? 'hos' : 'csv', header: p.header, rows: p.rows, delimiter: (isX || isH) ? '' : p.delimiter,
          sheet: w.sheet, warnings: p.warnings, note: (isX || isH) ? w.note : dec.note, hash: h, stamp: stampOf(r.file) };
        M.error = ''; M.errorCode = '';
        M.changed = false;
        if (!opts.keepRow) M.row = Math.min(Math.max(0, M.settings.row || 0), Math.max(0, p.rows.length - 1));
        else M.row = Math.min(M.row, Math.max(0, p.rows.length - 1));
        M.emit('data');
        return { changed: true, first: !prev, rows: p.rows.length };
      });
    }).catch(function (e) {
      /* A file from <input> cannot be read again after it changed on disk (the browser refuses). */
      var msg = e && e.name === 'NotReadableError' ? 'The file changed on disk: choose it again'
        : (e && (e.userMessage || e.message)) || 'Could not read the file';
      M.error = msg; M.errorCode = (e && e.code) || (e && e.name === 'NotReadableError' ? 'stale' : '');
      M.emit('error');
      return { error: msg, code: M.errorCode, stale: !!(e && e.name === 'NotReadableError') };
    });
  };

  /* Pick another sheet of the open workbook (remembered in the settings). */
  M.setSheet = function (name) {
    if (!M.source || M.sheets.indexOf(name) < 0) return Promise.resolve({ error: 'No such sheet' });
    M.settings.sheet = name;
    M.settings.row = 0; M.row = 0;
    M.saveSettings();
    return M.readSource({ force: true, dropData: true });
  };

  /* Cheap check for a change on disk (size + lastModified; a File from <input> can only throw). */
  M.poll = function () {
    var src = M.source;
    if (!src || !M.data) return Promise.resolve(false);
    return Promise.resolve().then(function () { return src.getFile(); }).then(function (file) {
      if (src.kind === 'file') return file.slice(0, 1).arrayBuffer().then(function () { return false; });
      return stampOf(file) !== M.data.stamp;
    }).catch(function (e) {
      return !!(e && e.name === 'NotReadableError');
    }).then(function (ch) {
      if (ch !== M.changed) { M.changed = ch; M.emit('changed'); }
      return ch;
    });
  };

  /* Use a new source. kind 'file': a File object; 'handle': FileSystemFileHandle; 'drive': {drive, path, name}. */
  M.setSource = function (src, persist) {
    var sameFile = !!(M.settings.src && M.settings.src.name === src.name);
    M.source = src;
    M.data = null;
    M.sheets = [];
    M.row = 0;
    M.changed = false;
    M.error = ''; M.errorCode = '';
    if (persist !== false) {
      M.settings.src = src.kind === 'drive' ? { kind: 'drive', drive: src.drive, path: src.path, name: src.name }
        : { kind: 'local', name: src.name };
      M.settings.row = 0;
      if (!sameFile) M.settings.sheet = '';   /* a new workbook starts on its first sheet */
      M.saveSettings();
    } else if (!sameFile) M.settings.sheet = '';
    return M.readSource({ force: true });
  };
  M.sourceFromFile = function (file) {
    return { kind: 'file', name: file.name, getFile: function () { return Promise.resolve(file); } };
  };
  M.sourceFromHandle = function (h) {
    return { kind: 'handle', name: h.name, handle: h, getFile: function () { return h.getFile(); } };
  };
  M.sourceFromDrive = function (ref) {
    return { kind: 'drive', drive: ref.drive, path: ref.path || '', name: ref.name,
      getFile: function () {
        if (!window.FsRef) return Promise.reject(new Error('Hub drives are not available here'));
        return window.FsRef.resolve(ref).then(function (r) { return r.file.getFile(); });
      } };
  };

  M.fieldNames = function () { return M.data ? M.data.header : []; };
  M.count = function () { return M.data ? M.data.rows.length : 0; };
  M.setRow = function (i) {
    var n = M.count();
    if (!n) return;
    M.row = Math.min(Math.max(0, i), n - 1);
    M.saveSettings();
    M.emit('row');
  };

  /* ----- placeholders ----- */
  /* column index by lookup key */
  M.index = function () {
    var map = {};
    M.fieldNames().forEach(function (n, i) { map[Writer.csv.key(n)] = i; });
    return map;
  };
  /* Value of a field for row i, or null when the field is unknown. */
  M.value = function (name, i, map) {
    var k = Writer.csv.key(name);
    map = map || M.index();
    if (Object.prototype.hasOwnProperty.call(map, k)) { var row = M.data.rows[i]; return row ? row[map[k]] : ''; }
    if (k === M.rowToken) return String(i + 1);
    return null;
  };
  /* Names used in a text, with their first spelling: [{ name, known }] */
  M.scanText = function (text, map) {
    var out = [], seen = {}, m;
    map = map || M.index();
    RE.lastIndex = 0;
    while ((m = RE.exec(text))) {
      var k = Writer.csv.key(m[1]);
      if (seen[k]) continue;
      seen[k] = true;
      out.push({ name: m[1].trim(), known: Object.prototype.hasOwnProperty.call(map, k) || k === M.rowToken });
    }
    return out;
  };
  /* Merge a plain string (file names, header / footer). row null: placeholders become ''. */
  M.mergeText = function (text, i, map) {
    map = map || M.index();
    return String(text).replace(RE, function (all, name) {
      if (i == null || !M.data) return '';
      var v = M.value(name, i, map);
      return v == null ? all : v;
    });
  };

  /* Merge the HTML of the document for row i. Returns an HTML string.
     Values go in as text nodes (newlines become <br>), never as markup.
     opts.mark: unknown fields are wrapped in <span class="mm-unknown"> (preview only). */
  M.mergeHtml = function (html, i, opts) {
    opts = opts || {};
    var holder = document.createElement('div');
    holder.innerHTML = html;
    var map = M.index();
    var w = document.createTreeWalker(holder, NodeFilter.SHOW_TEXT, null), nodes = [], n;
    while ((n = w.nextNode())) if (n.nodeValue.indexOf('{{') !== -1) nodes.push(n);
    nodes.forEach(function (node) {
      var text = node.nodeValue, frag = document.createDocumentFragment(), last = 0, m;
      RE.lastIndex = 0;
      while ((m = RE.exec(text))) {
        if (m.index > last) frag.appendChild(document.createTextNode(text.slice(last, m.index)));
        var v = M.value(m[1], i, map);
        if (v == null) {
          if (opts.mark) {
            var sp = document.createElement('span');
            sp.className = 'mm-unknown';
            sp.textContent = m[0];
            frag.appendChild(sp);
          } else frag.appendChild(document.createTextNode(m[0]));
        } else {
          v.split(/\r\n|\r|\n/).forEach(function (part, k) {
            if (k) frag.appendChild(document.createElement('br'));
            if (part) frag.appendChild(document.createTextNode(part));
          });
        }
        last = m.index + m[0].length;
      }
      if (last < text.length) frag.appendChild(document.createTextNode(text.slice(last)));
      node.parentNode.replaceChild(frag, node);
    });
    return holder.innerHTML;
  };

  /* The document as stored (continuations joined, no marks). */
  M.docHtml = function () {
    var h = Writer.pages.combinedHtml();
    var holder = document.createElement('div');
    holder.innerHTML = h;
    if (Writer.editor) Writer.editor.stripMarks(holder);
    return holder.innerHTML;
  };
  /* Unknown / known names used in the document and its header / footer. */
  M.scanDocument = function () {
    var holder = document.createElement('div');
    holder.innerHTML = M.docHtml();
    var text = holder.textContent;
    if (Writer.hf && Writer.hf.data) text += ' ' + (Writer.hf.data.head || []).join(' ') + ' ' + (Writer.hf.data.foot || []).join(' ');
    return M.scanText(text);
  };

  /* ----- file names ----- */
  var RESERVED = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])$/i;
  M.cleanName = function (s, fallback) {
    s = String(s).replace(/[\\/:*?"<>|\u0000-\u001f\u007f]+/g, '_').replace(/\s+/g, ' ').replace(/^[\s._]+|[\s.]+$/g, '');
    if (s.length > 80) s = s.slice(0, 80).replace(/[\s.]+$/, '');
    if (RESERVED.test(s)) s = '_' + s;
    return s || fallback || 'document';
  };
  /* One name per row (no extension), safe and unique (case-insensitive). */
  M.fileNames = function (pattern, docName, indexes) {
    var map = M.index(), used = {}, out = [];
    var pat = String(pattern || '').trim();
    if (!pat) pat = M.cleanName(docName, 'merge') + '-{{#}}';
    (indexes || M.data.rows.map(function (r, i) { return i; })).forEach(function (i) {
      var base = M.cleanName(M.mergeText(pat, i, map), 'row-' + (i + 1));
      var name = base, n = 1;
      while (used[name.toLowerCase()]) { n++; name = base + ' (' + n + ')'; }
      used[name.toLowerCase()] = true;
      out.push(name);
    });
    return out;
  };

  M.loadSettings();
})();
