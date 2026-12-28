/* ==========================================================================
   Writer - writer-paste.js  (DF16)
   DF25: was modules/draftly-paste.js (global Draftly is now Writer).
   ROLE: Formatted paste. Clipboard HTML is parsed with DOMParser (inert,
         nothing runs) and rebuilt from an allow-list: b/i/u/s/sup/sub,
         safe links, headings, paragraphs, lists, tables, data: images and
         a few inline styles. Everything else is dropped.
   PLAIN: text/plain only, Ctrl+Shift+V, or HTML over MAX_HTML -> plain text.
   UNDO:  Writer.editor.onPaste is wrapped by writer-history.js, so the
          whole paste is one step. "Paste as text" chip swaps it for plain.
   DW13:  pictures copied and pasted within Writer. The MAX_HTML cap skips
          data: picture bytes (pictures have their own MAX_IMG cap), the
          sanitizer keeps a picture's width, a picture selected with
          Writer.image.select copies / cuts as <img> html (Ctrl+C / Ctrl+X),
          Ctrl+V with a picture selected replaces it, very big pasted
          pictures are downscaled (Writer.image.load), no "Paste as text"
          chip for a picture-only paste, and a picture pasted while a
          header / footer slot is being edited becomes that slot's picture.
   ========================================================================== */
/* (before DF25) var Draftly = window.Draftly || {}; window.Draftly = Draftly; */
var Writer = window.Writer || {};
window.Writer = Writer;
Writer.paste = {};

Writer.paste.MAX_HTML = 2 * 1024 * 1024;
Writer.paste.CHIP_MS = 8000;
Writer.paste.SIZES = [8, 10, 12, 14, 18, 24, 36];
Writer.paste.HEAD = { H1: 24, H2: 18, H3: 14, H4: 12, H5: 12, H6: 12 };
Writer.paste.DROP = /^(SCRIPT|STYLE|META|LINK|IFRAME|FRAME|OBJECT|EMBED|SVG|MATH|FORM|INPUT|BUTTON|SELECT|TEXTAREA|TITLE|HEAD|NOSCRIPT|TEMPLATE|CANVAS|VIDEO|AUDIO|XML|O:SMARTTAGTYPE)$/;
Writer.paste.INLINE = { B: 'b', STRONG: 'b', I: 'i', EM: 'i', U: 'u', S: 's', STRIKE: 's', DEL: 's', SUP: 'sup', SUB: 'sub' };
Writer.paste.BLOCK = /^(P|DIV|H[1-6]|LI|UL|OL|TABLE|TR|TD|TH|TBODY|THEAD|TFOOT|BLOCKQUOTE|PRE|SECTION|ARTICLE|HEADER|FOOTER|MAIN|NAV|ASIDE|FIGURE|DL|DT|DD|HR)$/;
Writer.paste.IMG = /^data:image\/(png|jpe?g|gif|webp);base64,[a-z0-9+\/=\s]+$/i;
/* DW13: picture payloads in clipboard html (not counted by MAX_HTML), their own cap,
   and the size above which a pasted picture is downscaled first. */
Writer.paste.DATA_RE = /data:image\/[a-z0-9.+-]+;base64,[a-z0-9+\/=]*/gi;
Writer.paste.MAX_IMG = 20 * 1024 * 1024;
Writer.paste.SHRINK = 1500 * 1024;

Writer.paste.shiftUntil = 0;

/* Nearest Writer point size for a CSS font-size. */
Writer.paste.sizePt = function sizePt(v) {
  var m = /^([\d.]+)\s*(pt|px)?$/i.exec(String(v || '').trim());
  if (!m) return 0;
  var pt = parseFloat(m[1]) * ((m[2] || 'px').toLowerCase() === 'px' ? 0.75 : 1);
  if (!(pt > 0)) return 0;
  var best = 12, d = 1e9;
  Writer.paste.SIZES.forEach(function (s) { if (Math.abs(s - pt) < d) { d = Math.abs(s - pt); best = s; } });
  return best;
};

