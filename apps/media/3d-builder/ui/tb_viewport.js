/* 3D Builder — tb_viewport.js: WebGL renderer, camera, controls, gizmo, pick, theme. */

import * as THREE from 'three';
import { OrbitControls } from '../vendor/three/examples/jsm/controls/OrbitControls.js';
import { TransformControls } from '../vendor/three/examples/jsm/controls/TransformControls.js';
import { SNAP, degToRad, parseColorOr } from '../core/tb_io.js';
import { createGeometries } from '../core/tb_nodes.js';

const THEME_VIEW = {
  light: { bg: 0xe8eef5, grid: 0xcbd5e1, gridCenter: 0x64748b, helper: 0xd97706 },
  dark: { bg: 0x0f172a, grid: 0x334155, gridCenter: 0x94a3b8, helper: 0xfbbf24 }
};

const _tmpPos = new THREE.Vector3();
const _tmpScale = new THREE.Vector3();
const _tmpMat = new THREE.Matrix4();
const _tmpMat2 = new THREE.Matrix4();

/** Create the Three.js viewport, controls, picking, and camera/theme helpers on ctx. */
export function attachViewport(ctx, viewportEl) {
  const geometries = createGeometries();
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(50, 1, 0.1, 200);
  camera.position.set(8, 6, 10);
  camera.lookAt(0, 0, 0);

  const renderer = new THREE.WebGLRenderer({
    antialias: true,
    alpha: false,
    powerPreference: 'low-power',
    preserveDrawingBuffer: false
  });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.shadowMap.enabled = false;
  viewportEl.appendChild(renderer.domElement);
  renderer.domElement.tabIndex = 0;
  renderer.domElement.style.display = 'block';
  renderer.domElement.style.width = '100%';
  renderer.domElement.style.height = '100%';
  renderer.domElement.style.outline = 'none';
  renderer.domElement.style.touchAction = 'none';

  const hemi = new THREE.HemisphereLight(0xe8f0ff, 0x3d4a3a, 1.05);
  hemi.name = '__defaultHemisphere';
  scene.add(hemi);
  const defDir = new THREE.DirectionalLight(0xffffff, 1.15);
  defDir.position.set(6, 10, 4);
  defDir.castShadow = false;
  defDir.name = '__defaultDirectional';
  scene.add(defDir);

  let grid = new THREE.GridHelper(20, 20, THEME_VIEW.light.gridCenter, THEME_VIEW.light.grid);
  grid.name = '__grid';
  scene.add(grid);
  const axes = new THREE.AxesHelper(2);
  axes.name = '__axes';
  scene.add(axes);

  const objects = new THREE.Group();
  objects.name = '__objects';
  scene.add(objects);

  const boxHelper = new THREE.BoxHelper(new THREE.Object3D(), THEME_VIEW.light.helper);
  boxHelper.visible = false;
  boxHelper.name = '__sel';
  scene.add(boxHelper);

  const orbit = new OrbitControls(camera, renderer.domElement);
  orbit.enableDamping = false;
  orbit.screenSpacePanning = true;
  orbit.minDistance = 1;
  orbit.maxDistance = 80;
  orbit.target.set(0, 0, 0);
  orbit.update();

  const transform = new TransformControls(camera, renderer.domElement);
  transform.setMode('translate');
  scene.add(transform.getHelper());

  const pivot = new THREE.Object3D();
  pivot.name = '__pivot';

  let snapOn = false;
  let viewName = 'perspective';
  let raf = 0;
  let lastTheme = 'light';
  let dragStarts = null;
  let pivotStartInv = null;
  const raycaster = new THREE.Raycaster();
  const pointer = new THREE.Vector2();
  let downX = 0, downY = 0, downOk = false, downAdd = false;

  ctx.geometries = geometries;
  ctx.scene = scene;
  ctx.camera = camera;
  ctx.renderer = renderer;
  ctx.objects = objects;
  ctx.boxHelper = boxHelper;
  ctx.orbit = orbit;
  ctx.transform = transform;
  ctx.pivot = pivot;
  ctx.skyCustom = false;
  ctx.skyColor = '#e8eef5';

  function updateHelper() {
    const box = ctx.combinedBox(ctx.selection);
    if (!box) {
      boxHelper.visible = false;
      return;
    }
    const dummy = boxHelper.userData._dummy || new THREE.Object3D();
    boxHelper.userData._dummy = dummy;
    dummy.position.copy(box.getCenter(_tmpPos));
    const sz = box.getSize(_tmpScale);
    dummy.scale.set(Math.max(sz.x, 0.001), Math.max(sz.y, 0.001), Math.max(sz.z, 0.001));
    dummy.rotation.set(0, 0, 0);
    dummy.updateMatrixWorld(true);
    boxHelper.setFromObject(dummy);
    boxHelper.visible = true;
  }

  function requestRender() {
    if (raf) return;
    raf = requestAnimationFrame(function () {
      raf = 0;
      if (ctx.selection.length) updateHelper();
      renderer.render(scene, camera);
    });
  }

  function transformTargets() {
    const lockedOut = ctx.selection.filter(function (o) {
      return !o.userData.locked && o.visible !== false;
    });
    return lockedOut.filter(function (o) {
      return !lockedOut.some(function (other) { return other !== o && ctx.isDescendant(o, other); });
    });
  }

  function detachPivot() {
    transform.detach();
    if (pivot.parent) pivot.parent.remove(pivot);
    pivot.position.set(0, 0, 0);
    pivot.rotation.set(0, 0, 0);
    pivot.scale.set(1, 1, 1);
  }

  function attachGizmo() {
    detachPivot();
    const targets = transformTargets();
    if (targets.length === 0) {
      updateHelper();
      requestRender();
      return;
    }
    if (targets.length === 1) {
      transform.attach(targets[0]);
      updateHelper();
      requestRender();
      return;
    }
    const box = ctx.combinedBox(targets);
    const c = box ? box.getCenter(new THREE.Vector3()) : new THREE.Vector3();
    pivot.position.copy(c);
    pivot.rotation.set(0, 0, 0);
    pivot.scale.set(1, 1, 1);
    scene.add(pivot);
    pivot.updateMatrixWorld(true);
    transform.attach(pivot);
    updateHelper();
    requestRender();
  }

  function pickTarget(obj) {
    let n = obj;
    while (n && n !== objects && n !== scene) {
      if (ctx.isEditable(n)) return n;
      n = n.parent;
    }
    return null;
  }

  function collectMeshes(root) {
    const list = [];
    root.traverse(function (n) {
      if (n.isMesh && n.visible && !(n.userData && n.userData.helper)) list.push(n);
    });
    return list;
  }

  function pick(event, add) {
    const rect = renderer.domElement.getBoundingClientRect();
    const x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
    const y = -((event.clientY - rect.top) / rect.height) * 2 + 1;
    pointer.set(x, y);
    raycaster.setFromCamera(pointer, camera);
    const hits = raycaster.intersectObjects(collectMeshes(objects), false);
    for (let i = 0; i < hits.length; i++) {
      const t = pickTarget(hits[i].object);
      if (!t) continue;
      if (t.userData.locked && !add) { ctx.select(t, false); return; }
      ctx.select(t, add);
      return;
    }
    if (!add) ctx.deselect();
  }

  function onPointerDown(e) {
    if (e.button !== 0) return;
    downOk = true;
    downX = e.clientX;
    downY = e.clientY;
    downAdd = !!(e.shiftKey || e.ctrlKey || e.metaKey);
  }

  function onPointerUp(e) {
    if (e.button !== 0 || !downOk) return;
    downOk = false;
    if (transform.dragging || transform.axis) return;
    const dx = e.clientX - downX;
    const dy = e.clientY - downY;
    if (dx * dx + dy * dy > 25) return;
    pick(e, downAdd || e.shiftKey || e.ctrlKey || e.metaKey);
  }

  renderer.domElement.addEventListener('pointerdown', onPointerDown);
  renderer.domElement.addEventListener('pointerup', onPointerUp);
  renderer.domElement.addEventListener('contextmenu', function (e) { e.preventDefault(); });

  orbit.addEventListener('change', requestRender);
  transform.addEventListener('change', requestRender);
  transform.addEventListener('mouseDown', function () {
    const targets = transformTargets();
    dragStarts = targets.map(function (o) {
      return {
        obj: o,
        world: o.matrixWorld.clone(),
        parentWorldInv: new THREE.Matrix4().copy(o.parent.matrixWorld).invert()
      };
    });
    pivotStartInv = (transform.object === pivot)
      ? new THREE.Matrix4().copy(pivot.matrixWorld).invert()
      : null;
  });
  transform.addEventListener('objectChange', function () {
    if (dragStarts && dragStarts.length && transform.object === pivot && pivotStartInv) {
      const delta = _tmpMat.copy(pivot.matrixWorld).multiply(pivotStartInv);
      dragStarts.forEach(function (s) {
        const newW = _tmpMat2.copy(delta).multiply(s.world);
        const local = s.parentWorldInv.clone().multiply(newW);
        local.decompose(s.obj.position, s.obj.quaternion, s.obj.scale);
      });
    }
    updateHelper();
    requestRender();
    ctx.emit('objectChange');
  });
  transform.addEventListener('dragging-changed', function (e) { orbit.enabled = !e.value; });
  transform.addEventListener('mouseUp', function () {
    orbit.enabled = true;
    if (snapOn && transform.getMode() === 'translate') ctx.applyObjectSnap();
    dragStarts = null;
    pivotStartInv = null;
    attachGizmo();
    ctx.emit('change');
  });

  function setMode(mode) {
    if (mode !== 'translate' && mode !== 'rotate' && mode !== 'scale') return transform.getMode();
    transform.setMode(mode);
    requestRender();
    return mode;
  }

  function applySnap() {
    transform.setTranslationSnap(snapOn ? SNAP.translate : null);
    transform.setRotationSnap(snapOn ? degToRad(SNAP.rotateDeg) : null);
    transform.setScaleSnap(snapOn ? SNAP.scale : null);
  }

  function setView(name) {
    const dist = 12;
    camera.up.set(0, 1, 0);
    if (name === 'front') {
      camera.position.set(0, 2, dist); orbit.target.set(0, 0, 0); viewName = 'front';
    } else if (name === 'top') {
      camera.position.set(0, dist, 0.001); orbit.target.set(0, 0, 0); viewName = 'top';
    } else if (name === 'side') {
      camera.position.set(dist, 2, 0); orbit.target.set(0, 0, 0); viewName = 'side';
    } else {
      camera.position.set(8, 6, 10); orbit.target.set(0, 0, 0); viewName = 'perspective';
    }
    orbit.update();
    requestRender();
    return viewName;
  }

  function frameSelected() {
    const box = ctx.combinedBox(ctx.selection.length ? ctx.selection : objects.children.filter(ctx.isEditable));
    if (!box) { setView(viewName === 'perspective' ? 'perspective' : viewName); return; }
    const size = box.getSize(new THREE.Vector3());
    const center = box.getCenter(new THREE.Vector3());
    const maxDim = Math.max(size.x, size.y, size.z, 0.5);
    const fov = camera.fov * Math.PI / 180;
    let dist = Math.max(((maxDim * 0.65) / Math.tan(fov / 2)) * 1.55, 2);
    const dir = camera.position.clone().sub(orbit.target);
    if (dir.lengthSq() < 1e-6) dir.set(0.55, 0.45, 0.7);
    dir.normalize();
    camera.position.copy(center).addScaledVector(dir, dist);
    orbit.target.copy(center);
    orbit.update();
    requestRender();
  }

  function resize() {
    const w = Math.max(1, viewportEl.clientWidth || 1);
    const h = Math.max(1, viewportEl.clientHeight || 1);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    renderer.setSize(w, h, false);
    requestRender();
  }

  if (typeof ResizeObserver !== 'undefined') {
    const ro = new ResizeObserver(resize);
    ro.observe(viewportEl);
  }
  window.addEventListener('resize', resize);
  resize();

  function applyBackground() {
    if (ctx.skyCustom) {
      const c = new THREE.Color(ctx.skyColor);
      renderer.setClearColor(c, 1);
      scene.background = c;
    } else {
      const t = THEME_VIEW[lastTheme];
      renderer.setClearColor(t.bg, 1);
      scene.background = new THREE.Color(t.bg);
    }
  }

  function setTheme(eff) {
    lastTheme = (eff === 'dark') ? 'dark' : 'light';
    const t = THEME_VIEW[lastTheme];
    applyBackground();
    scene.remove(grid);
    if (grid.geometry) grid.geometry.dispose();
    const gm = grid.material;
    if (Array.isArray(gm)) gm.forEach(function (m) { if (m) m.dispose(); });
    else if (gm) gm.dispose();
    grid = new THREE.GridHelper(20, 20, t.gridCenter, t.grid);
    grid.name = '__grid';
    scene.add(grid);
    boxHelper.material.color.setHex(t.helper);
    requestRender();
  }

  function setSky(color, custom) {
    ctx.skyCustom = !!custom;
    if (color) ctx.skyColor = parseColorOr(color, ctx.skyColor);
    applyBackground();
    requestRender();
    ctx.emit('change');
  }

  Object.assign(ctx, {
    updateHelper,
    requestRender,
    transformTargets,
    detachPivot,
    attachGizmo,
    setMode,
    getMode: function () { return transform.getMode(); },
    applySnap,
    setSnap: function (on) { snapOn = !!on; applySnap(); return snapOn; },
    getSnap: function () { return snapOn; },
    setView,
    getView: function () { return viewName; },
    frameSelected,
    resize,
    applyBackground,
    setTheme,
    setSky,
    getSky: function () { return { skyCustom: ctx.skyCustom, sky: ctx.skyColor }; },
    webglOk: function () { try { return !!(renderer.getContext()); } catch (e) { return false; } },
    isDragging: function () { return !!transform.dragging; }
  });
}
