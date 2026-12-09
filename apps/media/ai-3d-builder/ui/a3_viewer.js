/* AI 3D Builder — ui/a3_viewer.js: Three.js r170 GLB viewport with collision hull overlay. */

import * as THREE from 'three';
import { OrbitControls } from '../vendor/three/examples/jsm/controls/OrbitControls.js';
import { GLTFLoader } from '../vendor/three/examples/jsm/loaders/GLTFLoader.js';

const THEME_VIEW = {
  light: { bg: 0xe8eef5, grid: 0xcbd5e1, gridCenter: 0x64748b },
  dark: { bg: 0x0f172a, grid: 0x334155, gridCenter: 0x94a3b8 }
};

function isHullMesh(node) {
  return !!(node && typeof node.name === 'string' && node.name.indexOf('UCX_') === 0);
}

function disposeObject(root) {
  root.traverse(function (n) {
    if (n.geometry) n.geometry.dispose();
    if (n.material) {
      const mats = Array.isArray(n.material) ? n.material : [n.material];
      mats.forEach(function (m) {
        if (m && m.map) m.map.dispose();
        if (m && m.dispose) m.dispose();
      });
    }
  });
}

/** Create an interactive Three.js GLB viewer inside containerEl. */
export function createViewer(containerEl) {
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(45, 1, 0.005, 500);
  camera.position.set(1.6, 1.2, 2.0);

  const renderer = new THREE.WebGLRenderer({
    antialias: true,
    alpha: false,
    powerPreference: 'low-power',
    preserveDrawingBuffer: false
  });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  containerEl.appendChild(renderer.domElement);
  renderer.domElement.style.display = 'block';
  renderer.domElement.style.width = '100%';
  renderer.domElement.style.height = '100%';
  renderer.domElement.style.touchAction = 'none';

  scene.add(new THREE.HemisphereLight(0xeef4ff, 0x3b4454, 1.25));
  const key = new THREE.DirectionalLight(0xffffff, 1.8);
  key.position.set(4, 7, 5);
  scene.add(key);
  const fill = new THREE.DirectionalLight(0xcbe0ff, 0.75);
  fill.position.set(-5, 3, -4);
  scene.add(fill);

  let grid = new THREE.GridHelper(4, 20, THEME_VIEW.light.gridCenter, THEME_VIEW.light.grid);
  scene.add(grid);

  const modelRoot = new THREE.Group();
  scene.add(modelRoot);

  const orbit = new OrbitControls(camera, renderer.domElement);
  orbit.enableDamping = false;
  orbit.screenSpacePanning = true;
  orbit.minDistance = 0.02;
  orbit.maxDistance = 150;

  const loader = new GLTFLoader();
  let raf = 0;
  let animRaf = 0;
  let mixer = null;
  let playing = true;
  let hasAnim = false;
  const clock = new THREE.Clock();
  let wireframe = false;
  let showHulls = true;
  let lastTheme = 'light';
  let viewName = 'iso';
  let modelCenter = new THREE.Vector3(0, 0.25, 0);
  let modelSpan = 1;

  function stopAnimLoop() {
    if (animRaf) {
      cancelAnimationFrame(animRaf);
      animRaf = 0;
    }
  }

  function tickAnim() {
    if (!mixer || !playing) { animRaf = 0; return; }
    mixer.update(Math.min(clock.getDelta(), 0.1));
    renderer.render(scene, camera);
    animRaf = requestAnimationFrame(tickAnim);
  }

  function startAnimLoop() {
    if (!mixer || !playing || animRaf) return;
    clock.getDelta();
    animRaf = requestAnimationFrame(tickAnim);
  }

  function requestRender() {
    if (raf) return;
    raf = requestAnimationFrame(function () {
      raf = 0;
      renderer.render(scene, camera);
    });
  }

  orbit.addEventListener('change', requestRender);

  function applyMeshModes() {
    modelRoot.traverse(function (n) {
      if (!n.isMesh || !n.material) return;
      if (isHullMesh(n)) {
        n.visible = showHulls;
        return;
      }
      const mats = Array.isArray(n.material) ? n.material : [n.material];
      mats.forEach(function (m) { m.wireframe = wireframe; });
    });
  }

  function setupHulls(root) {
    let hullCount = 0;
    root.traverse(function (n) {
      if (!n.isMesh || !isHullMesh(n)) return;
      hullCount += 1;
      n.material = new THREE.MeshBasicMaterial({
        color: 0x10b981,
        wireframe: true,
        transparent: true,
        opacity: 0.75
      });
      n.visible = showHulls;
    });
    return hullCount;
  }

  function frameModel() {
    const dist = Math.max(modelSpan * 1.9, 0.08);
    camera.near = Math.max(0.001, dist * 0.005);
    camera.far = Math.max(50, dist * 40);
    camera.updateProjectionMatrix();
    camera.up.set(0, 1, 0);
    if (viewName === 'front') camera.position.set(modelCenter.x, modelCenter.y, modelCenter.z + dist);
    else if (viewName === 'top') camera.position.set(modelCenter.x, modelCenter.y + dist, modelCenter.z + 0.0005);
    else if (viewName === 'side') camera.position.set(modelCenter.x + dist, modelCenter.y, modelCenter.z);
    else camera.position.set(modelCenter.x + dist * 0.68, modelCenter.y + dist * 0.52, modelCenter.z + dist * 0.78);
    orbit.target.copy(modelCenter);
    orbit.minDistance = Math.max(0.005, modelSpan * 0.15);
    orbit.maxDistance = Math.max(20, modelSpan * 25);
    orbit.update();
    requestRender();
  }

  function rebuildGrid(span) {
    const t = THEME_VIEW[lastTheme];
    scene.remove(grid);
    if (grid.geometry) grid.geometry.dispose();
    const gm = grid.material;
    if (Array.isArray(gm)) gm.forEach(function (m) { if (m) m.dispose(); });
    else if (gm) gm.dispose();
    const size = Math.max(0.2, Math.pow(10, Math.ceil(Math.log10(Math.max(span, 0.05) * 2.5))));
    grid = new THREE.GridHelper(size, 20, t.gridCenter, t.grid);
    scene.add(grid);
  }

  function loadGlb(glbBytes, autoFrame) {
    const buf = glbBytes.buffer.slice(glbBytes.byteOffset, glbBytes.byteOffset + glbBytes.byteLength);
    return new Promise(function (resolve, reject) {
      loader.parse(buf, '', function (gltf) {
        stopAnimLoop();
        if (mixer) { mixer.stopAllAction(); mixer = null; }
        while (modelRoot.children.length) {
          const ch = modelRoot.children[0];
          modelRoot.remove(ch);
          disposeObject(ch);
        }
        const root = gltf.scene || (gltf.scenes && gltf.scenes[0]);
        if (!root) { reject(new Error('No scene in GLB.')); return; }
        modelRoot.add(root);
        const hullCount = setupHulls(root);
        modelRoot.updateMatrixWorld(true);
        const box = new THREE.Box3().setFromObject(root);
        if (!box.isEmpty()) {
          const size = box.getSize(new THREE.Vector3());
          const center = box.getCenter(new THREE.Vector3());
          root.position.set(-center.x, -box.min.y, -center.z);
          modelSpan = Math.max(size.x, size.y, size.z, 0.02);
          modelCenter.set(0, size.y * 0.5, 0);
          rebuildGrid(modelSpan);
        }
        applyMeshModes();
        const clips = gltf.animations || [];
        hasAnim = clips.length > 0;
        if (hasAnim) {
          mixer = new THREE.AnimationMixer(root);
          mixer.clipAction(clips[0]).play();
          playing = true;
          startAnimLoop();
        }
        if (autoFrame) frameModel();
        else requestRender();
        resolve({ hullCount: hullCount, hasAnimation: hasAnim });
      }, function (err) {
        reject(err instanceof Error ? err : new Error('Failed to parse GLB.'));
      });
    });
  }

  function resize() {
    const w = Math.max(1, containerEl.clientWidth || 1);
    const h = Math.max(1, containerEl.clientHeight || 1);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    renderer.setSize(w, h, false);
    requestRender();
  }

  if (typeof ResizeObserver !== 'undefined') {
    new ResizeObserver(resize).observe(containerEl);
  }
  window.addEventListener('resize', resize);
  resize();

  return {
    loadGlb: loadGlb,
    frameModel: frameModel,
    setView: function (name) { viewName = name || 'iso'; frameModel(); return viewName; },
    getView: function () { return viewName; },
    setWireframe: function (on) { wireframe = !!on; applyMeshModes(); requestRender(); return wireframe; },
    getWireframe: function () { return wireframe; },
    setShowHulls: function (on) { showHulls = !!on; applyMeshModes(); requestRender(); return showHulls; },
    getShowHulls: function () { return showHulls; },
    hasAnimation: function () { return hasAnim; },
    isPlaying: function () { return playing; },
    setPlaying: function (on) {
      playing = !!on;
      if (playing) startAnimLoop();
      else stopAnimLoop();
      return playing;
    },
    setTheme: function (eff) {
      lastTheme = eff === 'dark' ? 'dark' : 'light';
      const t = THEME_VIEW[lastTheme];
      renderer.setClearColor(t.bg, 1);
      scene.background = new THREE.Color(t.bg);
      rebuildGrid(modelSpan);
      requestRender();
    },
    capturePngDataUrl: function () { renderer.render(scene, camera); return renderer.domElement.toDataURL('image/png'); },
    webglOk: function () { try { return !!(renderer.getContext()); } catch (e) { return false; } }
  };
}
