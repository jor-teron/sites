/* ============================================================
   FILE: modules/writer-format.js
   DF25: was modules/draftly-format.js (global Draftly is now Writer).
   PROJECT: Writer
   ROLE: Home-tab formatting wiring: B/I/U/S, super/sub, align,
         font and list selects, Ctrl shortcuts, toolbar sync.
         DW24: align buttons and Ctrl+L/E/R/J call setAlign.
   DEPENDS: config, editor, ui, lists (optional)
   ============================================================ */

/* (before DF25) var Draftly = window.Draftly || {}; window.Draftly = Draftly; */
var Writer = window.Writer || {};
window.Writer = Writer;

Writer.format = {};

/* Ctrl/Cmd shortcuts that only act inside an editor. */
Writer.format.onKey = function onKey(e) {
  if (!((e.ctrlKey || e.metaKey) && !e.altKey)) return;   /* Ctrl or Cmd */
  var key = e.key.toLowerCase();
  if (key === 's' || (key === 'p' && !e.shiftKey)) return;   /* docs / export own these */
  if (!Writer.editor.isInEditor(e.target) && document.activeElement &&
      !document.activeElement.classList.contains(Writer.config.editorClass)) return;
  if (key === 'b' || key === 'i' || key === 'u') {
    e.preventDefault();
    if (key === 'b') Writer.editor.execCmd('bold');
    if (key === 'i') Writer.editor.execCmd('italic');
    if (key === 'u') Writer.editor.execCmd('underline');
    return;
  }
  /* (before DW24) if (key === 'j' && !e.shiftKey) { e.preventDefault(); Writer.editor.execCmd('justifyFull'); return; } */
  if (key === 'x' && e.shiftKey) { e.preventDefault(); Writer.editor.execCmd('strikeThrough'); return; }
  if (e.shiftKey) return;
  /* DW24: body-editor alignment. Ctrl+Shift+L/E/R stay with the header/footer. */
  if (key === 'j') { e.preventDefault(); Writer.editor.setAlign('justify'); return; }
  if (key === 'e') { e.preventDefault(); Writer.editor.setAlign('center'); return; }
  if (key === 'l') { e.preventDefault(); Writer.editor.setAlign('left'); return; }
  if (key === 'r') { e.preventDefault(); Writer.editor.setAlign('right'); return; }
  if (e.key === '.' || e.code === 'Period') { e.preventDefault(); Writer.editor.setScript('superscript'); }
  else if (e.key === ',' || e.code === 'Comma') { e.preventDefault(); Writer.editor.setScript('subscript'); }
};

Writer.format.bind = function bind() {
  var cfg = Writer.config;
  var on = Writer.ui.onClick;
  document.addEventListener('keydown', Writer.format.onKey);

  on('boldBtn', function () { Writer.editor.execCmd('bold'); });
  on('italicBtn', function () { Writer.editor.execCmd('italic'); });
  on('underlineBtn', function () { Writer.editor.execCmd('underline'); });
  on('strikeBtn', function () { Writer.editor.execCmd('strikeThrough'); });
  on('superBtn', function () { Writer.editor.setScript('superscript'); });
  on('subBtn', function () { Writer.editor.setScript('subscript'); });
  /* (before DW24) on('alignLeftBtn', function () { Writer.editor.execCmd('justifyLeft'); }); */
  /* (before DW24) on('alignCenterBtn', function () { Writer.editor.execCmd('justifyCenter'); }); */
  /* (before DW24) on('alignRightBtn', function () { Writer.editor.execCmd('justifyRight'); }); */
  /* (before DW24) on('alignJustifyBtn', function () { Writer.editor.execCmd('justifyFull'); }); */
  on('alignLeftBtn', function () { Writer.editor.setAlign('left'); });
  on('alignCenterBtn', function () { Writer.editor.setAlign('center'); });
  on('alignRightBtn', function () { Writer.editor.setAlign('right'); });
  on('alignJustifyBtn', function () { Writer.editor.setAlign('justify'); });

  var fontFamilySelect = document.getElementById('fontFamilySelect');
  if (fontFamilySelect) {
    fontFamilySelect.addEventListener('change', function (e) {
      Writer.editor.restoreSelection();
      Writer.editor.setFontFamily(e.target.value);
    });
  }
  var fontSizeSelect = document.getElementById('fontSizeSelect');
  if (fontSizeSelect) {
    fontSizeSelect.addEventListener('change', function (e) {
      Writer.editor.restoreSelection();
      Writer.editor.applyFontSize(e.target.value);
    });
  }
  var listKindSelect = document.getElementById('listKindSelect');
  if (listKindSelect) {
    listKindSelect.addEventListener('change', function () {
      Writer.editor.restoreSelection();
      if (Writer.lists) Writer.lists.apply();
    });
  }
  var listSuffixSelect = document.getElementById('listSuffixSelect');
  if (listSuffixSelect) {
    listSuffixSelect.addEventListener('change', function () {
      Writer.editor.restoreSelection();
      if (Writer.lists) Writer.lists.applySuffix();
    });
  }

  /* Keep the toolbar in step with the caret (coalesced to once per frame). */
  var uiRaf = 0;
  document.addEventListener('selectionchange', function () {
    var active = document.activeElement;
    if (active && active.classList && active.classList.contains(cfg.editorClass)) {
      Writer.editor.activeEditor = active;
      Writer.editor.saveSelection();
      if (!uiRaf) {
        var raf = window.requestAnimationFrame || function (fn) { return setTimeout(fn, 16); };
        uiRaf = raf(function () {
          uiRaf = 0;
          Writer.ui.updateToolbarState();
        });
      }
    }
  });
};
