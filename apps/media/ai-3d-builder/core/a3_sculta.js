/* AI 3D Builder — core/a3_sculta.js: Sculta WASM worker client and .h3d v3 packager. */

import { createWorkerClient } from './a3_wasm_pool.js';

function bytesToBase64(bytes) {
  const u8 = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  let bin = '';
  const chunk = 0x8000;
  for (let i = 0; i < u8.length; i += chunk) {
    bin += String.fromCharCode.apply(null, u8.subarray(i, i + chunk));
  }
  return btoa(bin);
}

/** Package a GLB Uint8Array into a 3D Builder-compatible .h3d v3 project object. */
export function buildH3dFromGlb(glbBytes, name) {
  const safeName = String(name || 'AI Model').trim() || 'AI Model';
  const modelId = 'm_' + Math.random().toString(36).slice(2, 10);
  const objId = 'o_' + Math.random().toString(36).slice(2, 10);
  const dataURL = 'data:model/gltf-binary;base64,' + bytesToBase64(glbBytes);
  return {
    format: 'h3d',
    version: 3,
    skyCustom: false,
    sky: null,
    objects: [
      {
        id: objId,
        type: 'model',
        name: safeName,
        position: [0, 0, 0],
        rotation: [0, 0, 0],
        scale: [1, 1, 1],
        color: '#94a3b8',
        visible: true,
        locked: false,
        parentId: null,
        modelId: modelId
      }
    ],
    textures: {},
    models: {
      [modelId]: {
        dataURL: dataURL,
        name: safeName.toLowerCase().replace(/[^a-z0-9]+/g, '_') + '.glb'
      }
    }
  };
}

/** Create a lazy Sculta WASM worker client. */
export function createScultaClient() {
  const rpc = createWorkerClient(new URL('./a3_sculta_worker.js', import.meta.url));
  return {
    evalAndGlb: async function (code, opts) {
      opts = opts || {};
      const res = await rpc.call({ type: 'eval', code: code, strict: opts.strict !== false });
      return {
        obs: res.obs,
        inspect: res.inspect,
        lint: res.lint,
        glbBytes: new Uint8Array(res.glbBuffer)
      };
    },
    exportFormat: async function (code, format, opts) {
      opts = opts || {};
      const res = await rpc.call({ type: 'export', code: code, format: format, strict: opts.strict !== false });
      return new Uint8Array(res.buffer);
    },
    terminate: rpc.terminate
  };
}
