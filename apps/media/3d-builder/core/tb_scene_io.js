/* 3D Builder — tb_scene_io.js: project load/save, GLB/OBJ/STL/PNG export, GLB/glTF import. */

import * as THREE from 'three';
import { PLACE_STEP, nextName, nextOffset, makeProject, makeId } from './tb_io.js';
import { parseGLTF, exportGLB, exportOBJ, exportSTL, arrayBufferToDataURL } from './tb_export.js';

function sortByParent(list) {
  const byId = new Map();
  list.forEach(function (o) { if (o.id) byId.set(o.id, o); });
  function depth(o) {
    let d = 0, cur = o;
    const seen = new Set();
    while (cur && cur.parentId && byId.has(cur.parentId) && !seen.has(cur.id)) {
      seen.add(cur.id);
      cur = byId.get(cur.parentId);
      d += 1;
    }
    return d;
  }
  return list.slice().sort(function (a, b) { return depth(a) - depth(b); });
}

/** Attach project serialization, texture/model store management, and import/export onto ctx. */
export function attachSceneIO(ctx) {
  function getProject() {
    const list = [];
    ctx.walkEditable(ctx.objects, function (n) { list.push(ctx.recordOf(n)); });
    return makeProject(list, {
      skyCustom: ctx.skyCustom,
      sky: ctx.skyColor,
      textures: ctx.textureStore,
      models: ctx.modelStore
    });
  }

  function clearObjects() {
    ctx.detachPivot();
    ctx.selection = [];
    ctx.boxHelper.visible = false;
    while (ctx.objects.children.length) {
      const n = ctx.objects.children[0];
      ctx.objects.remove(n);
      ctx.disposeNode(n);
    }
  }

  function loadProject(project, selectIds) {
    clearObjects();
    project = project || makeProject([]);
    ctx.textureStore = {};
    if (project.textures && typeof project.textures === 'object') {
      Object.keys(project.textures).forEach(function (k) {
        const t = project.textures[k];
        if (t && t.dataURL) ctx.textureStore[k] = { dataURL: t.dataURL };
      });
    }
    ctx.modelStore = {};
    if (project.models && typeof project.models === 'object') {
      Object.keys(project.models).forEach(function (k) {
        const m = project.models[k];
        if (m && m.dataURL) ctx.modelStore[k] = { dataURL: m.dataURL, name: m.name || '' };
      });
    }
    ctx.skyCustom = !!project.skyCustom;
    if (ctx.skyCustom && project.sky) ctx.skyColor = project.sky;
    ctx.applyBackground();
    const list = sortByParent(project.objects || []);
    const created = new Map();
    list.forEach(function (rec) {
      const node = ctx.makeNode(rec);
      created.set(rec.id, node);
      const parent = rec.parentId && created.get(rec.parentId);
      (parent || ctx.objects).add(node);
    });
    const ids = Array.isArray(selectIds) ? selectIds : (selectIds ? [selectIds] : []);
    const nodes = ids.map(function (id) { return created.get(id) || ctx.findById(id); }).filter(Boolean);
    ctx.setSelection(nodes, true);
    ctx.requestRender();
    ctx.emit('select');
    ctx.emit('change');
  }

  function getState() {
    return {
      project: getProject(),
      selectedIds: ctx.selection.map(function (n) { return n.userData.id; })
    };
  }

  function setState(s) {
    s = s || {};
    loadProject(s.project || makeProject([]), s.selectedIds || s.selectedId || null);
  }

  function putTexture(id, dataURL) {
    ctx.textureStore[id] = { dataURL: dataURL };
  }

  function buildExportGroup() {
    const g = new THREE.Group();
    function copyNode(node, destParent) {
      if (!node || (node.userData && node.userData.helper) || (node.userData && node.userData.placeholder)) return;
      if (node.name === '__pivot') return;
      if (node.isLight || node.isMesh) {
        destParent.add(node.clone());
        return;
      }
      const c = new THREE.Group();
      c.name = node.name || '';
      c.position.copy(node.position);
      c.quaternion.copy(node.quaternion);
      c.scale.copy(node.scale);
      c.visible = node.visible;
      destParent.add(c);
      node.children.forEach(function (ch) { copyNode(ch, c); });
    }
    ctx.objects.children.forEach(function (n) { copyNode(n, g); });
    /* A little light so exported files are not black in other viewers. */
    const h = new THREE.HemisphereLight(0xe8f0ff, 0x3d4a3a, 1.0);
    const d = new THREE.DirectionalLight(0xffffff, 1.0);
    d.position.set(6, 10, 4);
    g.add(h);
    g.add(d);
    return g;
  }

  function exportScene(format) {
    const root = buildExportGroup();
    if (format === 'glb') return exportGLB(root);
    if (format === 'obj') {
      try { return Promise.resolve(exportOBJ(root)); }
      catch (e) { return Promise.reject(e); }
    }
    if (format === 'stl') {
      try { return Promise.resolve(exportSTL(root)); }
      catch (e) { return Promise.reject(e); }
    }
    return Promise.reject(new Error('Unknown export format.'));
  }

  function capturePNG() {
    const helper = ctx.transform.getHelper();
    const hVis = helper ? helper.visible : false;
    const bVis = ctx.boxHelper.visible;
    if (helper) helper.visible = false;
    ctx.boxHelper.visible = false;
    ctx.renderer.render(ctx.scene, ctx.camera);
    const url = ctx.renderer.domElement.toDataURL('image/png');
    if (helper) helper.visible = hVis;
    ctx.boxHelper.visible = bVis;
    ctx.requestRender();
    return url;
  }

  function sitAndPlace(node) {
    node.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(node);
    if (!box.isEmpty()) {
      const size = box.getSize(new THREE.Vector3());
      const maxDim = Math.max(size.x, size.y, size.z, 0.0001);
      if (maxDim > 8) node.scale.multiplyScalar(2 / maxDim);
      else if (maxDim < 0.25) node.scale.multiplyScalar(1 / maxDim);
      node.updateMatrixWorld(true);
      box.setFromObject(node);
      node.position.y += -box.min.y;
    }
    const off = nextOffset(ctx.occupiedXZ(), PLACE_STEP);
    node.position.x += off[0];
    node.position.z += off[1];
  }

  function importModel(data, filename) {
    return parseGLTF(data, '').then(function (gltf) {
      const src = gltf.scene || (gltf.scenes && gltf.scenes[0]);
      if (!src) return Promise.reject(new Error('That file has no scene.'));
      const modelId = makeId();
      let stored = null;
      if (data instanceof ArrayBuffer) {
        stored = { dataURL: arrayBufferToDataURL(data, 'model/gltf-binary'), name: filename || 'model.glb' };
      } else if (typeof data === 'string') {
        stored = { dataURL: 'data:model/gltf+json;base64,' + btoa(unescape(encodeURIComponent(data))), name: filename || 'model.gltf' };
      }
      if (stored) ctx.modelStore[modelId] = stored;
      const wrap = new THREE.Group();
      wrap.userData = {
        id: makeId(),
        type: 'model',
        name: nextName('model', ctx.names()),
        color: '#94a3b8',
        locked: false,
        editable: true,
        modelId: stored ? modelId : null
      };
      wrap.name = wrap.userData.name;
      wrap.add(src);
      sitAndPlace(wrap);
      ctx.objects.add(wrap);
      ctx.setSelection([wrap]);
      ctx.emit('change');
      ctx.requestRender();
      return wrap;
    });
  }

  Object.assign(ctx, {
    getProject,
    loadProject,
    getState,
    setState,
    putTexture,
    exportScene,
    capturePNG,
    importModel
  });
}
