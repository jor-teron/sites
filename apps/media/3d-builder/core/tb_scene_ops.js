/* 3D Builder — tb_scene_ops.js: selection, add/delete/duplicate, groups, props, align, snap. */

import * as THREE from 'three';
import {
  SHAPE_TYPES, LIGHT_TYPES, DEFAULT_COLOR, DEFAULT_LIGHT_COLOR, DEFAULT_MATERIAL,
  PLACE_STEP, sitHeight, defaultRotationDeg, nextName, nextOffset,
  degToRad, parseColorOr, makeId, isShapeType, isLightType, normalizeLight
} from './tb_io.js';
import { snapBoxes, OBJECT_SNAP_THRESHOLD, alignItems, distributeItems } from './tb_align.js';

const _tmpPos = new THREE.Vector3();

/** Attach selection, CRUD, property, grouping, alignment, and object-snap operations onto ctx. */
export function attachSceneOps(ctx) {
  function setSelection(nodes, quiet) {
    const uniq = [];
    (nodes || []).forEach(function (n) {
      if (n && ctx.isEditable(n) && uniq.indexOf(n) < 0) uniq.push(n);
    });
    ctx.selection = uniq;
    ctx.attachGizmo();
    if (!quiet) ctx.emit('select');
  }

  function select(node, add, quiet) {
    if (!node) {
      setSelection([], quiet);
      return;
    }
    if (add) {
      const i = ctx.selection.indexOf(node);
      if (i >= 0) {
        const next = ctx.selection.slice();
        next.splice(i, 1);
        setSelection(next, quiet);
      } else {
        setSelection(ctx.selection.concat([node]), quiet);
      }
    } else {
      setSelection([node], quiet);
    }
  }

  function deselect(quiet) { setSelection([], quiet); }

  function addFromRecord(rec, doSelect) {
    const node = ctx.makeNode(rec);
    ctx.objects.add(node);
    if (doSelect) select(node);
    else ctx.requestRender();
    return node;
  }

  function addObject(type) {
    if (SHAPE_TYPES.indexOf(type) < 0 && LIGHT_TYPES.indexOf(type) < 0) return null;
    const off = nextOffset(ctx.occupiedXZ(), PLACE_STEP);
    const rec = {
      id: makeId(),
      type: type,
      name: nextName(type, ctx.names()),
      position: [off[0], sitHeight(type), off[1]],
      rotation: defaultRotationDeg(type),
      scale: [1, 1, 1],
      color: isLightType(type) ? DEFAULT_LIGHT_COLOR : DEFAULT_COLOR,
      visible: true,
      locked: false,
      parentId: null,
      material: Object.assign({}, DEFAULT_MATERIAL),
      texture: null
    };
    if (isLightType(type)) Object.assign(rec, normalizeLight({}, type));
    const node = addFromRecord(rec, true);
    ctx.emit('change');
    return node;
  }

  function removeNode(node) {
    if (!node) return false;
    const drop = [];
    if (node.userData.type === 'group') {
      ctx.walkEditable(node, function (c) { drop.push(c); });
    }
    drop.push(node);
    const nextSel = ctx.selection.filter(function (s) { return drop.indexOf(s) < 0 && s !== node; });
    if (node.parent) node.parent.remove(node);
    ctx.disposeNode(node);
    setSelection(nextSel, true);
    ctx.emit('change');
    return true;
  }

  function deleteSelected() {
    const roots = ctx.transformTargets();
    if (!roots.length) return false;
    roots.slice().forEach(function (n) { removeNode(n); });
    return true;
  }

  function duplicateSelected() {
    const roots = ctx.transformTargets();
    if (!roots.length) return null;
    const nameSet = ctx.names();
    const created = [];
    roots.forEach(function (n) {
      const copy = ctx.cloneSubtree(n, nameSet);
      copy.position.x += PLACE_STEP;
      const parent = (n.parent && ctx.isEditable(n.parent)) ? n.parent : ctx.objects;
      parent.add(copy);
      created.push(copy);
    });
    setSelection(created);
    ctx.emit('change');
    return created[0] || null;
  }

  function listObjects() {
    const out = [];
    function walk(root, depth) {
      root.children.forEach(function (c) {
        if (!ctx.isEditable(c)) return;
        out.push({
          id: c.userData.id,
          name: c.userData.name,
          type: c.userData.type,
          color: c.userData.color,
          visible: c.visible !== false,
          locked: !!c.userData.locked,
          depth: depth
        });
        if (c.userData.type === 'group') walk(c, depth + 1);
      });
    }
    walk(ctx.objects, 0);
    return out;
  }

  function getProps() {
    const n = ctx.primary();
    if (!n) return null;
    const rec = ctx.recordOf(n);
    rec.selectedCount = ctx.selection.length;
    rec.selectedIds = ctx.selection.map(function (o) { return o.userData.id; });
    rec.skyCustom = ctx.skyCustom;
    rec.sky = ctx.skyColor;
    return rec;
  }

  function applyProps(partial, live) {
    const node = ctx.primary();
    if (!node || !partial) return false;
    if (partial.name != null) {
      const nm = String(partial.name).trim();
      if (nm) { node.userData.name = nm; node.name = nm; }
    }
    if (!node.userData.locked) {
      if (partial.position) node.position.set(partial.position[0], partial.position[1], partial.position[2]);
      if (partial.rotation) {
        node.rotation.set(degToRad(partial.rotation[0]), degToRad(partial.rotation[1]), degToRad(partial.rotation[2]));
      }
      if (partial.scale && !isLightType(node.userData.type)) {
        const sx = Math.max(0.01, Math.abs(Number(partial.scale[0])) || 0.01);
        const sy = Math.max(0.01, Math.abs(Number(partial.scale[1])) || 0.01);
        const sz = Math.max(0.01, Math.abs(Number(partial.scale[2])) || 0.01);
        node.scale.set(sx, sy, sz);
      }
    }
    if (partial.color) {
      const c = parseColorOr(partial.color, node.userData.color);
      node.userData.color = c;
      if (node.material && node.material.color) node.material.color.set(c);
      if (isLightType(node.userData.type)) ctx.applyLightProps(node);
    }
    if (partial.material && isShapeType(node.userData.type)) ctx.applyMaterial(node, partial.material);
    if (partial.texture !== undefined && isShapeType(node.userData.type)) ctx.applyTextureToMesh(node, partial.texture);
    if (partial.visible != null) node.visible = !!partial.visible;
    if (partial.locked != null) {
      node.userData.locked = !!partial.locked;
      ctx.attachGizmo();
    }
    if (isLightType(node.userData.type) && node.userData.light) {
      const cur = node.userData.light;
      node.userData.light = normalizeLight(Object.assign({}, cur, {
        intensity: partial.intensity != null ? partial.intensity : cur.intensity,
        distance: partial.distance != null ? partial.distance : cur.distance,
        angle: partial.angle != null ? partial.angle : cur.angle,
        penumbra: partial.penumbra != null ? partial.penumbra : cur.penumbra
      }), node.userData.type);
      ctx.applyLightProps(node);
    }
    ctx.updateHelper();
    ctx.requestRender();
    ctx.emit(live ? 'objectChange' : 'change');
    return true;
  }

  function setVisible(id, vis) {
    const n = ctx.findById(id);
    if (!n) return false;
    n.visible = !!vis;
    ctx.attachGizmo();
    ctx.emit('change');
    return true;
  }

  function setLocked(id, locked) {
    const n = ctx.findById(id);
    if (!n) return false;
    n.userData.locked = !!locked;
    ctx.attachGizmo();
    ctx.emit('change');
    return true;
  }

  function groupSelected() {
    const roots = ctx.transformTargets();
    if (roots.length < 2) return null;
    const box = ctx.combinedBox(roots);
    const c = box ? box.getCenter(new THREE.Vector3()) : new THREE.Vector3();
    const g = ctx.makeNode({
      id: makeId(),
      type: 'group',
      name: nextName('group', ctx.names()),
      position: [c.x, c.y, c.z],
      rotation: [0, 0, 0],
      scale: [1, 1, 1],
      color: '#94a3b8',
      visible: true,
      locked: false
    });
    /* Common parent if all share one, else the root. */
    let common = roots[0].parent;
    roots.forEach(function (n) {
      if (n.parent !== common) common = ctx.objects;
    });
    if (!common) common = ctx.objects;
    common.add(g);
    g.updateMatrixWorld(true);
    roots.forEach(function (n) { g.attach(n); });
    setSelection([g]);
    ctx.emit('change');
    return g;
  }

  function ungroupSelected() {
    const groups = ctx.selection.filter(function (n) { return n.userData.type === 'group'; });
    if (!groups.length) return false;
    const next = [];
    groups.forEach(function (g) {
      const dest = (g.parent && ctx.isEditable(g.parent) && g.parent.userData.type === 'group') ? g.parent : ctx.objects;
      const kids = g.children.filter(ctx.isEditable);
      kids.forEach(function (ch) { dest.attach(ch); next.push(ch); });
      if (g.parent) g.parent.remove(g);
    });
    setSelection(next);
    ctx.emit('change');
    return true;
  }

  function worldPos(node) {
    node.getWorldPosition(_tmpPos);
    return [_tmpPos.x, _tmpPos.y, _tmpPos.z];
  }

  function setWorldPosition(node, xyz) {
    _tmpPos.set(xyz[0], xyz[1], xyz[2]);
    if (node.parent) node.parent.worldToLocal(_tmpPos);
    node.position.copy(_tmpPos);
  }

  function alignSelected(axis, mode) {
    const roots = ctx.transformTargets();
    if (roots.length < 2) return false;
    const items = roots.map(function (n) {
      return { id: n.userData.id, box: ctx.boxOf(n), position: worldPos(n), node: n };
    });
    const map = (mode === 'distribute')
      ? distributeItems(items, axis)
      : alignItems(items, axis, mode);
    Object.keys(map).forEach(function (id) {
      const n = ctx.findById(id);
      if (n && !n.userData.locked) setWorldPosition(n, map[id]);
    });
    ctx.attachGizmo();
    ctx.emit('change');
    return true;
  }

  function applyObjectSnap() {
    const targets = ctx.transformTargets();
    if (!targets.length) return;
    const moving = ctx.combinedBox(targets);
    if (!moving) return;
    const movingBox = { min: [moving.min.x, moving.min.y, moving.min.z], max: [moving.max.x, moving.max.y, moving.max.z] };
    const others = [];
    ctx.walkEditable(ctx.objects, function (n) {
      if (targets.indexOf(n) >= 0) return;
      if (targets.some(function (t) { return ctx.isDescendant(n, t); })) return;
      if (!n.visible) return;
      others.push(ctx.boxOf(n));
    });
    const d = snapBoxes(movingBox, others, OBJECT_SNAP_THRESHOLD);
    if (!d[0] && !d[1] && !d[2]) return;
    targets.forEach(function (n) {
      n.getWorldPosition(_tmpPos);
      _tmpPos.x += d[0]; _tmpPos.y += d[1]; _tmpPos.z += d[2];
      setWorldPosition(n, [_tmpPos.x, _tmpPos.y, _tmpPos.z]);
    });
    if (ctx.transform.object === ctx.pivot) {
      ctx.pivot.position.x += d[0];
      ctx.pivot.position.y += d[1];
      ctx.pivot.position.z += d[2];
      ctx.pivot.updateMatrixWorld(true);
    }
  }

  Object.assign(ctx, {
    setSelection,
    select,
    deselect,
    addObject,
    deleteSelected,
    duplicateSelected,
    listObjects,
    getSelected: function () { return ctx.primary(); },
    getSelection: function () { return ctx.selection.slice(); },
    getProps,
    applyProps,
    setVisible,
    setLocked,
    groupSelected,
    ungroupSelected,
    alignSelected,
    applyObjectSnap
  });
}
