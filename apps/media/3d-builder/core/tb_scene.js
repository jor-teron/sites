/* 3D Builder — tb_scene.js: scene facade wiring viewport, nodes, operations, and IO. TD3
   Renders on demand only (no continuous loop). three.js r170, local vendor. */

import { attachViewport } from '../ui/tb_viewport.js';
import { attachNodes } from './tb_nodes.js';
import { attachSceneOps } from './tb_scene_ops.js';
import { attachSceneIO } from './tb_scene_io.js';

/** Create a 3D Builder scene controller inside viewportEl and return its public API. */
export function createScene(viewportEl, hooks) {
  hooks = hooks || {};
  const ctx = {
    hooks: hooks,
    selection: [],
    textureStore: {},
    modelStore: {},
    primary: function () {
      return ctx.selection.length ? ctx.selection[ctx.selection.length - 1] : null;
    },
    emit: function (kind) {
      if (kind === 'select' && hooks.onSelect) hooks.onSelect(ctx.primary(), ctx.selection);
      if (kind === 'change' && hooks.onChange) hooks.onChange();
      if (kind === 'objectChange' && hooks.onObjectChange) hooks.onObjectChange(ctx.primary(), ctx.selection);
    }
  };

  attachViewport(ctx, viewportEl);
  attachNodes(ctx);
  attachSceneOps(ctx);
  attachSceneIO(ctx);

  ctx.applySnap();
  ctx.setTheme('light');
  ctx.requestRender();

  return {
    addPrimitive: ctx.addObject,
    addObject: ctx.addObject,
    deleteSelected: ctx.deleteSelected,
    duplicateSelected: ctx.duplicateSelected,
    groupSelected: ctx.groupSelected,
    ungroupSelected: ctx.ungroupSelected,
    alignSelected: ctx.alignSelected,
    setVisible: ctx.setVisible,
    setLocked: ctx.setLocked,
    selectById: function (id, add) { const m = ctx.findById(id); if (m) ctx.select(m, !!add); return m; },
    deselect: function () { ctx.deselect(); },
    getSelected: ctx.getSelected,
    getSelection: ctx.getSelection,
    getProps: ctx.getProps,
    applyProps: ctx.applyProps,
    listObjects: ctx.listObjects,
    getProject: ctx.getProject,
    loadProject: ctx.loadProject,
    getState: ctx.getState,
    setState: ctx.setState,
    setMode: ctx.setMode,
    getMode: ctx.getMode,
    setSnap: ctx.setSnap,
    getSnap: ctx.getSnap,
    setView: ctx.setView,
    getView: ctx.getView,
    frameSelected: ctx.frameSelected,
    setTheme: ctx.setTheme,
    setSky: ctx.setSky,
    getSky: ctx.getSky,
    putTexture: ctx.putTexture,
    exportScene: ctx.exportScene,
    capturePNG: ctx.capturePNG,
    importModel: ctx.importModel,
    requestRender: ctx.requestRender,
    resize: ctx.resize,
    webglOk: ctx.webglOk,
    isDragging: ctx.isDragging
  };
}
