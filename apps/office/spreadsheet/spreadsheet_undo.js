/*
 * spreadsheet_undo.js
 * Undo / redo. Every change calls undoRecord(tag) BEFORE it edits the cells; a snapshot of
 * the workbook (formulas + styles, sheets, freeze, hidden, widths) and the selection is kept.
 * Colour-picker drags with the same tag inside CFG.undo.mergeMs count as one step.
 * History length: CFG.undo.limit.
 * SH8: sheet add, rename, delete, reorder, freeze and hide are covered.
 */
var UNDO = { past: [], future: [], lastTag: "", lastTime: 0, maxBytes: 16 * 1024 * 1024 };
var UNDO_MERGE_TAGS = ["fill-color", "text-color", "cell-fill", "cell-text"];

function undoStackBytes(arr) {
  var total = 0, i;
  for (i = 0; i < arr.length; i++) total += (arr[i] ? arr[i].length * 2 : 0);
  return total;
}
function undoTrimPast() {
  var bytes = undoStackBytes(UNDO.past);
  var limit = (typeof CFG !== "undefined" && CFG && CFG.undo && CFG.undo.limit) ? CFG.undo.limit : 100;
  var maxBytes = UNDO.maxBytes > 0 ? UNDO.maxBytes : 16 * 1024 * 1024;
  while (UNDO.past.length > 1 && (UNDO.past.length > limit || bytes > maxBytes)) {
    var old = UNDO.past.shift();
    bytes -= (old ? old.length * 2 : 0);
  }
}

/* (before SH24) undoCellGrid copied every cell, empty ones included.
function undoCellGrid(grid) {
  return grid.map(function (row) {
    return row.map(function (x) { return [x.formula, x.style]; });
  });
}
*/
function undoCellGrid(grid) {
  var list = [];
  forEachReal(grid, function (r, c, x) {
    if (!x) return;
    if ((x.formula == null || x.formula === "") && (x.value == null || x.value === "") && !styleDirty(x.style)) return;
    list.push([r, c, x.formula, x.style]);
  });
  return list;
}

function undoSnapshot() {
  stashSheetView();
  return JSON.stringify({
    active: workbook.active,
    s: [selR, selC, extR, extC, selMode],
    sheets: workbook.sheets.map(function (sh) {
      return {
        name: sh.name,
        c: undoCellGrid(sh.cells),
        widths: sh.widths.slice(),
        hiddenRows: sh.hiddenRows.slice(),
        hiddenCols: sh.hiddenCols.slice(),
        freeze: { rows: sh.freeze.rows || 0, cols: sh.freeze.cols || 0 },
        sel: (sh.sel || [0, 0, 0, 0, "cell"]).slice(),
        filters: sh.filters || { on: false, r1: 0, r2: 0, c1: 0, c2: 0, cols: {} },
        validations: sh.validations || [],
        merges: sh.merges || [],
        condFormats: sh.condFormats || [],
        charts: sh.charts || [],
        heights: sh.heights ? sh.heights.slice() : null,
        lazy: sh.lazy != null ? sh.lazy : undefined   /* SH49: a not-yet-loaded xlsx sheet stays one */
      };
    })
  });
}

function undoRecord(tag) {
  var now = Date.now();
  if (typeof sheetRenderDirty === "function") sheetRenderDirty();   /* SH46: an edit follows */
  if (UNDO_MERGE_TAGS.indexOf(tag) !== -1 && tag === UNDO.lastTag && now - UNDO.lastTime < CFG.undo.mergeMs) {
    UNDO.lastTime = now;
    return;
  }
  UNDO.past.push(undoSnapshot());
  undoTrimPast();
  UNDO.future = [];
  UNDO.lastTag = tag;
  UNDO.lastTime = now;
  undoButtons();
}

/* SH46: one full render per undo / redo */
function undoRestore(snap) {
  if (typeof sheetRenderDirty === "function") sheetRenderDirty();
  if (typeof sheetRenderBatch === "function") return sheetRenderBatch(function () { undoRestoreCore(snap); });
  return undoRestoreCore(snap);
}

