/* 3D Builder — tb_nodes.js: primitive/group/light/model creation, disposal, and serialization. */

import * as THREE from 'three';
import {
  DEFAULT_COLOR, DEFAULT_LIGHT_COLOR, nextName, radToDeg, degToRad, roundN,
  parseColorOr, makeId, isShapeType, isLightType, normalizeMaterial, normalizeTexture, normalizeLight
} from './tb_io.js';
import { makeTextTexture, textureFromDataURL } from './tb_tex.js';
import { parseGLTF, decodeModelPayload } from './tb_export.js';

const SEG = { sphereW: 24, sphereH: 16, cyl: 24, torusR: 12, torusT: 24 };

const _tmpPos = new THREE.Vector3();
const _tmpScale = new THREE.Vector3();
const _tmpBox = new THREE.Box3();

/** Build shared primitive and light-helper geometries used across the scene. */
export function createGeometries() {
  return {
    box: new THREE.BoxGeometry(1, 1, 1),
    sphere: new THREE.SphereGeometry(0.5, SEG.sphereW, SEG.sphereH),
    cylinder: new THREE.CylinderGeometry(0.5, 0.5, 1, SEG.cyl),
    cone: new THREE.ConeGeometry(0.5, 1, SEG.cyl),
    plane: new THREE.PlaneGeometry(1, 1),
    torus: new THREE.TorusGeometry(0.5, 0.2, SEG.torusR, SEG.torusT),
    lightPoint: new THREE.SphereGeometry(0.12, 10, 8),
    lightSpot: new THREE.ConeGeometry(0.12, 0.28, 10),
    lightDir: new THREE.OctahedronGeometry(0.12)
  };
}

