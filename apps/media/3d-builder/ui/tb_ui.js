/* 3D Builder — tb_ui.js: boot, toolbar, menus, panels, keyboard, history glue. TD3 */

import { createScene } from '../core/tb_scene.js';
import { createHistory } from '../core/tb_history.js';
import * as Theme from './tb_theme.js';
import * as Dlg from './tb_dlg.js';
import { SHAPE_TYPES, LIGHT_TYPES, loadAutosaveAsync, saveAutosaveAsync } from '../core/tb_io.js';
import { attachPanels } from './tb_ui_panels.js';
import { wireFileActions } from './tb_ui_files.js';

function $(id) { return document.getElementById(id); }

function inField(el) {
  if (!el) return false;
  const t = (el.tagName || '').toLowerCase();
  if (t === 'input' || t === 'textarea' || t === 'select') return true;
  return !!el.isContentEditable;
}

/** Boot the 3D Builder UI, toolbar, panels, file actions, and keyboard shortcuts. */
export function boot() {
  const viewport = $('viewport');
  if (!viewport) return;

  const ui = {
    $: $,
    applying: false
  };

  const scene = createScene(viewport, {
    onSelect: function () { ui.refreshAll(); },
    onObjectChange: function () { ui.fillProps(true); ui.updateStatus(); },
    onChange: function () { /* history.push is called by the action */ }
  });
  ui.scene = scene;

  Theme.onChange(function (eff) { scene.setTheme(eff); });
  scene.setTheme(Theme.resolve());

  if (!scene.webglOk()) {
    Dlg.message('3D Builder', 'This browser could not start WebGL, so the 3D view cannot open.');
  }

  const history = createHistory({
    getState: function () { return scene.getState(); },
    setState: function (s) {
      ui.applying = true;
      scene.setState(s);
      ui.applying = false;
      ui.refreshAll();
    }
  });
  ui.history = history;

  function autosave() {
    saveAutosaveAsync(scene.getProject());
  }

  function refreshHistory() {
    const u = $('undoBtn');
    const r = $('redoBtn');
    if (u) u.disabled = !history.canUndo();
    if (r) r.disabled = !history.canRedo();
  }

  function commit() {
    if (ui.applying) return;
    history.push();
    autosave();
    refreshHistory();
  }

  function closeMenus() {
    ['addMenu', 'alignMenu'].forEach(function (id) {
      const menu = $(id);
      if (menu) menu.hidden = true;
    });
    if ($('addBtn')) $('addBtn').setAttribute('aria-expanded', 'false');
    if ($('alignBtn')) $('alignBtn').setAttribute('aria-expanded', 'false');
  }

  function closePanels() {
    const lp = $('listPanel');
    const pp = $('propsPanel');
    const ov = $('panelOverlay');
    if (lp) lp.classList.remove('open');
    if (pp) pp.classList.remove('open');
    if (ov) ov.hidden = true;
    if ($('listToggle')) $('listToggle').classList.remove('on');
    if ($('propsToggle')) $('propsToggle').classList.remove('on');
  }

  function togglePanel(which) {
    const lp = $('listPanel');
    const pp = $('propsPanel');
    const ov = $('panelOverlay');
    const target = which === 'list' ? lp : pp;
    if (!target) return;
    const willOpen = !target.classList.contains('open');
    if (lp) lp.classList.remove('open');
    if (pp) pp.classList.remove('open');
    if (willOpen) {
      target.classList.add('open');
      if (ov) ov.hidden = false;
    } else if (ov) ov.hidden = true;
    if ($('listToggle')) $('listToggle').classList.toggle('on', !!(lp && lp.classList.contains('open')));
    if ($('propsToggle')) $('propsToggle').classList.toggle('on', !!(pp && pp.classList.contains('open')));
  }

  async function renameSelected() {
    const rec = scene.getProps();
    if (!rec) return;
    const name = await Dlg.promptDlg({
      title: 'Rename',
      label: 'Name',
      value: rec.name,
      required: true
    });
    if (name == null || name === rec.name) return;
    scene.applyProps({ name: name }, false);
    commit();
    ui.refreshAll();
  }

  ui.autosave = autosave;
  ui.commit = commit;
  ui.refreshHistory = refreshHistory;
  ui.closeMenus = closeMenus;
  ui.closePanels = closePanels;
  ui.renameSelected = renameSelected;
  ui.refreshAll = function () {
    ui.refreshList();
    ui.fillProps(false);
    refreshHistory();
    ui.updateModeSeg();
    ui.updateViewSeg();
    ui.updateSnapBtn();
    ui.updateStatus();
  };

  attachPanels(ui);
  wireFileActions(ui);

  history.onChange(function () { refreshHistory(); });

  loadAutosaveAsync().then(function (saved) {
    if (saved && saved.project && saved.project.objects && saved.project.objects.length) {
      scene.loadProject(saved.project);
    }
    history.reset();
    ui.refreshAll();
  });

  function wireMenu(btnId, menuId, wrapSel, onItem) {
    const btn = $(btnId);
    const menu = $(menuId);
    if (!btn || !menu) return;
    btn.addEventListener('click', function (e) {
      e.stopPropagation();
      const open = menu.hidden;
      closeMenus();
      menu.hidden = !open;
      btn.setAttribute('aria-expanded', open ? 'true' : 'false');
    });
    menu.addEventListener('click', function (e) {
      const b = e.target.closest('button');
      if (b) onItem(b, e);
    });
    document.addEventListener('click', function (e) {
      if (!menu.hidden && !e.target.closest(wrapSel)) closeMenus();
    });
  }

  wireMenu('addBtn', 'addMenu', '.add-wrap', function (b) {
    const type = b.getAttribute('data-type');
    if (!type) return;
    closeMenus();
    closePanels();
    if (SHAPE_TYPES.indexOf(type) < 0 && LIGHT_TYPES.indexOf(type) < 0) return;
    scene.addObject(type);
    commit();
    ui.refreshAll();
  });

  wireMenu('alignBtn', 'alignMenu', '#alignWrap', function (b) {
    const a = b.getAttribute('data-align');
    if (!a) return;
    closeMenus();
    const parts = a.split(',');
    const axis = parseInt(parts[0], 10);
    const mode = parts[1];
    if (scene.alignSelected(axis, mode)) { commit(); ui.refreshAll(); }
  });

  const modeSeg = $('modeSeg');
  if (modeSeg) {
    modeSeg.addEventListener('click', function (e) {
      const b = e.target.closest('button[data-v]');
      if (!b) return;
      scene.setMode(b.getAttribute('data-v'));
      ui.updateModeSeg();
      ui.updateStatus();
    });
  }
  const viewSeg = $('viewSeg');
  if (viewSeg) {
    viewSeg.addEventListener('click', function (e) {
      const b = e.target.closest('button[data-v]');
      if (!b) return;
      scene.setView(b.getAttribute('data-v'));
      ui.updateViewSeg();
    });
  }
  if ($('snapBtn')) {
    $('snapBtn').addEventListener('click', function () {
      scene.setSnap(!scene.getSnap());
      ui.updateSnapBtn();
      ui.updateStatus();
    });
  }
  if ($('frameBtn')) $('frameBtn').addEventListener('click', function () { scene.frameSelected(); });
  if ($('undoBtn')) $('undoBtn').addEventListener('click', function () { history.undo(); autosave(); });
  if ($('redoBtn')) $('redoBtn').addEventListener('click', function () { history.redo(); autosave(); });
  if ($('groupBtn')) {
    $('groupBtn').addEventListener('click', function () {
      if (scene.groupSelected()) { commit(); ui.refreshAll(); }
    });
  }
  if ($('ungroupBtn')) {
    $('ungroupBtn').addEventListener('click', function () {
      if (scene.ungroupSelected()) { commit(); ui.refreshAll(); }
    });
  }
  if ($('listToggle')) $('listToggle').addEventListener('click', function () { togglePanel('list'); });
  if ($('propsToggle')) $('propsToggle').addEventListener('click', function () { togglePanel('props'); });
  if ($('panelOverlay')) $('panelOverlay').addEventListener('click', closePanels);

  document.addEventListener('keydown', function (e) {
    if (Dlg.isOpen()) return;
    if (inField(e.target)) {
      if ((e.ctrlKey || e.metaKey) && (e.key === 'z' || e.key === 'y' || e.key === 'Z')) {
        /* let fields keep their own undo */
      }
      return;
    }
    const key = e.key;
    const ctrl = e.ctrlKey || e.metaKey;
    if (ctrl && key.toLowerCase() === 'z' && !e.shiftKey) {
      e.preventDefault();
      history.undo();
      autosave();
      return;
    }
    if (ctrl && (key.toLowerCase() === 'y' || (key.toLowerCase() === 'z' && e.shiftKey))) {
      e.preventDefault();
      history.redo();
      autosave();
      return;
    }
    if (ctrl && key.toLowerCase() === 'g') {
      e.preventDefault();
      if (e.shiftKey) {
        if (scene.ungroupSelected()) { commit(); ui.refreshAll(); }
      } else if (scene.groupSelected()) { commit(); ui.refreshAll(); }
      return;
    }
    if (ctrl && key.toLowerCase() === 'd') {
      e.preventDefault();
      if (scene.duplicateSelected()) { commit(); ui.refreshAll(); }
      return;
    }
    if (key === 'Delete' || key === 'Backspace') {
      e.preventDefault();
      if (scene.deleteSelected()) { commit(); ui.refreshAll(); }
      return;
    }
    if (key === 'w' || key === 'W') {
      scene.setMode('translate'); ui.updateModeSeg(); ui.updateStatus(); return;
    }
    if (key === 'e' || key === 'E') {
      scene.setMode('rotate'); ui.updateModeSeg(); ui.updateStatus(); return;
    }
    if (key === 'r' || key === 'R') {
      scene.setMode('scale'); ui.updateModeSeg(); ui.updateStatus(); return;
    }
    if (key === 'f' || key === 'F') {
      e.preventDefault();
      scene.frameSelected();
      return;
    }
    if (key === 'Escape') {
      closeMenus();
      closePanels();
      scene.deselect();
      ui.refreshAll();
    }
  });

  window.addEventListener('beforeunload', function () { autosave(); });
  ui.refreshAll();
}