/* (before SH46) function undoRestore(snap) { */
function undoRestoreCore(snap) {
  var d = JSON.parse(snap), i, r, c, sh, src, used = {};
  workbook.sheets = [];
  for (i = 0; i < d.sheets.length; i++) {
    src = d.sheets[i];
    sh = makeSheet(src.name || ("Sheet" + (i + 1)));
    sh.name = src.name || sh.name;
    /* (before SH24) dense snapshot: src.c[r][c] = [formula, style] for every cell.
    for (r = 0; r < ROWS; r++) {
      for (c = 0; c < COLS; c++) {
        sh.cells[r][c].formula = src.c[r][c][0];
        sh.cells[r][c].style = Object.assign(defaultStyle(), src.c[r][c][1] || {});
      }
    }
    */
    if (src.c && src.c.length && src.c[0] && src.c[0].length === 4 && typeof src.c[0][0] === "number") {
      for (r = 0; r < src.c.length; r++) {
        sh.cells[src.c[r][0]][src.c[r][1]] = {
          formula: src.c[r][2] || "",
          value: "",
          style: Object.assign(defaultStyle(), src.c[r][3] || {})
        };
      }
    } else if (src.c) {
      for (r = 0; r < ROWS && r < src.c.length; r++) {
        for (c = 0; c < COLS && src.c[r] && c < src.c[r].length; c++) {
          if (!src.c[r][c]) continue;
          sh.cells[r][c].formula = src.c[r][c][0];
          sh.cells[r][c].style = Object.assign(defaultStyle(), src.c[r][c][1] || {});
        }
      }
    }
    for (c = 0; c < COLS; c++) sh.widths[c] = src.widths && typeof src.widths[c] === "number" ? src.widths[c] : null;
    if (src.hiddenRows) { for (r = 0; r < ROWS; r++) sh.hiddenRows[r] = !!src.hiddenRows[r]; }
    if (src.hiddenCols) { for (c = 0; c < COLS; c++) sh.hiddenCols[c] = !!src.hiddenCols[c]; }
    sh.freeze = { rows: (src.freeze && src.freeze.rows) || 0, cols: (src.freeze && src.freeze.cols) || 0 };
    sh.sel = src.sel || [0, 0, 0, 0, "cell"];
    sh.filters = src.filters || { on: false, r1: 0, r2: 0, c1: 0, c2: 0, cols: {} };
    sh.validations = src.validations || [];
    sh.merges = src.merges || [];
    sh.condFormats = src.condFormats || [];
    sh.charts = src.charts || [];
    if (src.heights && sh.heights) {
      for (r = 0; r < ROWS; r++) sh.heights[r] = typeof src.heights[r] === "number" ? src.heights[r] : null;
    }
    /* SH49: a placeholder comes back as a placeholder (its raw worksheet is still kept) */
    if (src.lazy != null && typeof SHEET_LAZY !== "undefined" && SHEET_LAZY.raw[src.lazy]) sh.lazy = src.lazy;
    workbook.sheets.push(sh);
  }
  workbook.active = Math.max(0, Math.min(workbook.sheets.length - 1, d.active | 0));
  bindActiveSheet();
  if (typeof applyFilters === "function") {
    for (i = 0; i < workbook.sheets.length; i++) applyFilters(i);
  }
  selR = d.s[0]; selC = d.s[1]; extR = d.s[2]; extC = d.s[3];
  selMode = d.s[4] || "cell";
  UNDO.lastTag = "";
  blurEditing();
  afterChange();
  if (typeof applyWidths === "function") applyWidths();
  if (typeof renderSheetTabs === "function") renderSheetTabs();
  highlightSel();
  undoButtons();
}

function undo() {
  if (!UNDO.past.length) return;
  UNDO.future.push(undoSnapshot());
  undoRestore(UNDO.past.pop());
  setStatus(TXT.undone);
}

function redo() {
  if (!UNDO.future.length) return;
  UNDO.past.push(undoSnapshot());
  undoTrimPast();
  undoRestore(UNDO.future.pop());
  setStatus(TXT.redone);
}

function undoButtons() {
  var u = document.getElementById("btn-undo"), r = document.getElementById("btn-redo");
  if (u) u.disabled = !UNDO.past.length;
  if (r) r.disabled = !UNDO.future.length;
}

SHEET_INIT.push(function () {
  onBtn("btn-undo", undo);
  onBtn("btn-redo", redo);
  undoButtons();
});