/** Attach scene-graph query, factory, material, and disposal helpers onto ctx. */
export function attachNodes(ctx) {
  function isEditable(node) {
    return !!(node && node.userData && node.userData.id && node.userData.type);
  }

  function walkEditable(root, fn) {
    const kids = root.children;
    for (let i = 0; i < kids.length; i++) {
      const c = kids[i];
      if (!isEditable(c)) continue;
      if (fn(c) === false) return false;
      if (c.userData.type === 'group') {
        if (walkEditable(c, fn) === false) return false;
      }
    }
  }

  function findById(id) {
    if (!id) return null;
    let found = null;
    walkEditable(ctx.objects, function (n) {
      if (n.userData.id === id) { found = n; return false; }
    });
    return found;
  }

  function isDescendant(node, maybeAncestor) {
    let p = node ? node.parent : null;
    while (p) {
      if (p === maybeAncestor) return true;
      p = p.parent;
    }
    return false;
  }

  function boxOf(node) {
    _tmpBox.setFromObject(node);
    if (_tmpBox.isEmpty()) {
      node.getWorldPosition(_tmpPos);
      return {
        min: [_tmpPos.x - 0.1, _tmpPos.y - 0.1, _tmpPos.z - 0.1],
        max: [_tmpPos.x + 0.1, _tmpPos.y + 0.1, _tmpPos.z + 0.1]
      };
    }
    return {
      min: [_tmpBox.min.x, _tmpBox.min.y, _tmpBox.min.z],
      max: [_tmpBox.max.x, _tmpBox.max.y, _tmpBox.max.z]
    };
  }

  function combinedBox(nodes) {
    const box = new THREE.Box3();
    let any = false;
    (nodes || []).forEach(function (n) {
      if (!n.visible) return;
      _tmpBox.setFromObject(n);
      if (_tmpBox.isEmpty()) return;
      if (!any) { box.copy(_tmpBox); any = true; }
      else box.union(_tmpBox);
    });
    return any ? box : null;
  }

  function names() {
    const list = [];
    walkEditable(ctx.objects, function (n) { list.push(n.userData.name); });
    return list;
  }

  function occupiedXZ() {
    const pts = [];
    walkEditable(ctx.objects, function (n) {
      n.getWorldPosition(_tmpPos);
      pts.push([_tmpPos.x, _tmpPos.z]);
    });
    return pts;
  }

  function parentIdOf(node) {
    const p = node.parent;
    if (p && isEditable(p) && p.userData.type === 'group') return p.userData.id;
    return null;
  }

  function recordOf(node) {
    const e = node.rotation;
    const type = node.userData.type;
    const rec = {
      id: node.userData.id,
      type: type,
      name: node.userData.name,
      position: [roundN(node.position.x, 4), roundN(node.position.y, 4), roundN(node.position.z, 4)],
      rotation: [roundN(radToDeg(e.x), 3), roundN(radToDeg(e.y), 3), roundN(radToDeg(e.z), 3)],
      scale: type && isLightType(type) ? [1, 1, 1]
        : [roundN(node.scale.x, 4), roundN(node.scale.y, 4), roundN(node.scale.z, 4)],
      color: node.userData.color,
      visible: node.visible !== false,
      locked: !!node.userData.locked,
      parentId: parentIdOf(node)
    };
    if (isShapeType(type)) {
      rec.material = normalizeMaterial(node.userData.material);
      rec.texture = normalizeTexture(node.userData.texture);
    }
    if (isLightType(type)) {
      const L = node.userData.light || normalizeLight({}, type);
      rec.intensity = L.intensity;
      rec.distance = L.distance;
      rec.angle = L.angle;
      rec.penumbra = L.penumbra;
    }
    if (type === 'model') rec.modelId = node.userData.modelId || null;
    return rec;
  }

  function disposeMap(mesh) {
    if (mesh && mesh.material && mesh.material.map) {
      mesh.material.map.dispose();
      mesh.material.map = null;
    }
  }

  function applyMaterial(mesh, mat) {
    if (!mesh.material || !isShapeType(mesh.userData.type)) return;
    const m = normalizeMaterial(mat);
    mesh.userData.material = m;
    mesh.material.roughness = m.roughness;
    mesh.material.metalness = m.metalness;
    mesh.material.opacity = m.opacity;
    mesh.material.transparent = m.opacity < 0.999;
    mesh.material.depthWrite = m.opacity >= 0.999;
    mesh.material.needsUpdate = true;
  }

  function applyTextureToMesh(mesh, texRec) {
    if (!mesh || !isShapeType(mesh.userData.type)) return;
    disposeMap(mesh);
    texRec = normalizeTexture(texRec);
    mesh.userData.texture = texRec;
    if (!texRec) {
      mesh.material.map = null;
      mesh.material.needsUpdate = true;
      ctx.requestRender();
      return;
    }
    if (texRec.kind === 'text') {
      mesh.material.map = makeTextTexture(texRec);
      mesh.material.needsUpdate = true;
      ctx.requestRender();
      return;
    }
    if (texRec.kind === 'image' && texRec.id && ctx.textureStore[texRec.id]) {
      const id = texRec.id;
      textureFromDataURL(ctx.textureStore[id].dataURL).then(function (tex) {
        if (!mesh.userData.texture || mesh.userData.texture.id !== id) {
          tex.dispose();
          return;
        }
        disposeMap(mesh);
        mesh.material.map = tex;
        mesh.material.needsUpdate = true;
        ctx.requestRender();
      }).catch(function () { /* skip bad image */ });
    }
  }

  function getLight(node) {
    if (!node) return null;
    return node.children.find(function (c) { return c.isLight; }) || null;
  }

  function applyLightProps(node) {
    const L = node.userData.light;
    const light = getLight(node);
    if (!light || !L) return;
    light.color.set(node.userData.color || DEFAULT_LIGHT_COLOR);
    light.intensity = L.intensity;
    if (light.distance != null) light.distance = L.distance;
    if (light.angle != null) light.angle = degToRad(L.angle);
    if (light.penumbra != null) light.penumbra = L.penumbra;
    const helper = node.children.find(function (c) { return c.userData && c.userData.helper; });
    if (helper && helper.material) helper.material.color.set(node.userData.color || DEFAULT_LIGHT_COLOR);
  }

  function applyBaseTransform(node, rec) {
    node.name = node.userData.name;
    node.visible = rec.visible !== false;
    node.position.set(rec.position[0], rec.position[1], rec.position[2]);
    node.rotation.set(degToRad(rec.rotation[0]), degToRad(rec.rotation[1]), degToRad(rec.rotation[2]));
    if (rec.scale) node.scale.set(rec.scale[0], rec.scale[1], rec.scale[2]);
  }

  function makeMesh(rec) {
    const type = rec.type;
    const geo = ctx.geometries[type];
    const color = parseColorOr(rec.color, DEFAULT_COLOR);
    const matSpec = normalizeMaterial(rec.material);
    const mat = new THREE.MeshStandardMaterial({
      color: color,
      metalness: matSpec.metalness,
      roughness: matSpec.roughness,
      opacity: matSpec.opacity,
      transparent: matSpec.opacity < 0.999,
      side: type === 'plane' ? THREE.DoubleSide : THREE.FrontSide
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.castShadow = false;
    mesh.receiveShadow = false;
    mesh.userData = {
      id: rec.id || makeId(),
      type: type,
      name: rec.name || nextName(type, names()),
      color: color,
      material: matSpec,
      texture: normalizeTexture(rec.texture),
      locked: !!rec.locked,
      editable: true
    };
    applyBaseTransform(mesh, rec);
    applyTextureToMesh(mesh, mesh.userData.texture);
    return mesh;
  }

  function makeGroup(rec) {
    const g = new THREE.Group();
    g.userData = {
      id: rec.id || makeId(),
      type: 'group',
      name: rec.name || nextName('group', names()),
      color: parseColorOr(rec.color, '#94a3b8'),
      locked: !!rec.locked,
      editable: true
    };
    applyBaseTransform(g, rec);
    return g;
  }

  function makeLight(rec) {
    const type = rec.type;
    const color = parseColorOr(rec.color, DEFAULT_LIGHT_COLOR);
    const L = normalizeLight(rec, type);
    const root = new THREE.Group();
    let light;
    let helperGeo;
    if (type === 'light-point') {
      light = new THREE.PointLight(color, L.intensity, L.distance);
      helperGeo = ctx.geometries.lightPoint;
    } else if (type === 'light-spot') {
      light = new THREE.SpotLight(color, L.intensity, L.distance, degToRad(L.angle), L.penumbra);
      helperGeo = ctx.geometries.lightSpot;
    } else {
      light = new THREE.DirectionalLight(color, L.intensity);
      helperGeo = ctx.geometries.lightDir;
    }
    light.name = '__light';
    root.add(light);
    if (type === 'light-spot' || type === 'light-directional') {
      light.target.position.set(0, -1, 0);
      root.add(light.target);
    }
    const helper = new THREE.Mesh(helperGeo, new THREE.MeshBasicMaterial({ color: color }));
    helper.userData.helper = true;
    helper.userData.pickParent = true;
    if (type === 'light-spot') helper.rotation.x = Math.PI;
    root.add(helper);
    root.userData = {
      id: rec.id || makeId(),
      type: type,
      name: rec.name || nextName(type, names()),
      color: color,
      light: L,
      locked: !!rec.locked,
      editable: true
    };
    applyBaseTransform(root, {
      visible: rec.visible,
      position: rec.position,
      rotation: rec.rotation
    });
    return root;
  }

  function isSharedGeo(geo) {
    if (!geo) return false;
    for (const k in ctx.geometries) {
      if (ctx.geometries[k] === geo) return true;
    }
    return false;
  }

  function clearModelChildren(root) {
    root.children.slice().forEach(function (ch) {
      if (ch.userData && ch.userData.placeholder) {
        root.remove(ch);
        if (ch.geometry && !isSharedGeo(ch.geometry)) ch.geometry.dispose();
        if (ch.material) ch.material.dispose();
      }
    });
  }

  function addPlaceholder(root) {
    const ph = new THREE.Mesh(
      ctx.geometries.box,
      new THREE.MeshStandardMaterial({ color: 0x94a3b8, wireframe: true, roughness: 0.8 })
    );
    ph.userData.placeholder = true;
    root.add(ph);
  }

  function fillModel(root, dataURL) {
    if (!dataURL) return;
    let data;
    try { data = decodeModelPayload(dataURL); } catch (e) { return; }
    parseGLTF(data, '').then(function (gltf) {
      if (!root.parent && root !== ctx.objects) return;
      clearModelChildren(root);
      /* Drop previous loaded scene, keep wrapper transform. */
      root.children.slice().forEach(function (ch) {
        if (ch.userData && ch.userData.placeholder) return;
        if (ch.userData && ch.userData.helper) return;
        root.remove(ch);
        ch.traverse(function (n) {
          if (n.geometry && !isSharedGeo(n.geometry)) n.geometry.dispose();
        });
      });
      const src = gltf.scene || (gltf.scenes && gltf.scenes[0]);
      if (src) root.add(src);
      ctx.requestRender();
    }).catch(function () { /* leave placeholder */ });
  }

  function makeModel(rec) {
    const g = new THREE.Group();
    g.userData = {
      id: rec.id || makeId(),
      type: 'model',
      name: rec.name || nextName('model', names()),
      color: parseColorOr(rec.color, '#94a3b8'),
      locked: !!rec.locked,
      editable: true,
      modelId: rec.modelId || null
    };
    applyBaseTransform(g, rec);
    addPlaceholder(g);
    if (rec.modelId && ctx.modelStore[rec.modelId]) fillModel(g, ctx.modelStore[rec.modelId].dataURL);
    return g;
  }

  function makeNode(rec) {
    if (rec.type === 'group') return makeGroup(rec);
    if (rec.type === 'model') return makeModel(rec);
    if (isLightType(rec.type)) return makeLight(rec);
    return makeMesh(rec);
  }

  function disposeNode(node) {
    node.traverse(function (ch) {
      if (ch.geometry && !isSharedGeo(ch.geometry)) ch.geometry.dispose();
      if (ch.material) {
        disposeMap(ch);
        const mats = Array.isArray(ch.material) ? ch.material : [ch.material];
        mats.forEach(function (m) { if (m && m.dispose) m.dispose(); });
      }
    });
  }

  function cloneSubtree(node, nameSet) {
    const rec = recordOf(node);
    rec.id = makeId();
    rec.name = nextName(rec.type, nameSet);
    rec.parentId = null;
    nameSet.push(rec.name);
    const copy = makeNode(rec);
    if (node.userData.type === 'group') {
      node.children.forEach(function (ch) {
        if (isEditable(ch)) copy.add(cloneSubtree(ch, nameSet));
      });
    }
    return copy;
  }

  Object.assign(ctx, {
    isEditable,
    walkEditable,
    findById,
    isDescendant,
    boxOf,
    combinedBox,
    names,
    occupiedXZ,
    recordOf,
    applyMaterial,
    applyTextureToMesh,
    applyLightProps,
    makeNode,
    disposeNode,
    cloneSubtree
  });
}