/* Safe colour only: #hex, rgb(a), or a plain word. */
Writer.paste.colour = function colour(v) {
  v = String(v || '').trim();
  if (/^(#[0-9a-f]{3,8}|rgba?\([\d\s.,%]+\)|[a-z]{3,20})$/i.test(v) && !/^(inherit|initial|unset|transparent|windowtext|auto|currentcolor)$/i.test(v)) return v;
  return '';
};

/* Read the allowed inline styles of one source element. */
Writer.paste.styles = function styles(el) {
  var st = el.style, o = {};
  if (!st) return o;
  var c = Writer.paste.colour(st.color); if (c && !/^(black|#000|#000000|rgb\(0,\s*0,\s*0\))$/i.test(c)) o.color = c;
  var bg = Writer.paste.colour(st.backgroundColor); if (bg && !/^(white|#fff|#ffffff|rgb\(255,\s*255,\s*255\))$/i.test(bg)) o.bg = bg;
  var fw = st.fontWeight;
  if (fw) o.bold = (fw === 'bold' || fw === 'bolder' || parseInt(fw, 10) >= 600);
  if (st.fontStyle) o.italic = /italic|oblique/.test(st.fontStyle);
  var td = (st.textDecorationLine || st.textDecoration || '');
  if (/underline/.test(td)) o.u = true;
  if (/line-through/.test(td)) o.s = true;
  var sz = Writer.paste.sizePt(st.fontSize); if (sz && sz !== 12) o.size = sz;
  if (/super/.test(st.verticalAlign)) o.sup = true;
  if (/sub/.test(st.verticalAlign)) o.sub = true;
  return o;
};

/* Wrap the built children of a node with inline format tags. */
Writer.paste.wrapInline = function wrapInline(doc, frag, o) {
  var node = frag;
  function wrap(tag, css) {
    var w = doc.createElement(tag);
    if (css) w.setAttribute('style', css);
    w.appendChild(node); node = w;
  }
  var css = '';
  if (o.color) css += 'color:' + o.color + ';';
  if (o.bg) css += 'background-color:' + o.bg + ';';
  if (o.size) css += 'font-size:' + o.size + 'pt;';
  if (css) wrap('span', css);
  if (o.bold === true) wrap('b');
  if (o.italic === true) wrap('i');
  if (o.u) wrap('u');
  if (o.s) wrap('s');
  if (o.sup) wrap('sup');
  if (o.sub) wrap('sub');
  return node;
};

Writer.paste.safeHref = function safeHref(h) {
  h = String(h || '').trim();
  return /^(https?:|mailto:)/i.test(h) ? h : '';
};

/* Word list paragraph: returns 'ul' / 'ol' or ''. */
Writer.paste.wordList = function wordList(el) {
  var cls = el.getAttribute('class') || '', sty = el.getAttribute('style') || '';
  if (!/MsoListParagraph/i.test(cls) && !/mso-list:\s*l\d/i.test(sty)) return '';
  var t = (el.textContent || '').replace(/\u00a0/g, ' ').trim();
  return /^([0-9]+|[a-z]|[ivxlc]+)[.)]\s/i.test(t) ? 'ol' : 'ul';
};

/* Build sanitized children of src into out (a node in doc). ctx: {cell} */
Writer.paste.build = function build(doc, src, out, ctx) {
  var P = Writer.paste, n, kids = Array.prototype.slice.call(src.childNodes), i;
  for (i = 0; i < kids.length; i++) {
    n = kids[i];
    if (n.nodeType === 3) { out.appendChild(doc.createTextNode(n.nodeValue.replace(/[\r\n]+/g, ' '))); continue; }
    if (n.nodeType !== 1) continue;           /* comments, conditional comments */
    var tag = n.tagName.toUpperCase();
    if (P.DROP.test(tag)) continue;
    var sty = n.getAttribute('style') || '';
    if (/mso-list:\s*Ignore/i.test(sty)) continue;               /* Word bullet text */
    if (/display:\s*none/i.test(sty)) continue;
    if (tag === 'BR') { out.appendChild(doc.createElement('br')); continue; }
    if (tag === 'IMG') {
      var srcv = n.getAttribute('src') || '';
      if (ctx.cell || !P.IMG.test(srcv)) continue;               /* remote / file: images skipped */
      var bp = doc.createElement('p'); bp.className = 'dl-img-block';
      var im = doc.createElement('img'); im.setAttribute('src', srcv.replace(/\s+/g, '')); im.setAttribute('alt', '');
      /* (before DW13) im.setAttribute('style', 'width:100%;max-width:100%;'); */
      im.setAttribute('style', 'width:' + P.imgWidth(n.getAttribute('style')) + ';max-width:100%;');   /* DW13: keep the width */
      bp.appendChild(im); out.appendChild(bp); continue;
    }
    if (tag === 'A') {
      var href = P.safeHref(n.getAttribute('href'));
      var f = doc.createDocumentFragment(); P.build(doc, n, f, ctx);
      if (href) { var a = doc.createElement('a'); a.setAttribute('href', href); a.appendChild(f); out.appendChild(P.wrapInline(doc, a, P.styles(n))); }
      else out.appendChild(P.wrapInline(doc, f, P.styles(n)));
      continue;
    }
    /* Google Docs wrapper: <b id="docs-internal-guid-..." style="font-weight:normal"> */
    if (tag === 'B' && /^docs-internal-guid/.test(n.getAttribute('id') || '')) { P.build(doc, n, out, ctx); continue; }
    if (P.INLINE[tag]) {
      var o = P.styles(n);
      var ff = doc.createDocumentFragment(); P.build(doc, n, ff, ctx);
      var it = P.INLINE[tag];
      if ((it === 'b' && o.bold === false) || (it === 'i' && o.italic === false)) { out.appendChild(P.wrapInline(doc, ff, o)); continue; }
      var w = doc.createElement(it); w.appendChild(ff);
      out.appendChild(P.wrapInline(doc, w, o)); continue;
    }
    if (tag === 'TABLE') {
      if (ctx.cell) { P.flattenTable(doc, n, out, ctx); continue; }
      out.appendChild(P.table(doc, n, ctx)); continue;
    }
    if (tag === 'UL' || tag === 'OL') {
      if (ctx.cell) { P.build(doc, n, out, ctx); continue; }
      var l = doc.createElement(tag.toLowerCase());
      if (tag === 'OL' && /^[aAiI1]$/.test(n.getAttribute('type') || '')) l.setAttribute('data-style', n.getAttribute('type'));
      P.build(doc, n, l, ctx);
      P.tidyList(doc, l); out.appendChild(l); continue;
    }
    if (tag === 'LI') {
      if (ctx.cell) { P.build(doc, n, out, ctx); out.appendChild(doc.createElement('br')); continue; }
      var li = doc.createElement('li'); var lf = doc.createDocumentFragment(); P.build(doc, n, lf, { cell: false, inLi: true });
      P.unblock(doc, lf); li.appendChild(P.wrapInline(doc, lf, P.styles(n))); out.appendChild(li); continue;
    }
    if (/^H[1-6]$/.test(tag)) {
      var hf = doc.createDocumentFragment(); P.build(doc, n, hf, ctx);
      var ho = P.styles(n); ho.bold = true; if (!ho.size) ho.size = P.HEAD[tag];
      if (ho.size === 12) delete ho.size;
      P.blockOut(doc, out, P.wrapInline(doc, hf, ho), ctx); continue;
    }
    if (tag === 'P' || tag === 'DIV' || P.BLOCK.test(tag)) {
      var kind = tag === 'P' ? P.wordList(n) : '';
      if (kind && !ctx.cell) {
        var lif = doc.createDocumentFragment(); P.build(doc, n, lif, ctx);
        var item = doc.createElement('li'); item.appendChild(P.wrapInline(doc, lif, P.styles(n)));
        var last = out.lastChild;
        if (!last || last.nodeName.toLowerCase() !== kind || !last.getAttribute('data-word')) {
          last = doc.createElement(kind); last.setAttribute('data-word', '1'); out.appendChild(last);
        }
        last.appendChild(item); continue;
      }
      if (tag === 'HR') continue;
      var hasBlock = Array.prototype.some.call(n.children, function (c) { return P.BLOCK.test(c.tagName.toUpperCase()) || c.tagName === 'IMG'; });
      var bf = doc.createDocumentFragment(); P.build(doc, n, bf, ctx);
      var bo = P.styles(n);
      if (hasBlock && tag !== 'P') { out.appendChild(P.wrapInline(doc, bf, bo)); continue; }
      P.blockOut(doc, out, P.wrapInline(doc, bf, bo), ctx); continue;
    }
    /* span, font, section wrappers, o:p, LibreOffice <font> etc: unwrap, keep allowed styles */
    var sf = doc.createDocumentFragment(); P.build(doc, n, sf, ctx);
    var so = P.styles(n);
    if (tag === 'FONT' && n.getAttribute('color')) so.color = so.color || P.colour(n.getAttribute('color'));
    out.appendChild(P.wrapInline(doc, sf, so));
  }
  return out;
};

/* A paragraph (or line inside a cell / list item). */
Writer.paste.blockOut = function blockOut(doc, out, content, ctx) {
  if (ctx.cell || ctx.inLi) { out.appendChild(content); out.appendChild(doc.createElement('br')); return; }
  var p = doc.createElement('p'); p.appendChild(content);
  if (!p.textContent.replace(/\u00a0/g, ' ').trim() && !p.querySelector('img')) p.innerHTML = '<br>';
  out.appendChild(p);
};

/* Strip block wrappers inside a list item fragment. */
Writer.paste.unblock = function unblock(doc, frag) {
  frag.querySelectorAll && Array.prototype.forEach.call(frag.querySelectorAll('p'), function (p) {
    while (p.firstChild) p.parentNode.insertBefore(p.firstChild, p); p.remove();
  });
  while (frag.lastChild && frag.lastChild.nodeName === 'BR') frag.removeChild(frag.lastChild);
};

/* Lists: loose text becomes li; nested lists stay inside the previous li. */
Writer.paste.tidyList = function tidyList(doc, l) {
  Array.prototype.slice.call(l.childNodes).forEach(function (c) {
    if (c.nodeType === 3 && !c.nodeValue.trim()) { c.remove(); return; }
    if (c.nodeName === 'LI') return;
    if ((c.nodeName === 'UL' || c.nodeName === 'OL') && c.previousElementSibling && c.previousElementSibling.nodeName === 'LI') { c.previousElementSibling.appendChild(c); return; }
    var li = doc.createElement('li'); l.insertBefore(li, c); li.appendChild(c);
  });
};

/* Table in Writer's FT7 shape: inline TBL / TD styles, tbody, no spans. */
Writer.paste.table = function table(doc, src, ctx) {
  var P = Writer.paste, T = Writer.table;
  var t = doc.createElement('table'); t.setAttribute('style', T ? T.TBL : 'border-collapse:collapse;width:100%;table-layout:fixed;');
  var tb = doc.createElement('tbody'); t.appendChild(tb);
  var rows = Array.prototype.filter.call(src.querySelectorAll('tr'), function (r) { return r.closest('table') === src; });
  var maxc = 0;
  rows.forEach(function (r) {
    var tr = doc.createElement('tr');
    Array.prototype.forEach.call(r.children, function (c) {
      if (!/^(TD|TH)$/.test(c.tagName.toUpperCase())) return;
      var span = Math.max(1, Math.min(20, parseInt(c.getAttribute('colspan') || '1', 10) || 1));
      var td = doc.createElement('td'); td.setAttribute('style', T ? T.TD : 'border:1px solid #000;padding:4px 6px;vertical-align:top;');
      var f = doc.createDocumentFragment(); P.build(doc, c, f, { cell: true });
      while (f.lastChild && f.lastChild.nodeName === 'BR') f.removeChild(f.lastChild);
      if (c.tagName.toUpperCase() === 'TH') { var b = doc.createElement('b'); b.appendChild(f); f = b; }
      td.appendChild(f);
      if (!td.textContent.trim()) td.innerHTML = '<br>';
      tr.appendChild(td);
      for (var k = 1; k < span; k++) { var e = doc.createElement('td'); e.setAttribute('style', td.getAttribute('style')); e.innerHTML = '<br>'; tr.appendChild(e); }
    });
    if (tr.children.length) { tb.appendChild(tr); maxc = Math.max(maxc, tr.children.length); }
  });
  Array.prototype.forEach.call(tb.children, function (tr) {
    while (tr.children.length < maxc) { var e = doc.createElement('td'); e.setAttribute('style', T ? T.TD : ''); e.innerHTML = '<br>'; tr.appendChild(e); }
  });
  return t;
};

/* Table pasted into a cell: rows as lines, cells joined by tabs. */
Writer.paste.flattenTable = function flattenTable(doc, src, out, ctx) {
  Array.prototype.forEach.call(src.querySelectorAll('tr'), function (r) {
    var first = true;
    Array.prototype.forEach.call(r.children, function (c) {
      if (!first) out.appendChild(doc.createTextNode('\t'));
      first = false;
      var f = doc.createDocumentFragment(); Writer.paste.build(doc, c, f, ctx);
      while (f.lastChild && f.lastChild.nodeName === 'BR') f.removeChild(f.lastChild);
      out.appendChild(f);
    });
    out.appendChild(doc.createElement('br'));
  });
};

/* Clipboard HTML -> safe HTML string. */
Writer.paste.sanitize = function sanitize(html, inCell) {
  var src = new DOMParser().parseFromString(String(html), 'text/html');
  var doc = document.implementation.createHTMLDocument('');
  var box = doc.createElement('div');
  var body = src.body || src.documentElement;
  /* Chrome copy markers */
  Writer.paste.build(doc, body, box, { cell: !!inCell });
  Array.prototype.forEach.call(box.querySelectorAll('[data-word]'), function (e) { e.removeAttribute('data-word'); });
  /* Final guard: nothing with on* or javascript: survives. */
  Array.prototype.forEach.call(box.querySelectorAll('*'), function (e) {
    Array.prototype.slice.call(e.attributes).forEach(function (a) {
      if (!/^(style|href|src|alt|class|data-style)$/.test(a.name)) e.removeAttribute(a.name);
    });
    if (e.hasAttribute('class') && e.getAttribute('class') !== 'dl-img-block') e.removeAttribute('class');
    if (e.hasAttribute('href') && !Writer.paste.safeHref(e.getAttribute('href'))) e.removeAttribute('href');
  });
  /* (before DW22) while (box.lastChild && box.lastChild.nodeName === 'BR') box.removeChild(box.lastChild); */
  Writer.paste.tidyBox(box);
  return box.innerHTML.trim();
};

/* True for a text node that is only whitespace (including nbsp). */
Writer.paste.isWs = function isWs(n) {
  return !!(n && n.nodeType === 3 && !String(n.nodeValue || '').replace(/\u00a0/g, ' ').trim());
};

/* Drop a trailing <br> (and trailing whitespace) inside a non-empty paragraph.
   An empty <p><br></p> is left alone, including mid-paste blank lines. */
Writer.paste.stripTrailingBr = function stripTrailingBr(p) {
  var meaningful = 0, n, kids = p.childNodes, i;
  for (i = 0; i < kids.length; i++) {
    n = kids[i];
    if (n.nodeName === 'BR' || Writer.paste.isWs(n)) continue;
    meaningful++;
  }
  if (!meaningful && !p.querySelector('img')) return;
  while (p.lastChild && (p.lastChild.nodeName === 'BR' || Writer.paste.isWs(p.lastChild))) p.removeChild(p.lastChild);
};

/* After build: Word / LibreOffice / Google Docs put pretty-print whitespace
   between block tags, and Docs leaves Apple-interchange-newline after it.
   Those spaces became blank paragraphs under pre-wrap + flow.normalize.
   Only top-level nodes are cleaned; spaces inside a paragraph stay. */
Writer.paste.tidyBox = function tidyBox(box) {
  var P = Writer.paste;
  Array.prototype.slice.call(box.childNodes).forEach(function (n) {
    if (P.isWs(n)) n.parentNode.removeChild(n);
  });
  while (box.lastChild && (box.lastChild.nodeName === 'BR' || P.isWs(box.lastChild))) box.removeChild(box.lastChild);
  while (box.firstChild && P.isWs(box.firstChild)) box.removeChild(box.firstChild);
  Array.prototype.forEach.call(box.querySelectorAll('p'), P.stripTrailingBr);
};

Writer.paste.inCell = function inCell() {
  var sel = window.getSelection();
  if (!sel || !sel.anchorNode) return false;
  var el = sel.anchorNode.nodeType === 1 ? sel.anchorNode : sel.anchorNode.parentElement;
  return !!(el && el.closest && el.closest('td,th'));
};

Writer.paste.toast = function toast(m) { if (Writer.ui && Writer.ui.showToast) Writer.ui.showToast(m); };

Writer.paste.insertHtml = function insertHtml(safe) {
  try { document.execCommand('styleWithCSS', false, false); } catch (e) {}
  document.execCommand('insertHTML', false, safe);
  /* insertHTML can drop the table style; restore Writer's FT7 shape. */
  if (Writer.table) Array.prototype.forEach.call(document.querySelectorAll('.' + Writer.config.editorClass + ' table:not([style])'), function (t) { t.setAttribute('style', Writer.table.TBL); });
  Writer.editor.saveSelection();
  if (Writer.breaks && Writer.breaks.changed) Writer.breaks.changed();
  else if (Writer.pages) Writer.pages.checkPagination();
};

/* (before DW13) Writer.paste.handle was:
Writer.paste.handle = function handle(e) {
  var P = Writer.paste;
  e.preventDefault();
  P.hideChip();
  var cd = e.clipboardData || window.clipboardData;
  if (!cd) return;
  var html = cd.getData('text/html') || '';
  var text = cd.getData('text/plain') || '';
  var plainOnly = Date.now() < P.shiftUntil;
  P.shiftUntil = 0;
  if (!html && !text && cd.files && cd.files.length && Writer.image) {
    var file = Array.prototype.find.call(cd.files, function (f) { return /^image\//.test(f.type); });
    if (file) {
      Writer.image.load(file).then(function (url) {
        Writer.history.checkpoint(); Writer.image.insert(url); Writer.history.commit();
      }).catch(function () { P.toast('Could not read the pasted image'); });
    }
    return;
  }
  if (!html || plainOnly) { Writer.editor.pastePlain(text); return; }
  if (html.length > P.MAX_HTML) { Writer.editor.pastePlain(text); P.toast('Large paste: pasted as plain text'); return; }
  var safe;
  try { safe = P.sanitize(html, P.inCell()); } catch (err) { safe = ''; }
  if (!safe) { Writer.editor.pastePlain(text); return; }
  P.insertHtml(safe);
  P.showChip(text);
};
*/

/* ----- DW13: pure helpers (node tests: test/test-dw13-imgpaste.cjs) ----- */

/* Sizes of clipboard html: html = length without picture bytes, img = picture bytes. */
Writer.paste.measure = function measure(html) {
  var img = 0, count = 0;
  var rest = String(html || '').replace(Writer.paste.DATA_RE, function (m) { img += m.length; count++; return 'data:'; });
  return { html: rest.length, img: img, count: count };
};

/* Does clipboard html hold real text (not just pictures, spaces and markup)? */
Writer.paste.hasText = function hasText(html) {
  var s = String(html || '').replace(Writer.paste.DATA_RE, 'data:')
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<(script|style|title|head|xml|template|noscript)\b[\s\S]*?<\/\1\s*>/gi, '')
    .replace(/<[^>]*>/g, '')
    .replace(/&(nbsp|#160|#xa0|#8203|#x200b|zwj|zwnj);/gi, '')
    .replace(/[\s\u00a0\u200b-\u200d\ufeff]+/g, '');
  return s.length > 0;
};

/* Picture width from a source style: a % width (5..100) is kept, else 100%. */
Writer.paste.imgWidth = function imgWidth(style) {
  var m = /(?:^|;)\s*width\s*:\s*([\d.]+)%/i.exec(String(style || ''));
  var w = m ? parseFloat(m[1]) : 100;
  if (!(w >= 5 && w <= 100)) w = 100;
  return (Math.round(w * 10) / 10) + '%';
};

/* Clipboard html for one Writer picture (copy / cut of a selected picture). */
Writer.paste.imageHtml = function imageHtml(src, width) {
  var w = Writer.paste.imgWidth('width:' + (width || '100%'));
  return '<p class="dl-img-block"><img src="' + String(src).replace(/["<>\s]/g, '') + '" alt="" style="width:' + w + ';max-width:100%;"></p>';
};

/* First data: picture of picture-only html (a Writer picture), else ''. */
Writer.paste.firstDataImg = function firstDataImg(html) {
  html = String(html || '');
  if (!html || Writer.paste.hasText(html)) return '';
  var m = /<img\b[^>]*?\bsrc\s*=\s*["']?(data:image\/[a-z0-9.+-]+;base64,[a-z0-9+\/=\s]+)/i.exec(html);
  return m && Writer.paste.IMG.test(m[1]) ? m[1].replace(/\s+/g, '') : '';
};

/* What a paste does: 'image' (file only, as before DW13), 'none', 'plain',
   'big' (html over MAX_HTML without picture bytes), 'bigimg' (pictures over
   MAX_IMG) or 'html'. Pictures no longer push html over MAX_HTML. */
Writer.paste.plan = function plan(o) {
  var P = Writer.paste;
  if (!o.html && !o.text) return o.hasFile ? 'image' : 'none';
  if (!o.html || o.plainOnly) return 'plain';
  var m = P.measure(o.html);
  if (m.html > P.MAX_HTML) return 'big';
  if (m.img > P.MAX_IMG) return 'bigimg';
  return 'html';
};

/* Show the "Paste as text" chip only when the pasted html had real text. */
Writer.paste.wantChip = function wantChip(plan, html) {
  return plan === 'html' && Writer.paste.hasText(html);
};

/* data: URL -> Blob (for Writer.image.load downscaling), null when not one. */
Writer.paste.dataBlob = function dataBlob(url) {
  var m = /^data:([^;,]+);base64,([\s\S]*)$/i.exec(String(url || ''));
  if (!m) return null;
  var bin;
  try { bin = atob(m[2].replace(/\s+/g, '')); }
  catch (e) { return null; }
  var n = bin.length, u = new Uint8Array(n);
  for (var i = 0; i < n; i++) u[i] = bin.charCodeAt(i);
  return new Blob([u], { type: m[1].toLowerCase() });
};

/* Pictures in sanitized html bigger than SHRINK (to downscale before insert). */
Writer.paste.bigImgs = function bigImgs(safe) {
  var out = [];
  String(safe || '').replace(Writer.paste.DATA_RE, function (m) { if (m.length > Writer.paste.SHRINK) out.push(m); return m; });
  return out;
};

/* Downscale big pictures in sanitized html one at a time (Promise of html). */
Writer.paste.shrink = function shrink(safe) {
  var P = Writer.paste, list = P.bigImgs(safe), chain = Promise.resolve(safe);
  list.forEach(function (src) {
    chain = chain.then(function (html) {
      var b = P.dataBlob(src);
      if (!b || !Writer.image || !Writer.image.load) return html;
      return Writer.image.load(b).then(function (url) { return url && url.length < src.length ? html.split(src).join(url) : html; },
        function () { return html; });
    });
  });
  return chain;
};

/* The first image file on the clipboard (files, then items), or null. */
Writer.paste.imageFile = function imageFile(cd) {
  var f = cd && cd.files ? Array.prototype.find.call(cd.files, function (x) { return /^image\//.test(x.type); }) : null;
  if (f) return f;
  var items = cd && cd.items ? Array.prototype.slice.call(cd.items) : [];
  for (var i = 0; i < items.length; i++) {
    if (items[i].kind === 'file' && /^image\//.test(items[i].type)) { var g = items[i].getAsFile(); if (g) return g; }
  }
  return null;
};

/* A picture selected with Writer.image.select (in the body), or null. */
Writer.paste.selectedImg = function selectedImg() {
  var I = Writer.image, img = I && I.sel;
  return img && document.contains(img) && Writer.editor.isInEditor(img) ? img : null;
};

/* Ctrl+V with a picture selected: take it out and leave the caret where it was. */
Writer.paste.replaceSel = function replaceSel() {
  var img = Writer.paste.selectedImg();
  if (!img) return false;
  var p = img.parentElement, sel = window.getSelection(), r = document.createRange();
  if (p && p.classList.contains('dl-img-block') && p.querySelectorAll('img').length === 1 && !p.textContent.trim()) {
    var blank = document.createElement('p'); blank.innerHTML = '<br>';
    p.parentNode.replaceChild(blank, p); r.setStart(blank, 0);
  } else { r.setStartBefore(img); img.remove(); }
  r.collapse(true); sel.removeAllRanges(); sel.addRange(r);
  Writer.image.select(null);
  return true;
};

/* Main entry (called by Writer.editor.onPaste, already one history step). */
Writer.paste.handle = function handle(e) {
  var P = Writer.paste;
  e.preventDefault();
  P.hideChip();
  var cd = e.clipboardData || window.clipboardData;
  if (!cd) return;
  var html = cd.getData('text/html') || '';
  var text = cd.getData('text/plain') || '';
  var plainOnly = Date.now() < P.shiftUntil;
  P.shiftUntil = 0;
  var file = (!html && !text && cd.files && cd.files.length) ? P.imageFile(cd) : null;
  var plan = P.plan({ html: html, text: text, hasFile: !!(cd.files && cd.files.length && Writer.image), plainOnly: plainOnly });
  function captureDoc() {
    return {
      ed: Writer.pages && Writer.pages.firstEditor ? Writer.pages.firstEditor() : null,
      name: Writer.storage && Writer.storage.currentName ? Writer.storage.currentName() : ''
    };
  }
  function sameDoc(snap) {
    if (typeof document !== 'undefined' && document.body && document.body.classList.contains('writer-empty')) return false;
    var curEd = Writer.pages && Writer.pages.firstEditor ? Writer.pages.firstEditor() : null;
    var curName = Writer.storage && Writer.storage.currentName ? Writer.storage.currentName() : '';
    return curEd === snap.ed && curName === snap.name;
  }
  if (plan === 'image') {
    if (file) {
      var imgSnap = captureDoc();
      Writer.image.load(file).then(function (url) {
        if (!sameDoc(imgSnap)) return;
        Writer.history.checkpoint(); P.replaceSel(); Writer.image.insert(url); Writer.history.commit();
      }).catch(function () { P.toast('Could not read the pasted image'); });
    }
    return;
  }
  if (plan === 'none') return;
  if (plan === 'plain') { if (text) P.replaceSel(); Writer.editor.pastePlain(text); return; }
  if (plan === 'big' || plan === 'bigimg') {
    if (text) P.replaceSel();
    Writer.editor.pastePlain(text);
    P.toast(plan === 'big' ? 'Large paste: pasted as plain text' : 'Pictures too big to paste (over 20 MB): pasted as plain text');
    return;
  }
  var safe;
  try { safe = P.sanitize(html, P.inCell()); } catch (err) { safe = ''; }
  if (!safe) { Writer.editor.pastePlain(text); return; }
  var chip = P.wantChip(plan, html);
  if (P.bigImgs(safe).length && Writer.image && Writer.image.load) {
    /* very big pictures: downscale first, then insert as its own undo step */
    var pasteSnap = captureDoc();
    P.shrink(safe).then(function (small) {
      if (!sameDoc(pasteSnap)) return;
      Writer.history.checkpoint(); P.replaceSel(); P.insertHtml(small); Writer.history.commit();
      if (chip) P.showChip(text);
    });
    return;
  }
  P.replaceSel();
  P.insertHtml(safe);
  /* (before DW13) P.showChip(text); */
  if (chip) P.showChip(text);
};

/* DW13: Ctrl+C / Ctrl+X on a selected picture puts it on the clipboard as <img> html. */
Writer.paste.onCopy = function onCopy(e) {
  var P = Writer.paste, img = P.selectedImg();
  if (!img) return;
  var src = img.getAttribute('src') || '';
  var cd = e.clipboardData;
  if (!cd || !P.IMG.test(src)) return;
  e.preventDefault();
  cd.setData('text/html', P.imageHtml(src, img.style.width));
  if (e.type === 'cut') { Writer.history.checkpoint(); Writer.image.remove(img); Writer.history.commit(); }
};

/* DW13: a picture pasted into a header / footer slot becomes that slot's picture
   (size M, Writer.hf.setPic: one header / footer undo step). Text pastes as before.
   DW13c: the header / footer is one block (.hf-text, still class hf-slot): the
   picture becomes its one picture (14 mm, centred; a replaced one keeps its size). */
Writer.paste.onHfPaste = function onHfPaste(e) {
  var P = Writer.paste, H = Writer.hf, t = e.target;
  var el = t && t.nodeType === 1 ? t : (t && t.parentElement);
  var slot = el && el.closest ? el.closest('.hf-slot') : null;
  if (!slot || !H || !H.editing || !H.setPic || !Writer.image) return;
  var cd = e.clipboardData;
  if (!cd) return;
  var html = cd.getData('text/html') || '';
  var src = P.firstDataImg(html);
  var file = src || P.hasText(html) ? null : P.imageFile(cd);
  if (!src && !file) return;
  e.preventDefault(); e.stopPropagation();
  H.lastSlot = slot;
  var a = H.activeSlot();
  if (!a) return;
  var blob = src ? P.dataBlob(src) : file;
  var needHfimg = !Writer.hfimg && Writer.vendor && Writer.vendor.ensureHfimg ? Writer.vendor.ensureHfimg() : Promise.resolve();
  needHfimg.then(function () {
    var max = Writer.hfimg ? Writer.hfimg.MAX_PX : 600;
    return Writer.image.load(blob, max);
  }).then(function (url) {
    /* (before DW13c) H.setPic(a.part, a.k, { src: url, size: 'M' }); */
    /* (before DW13c) if (!H.pics()[a.part][a.k]) H.note('That picture could not be used.'); */
    /* DW13c: the one picture on top of the header / footer block; a replaced picture keeps its height and alignment */
    var old = H.pic(a.part);
    H.setPic(a.part, { src: url, h: old ? old.h : 14, a: old ? old.a : 'c' });
    if (!H.pic(a.part)) H.note('That picture could not be used.');
    if (H.refocus) H.refocus();
  }).catch(function () { H.note('That picture could not be read.'); });
};

document.addEventListener('copy', Writer.paste.onCopy, true);
document.addEventListener('cut', Writer.paste.onCopy, true);
document.addEventListener('paste', Writer.paste.onHfPaste, true);

/* "Paste as text" chip near the caret. */
Writer.paste.chip = null;
Writer.paste.showChip = function showChip(text) {
  var P = Writer.paste;
  var b = P.chip;
  if (!b) {
    b = P.chip = document.createElement('button');
    b.type = 'button'; b.id = 'dlPasteChip'; b.textContent = 'Paste as text';
    b.setAttribute('style', 'position:fixed;z-index:9999;font:12px sans-serif;padding:3px 8px;border-radius:12px;border:1px solid #888;background:#fff;color:#222;box-shadow:0 1px 4px rgba(0,0,0,.25);cursor:pointer;');
    b.addEventListener('mousedown', function (ev) { ev.preventDefault(); });
    b.addEventListener('click', function (ev) { ev.preventDefault(); P.asText(); });
    document.body.appendChild(b);
  }
  P.lastText = text;
  var sel = window.getSelection(), x = 20, y = 80;
  if (sel && sel.rangeCount) {
    var r = sel.getRangeAt(0).getBoundingClientRect();
    if (r && (r.top || r.left)) { x = r.left; y = r.bottom + 6; }
  }
  b.style.left = Math.max(4, Math.min(window.innerWidth - 120, x)) + 'px';
  b.style.top = Math.max(4, Math.min(window.innerHeight - 30, y)) + 'px';
  b.hidden = false;
  clearTimeout(P.chipTimer);
  P.chipTimer = setTimeout(P.hideChip, P.CHIP_MS);
};
Writer.paste.hideChip = function hideChip() { if (Writer.paste.chip) Writer.paste.chip.hidden = true; };

/* Replace the just-pasted content with plain text (net one undo step). */
Writer.paste.asText = function asText() {
  var P = Writer.paste, h = Writer.history;
  P.hideChip();
  if (P.lastText == null) return;
  h.undo();
  h.checkpoint();
  Writer.editor.pastePlain(P.lastText);
  h.commit();
  P.lastText = null;
};

document.addEventListener('keydown', function (e) {
  if ((e.ctrlKey || e.metaKey) && e.shiftKey && (e.key === 'v' || e.key === 'V')) Writer.paste.shiftUntil = Date.now() + 1000;
  else if (Writer.paste.chip && !Writer.paste.chip.hidden && !e.ctrlKey && !e.metaKey) Writer.paste.hideChip();
}, true);
