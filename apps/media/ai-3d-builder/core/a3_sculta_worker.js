/* AI 3D Builder — a3_sculta_worker.js: runs Sculta WASM in a background Web Worker. */

import { loadSculta } from '../vendor/sculta/edge.mjs';

let enginePromise = null;

function getEngine() {
  if (!enginePromise) {
    const wasmUrl = new URL('../vendor/sculta/sculta.wasm', import.meta.url);
    enginePromise = loadSculta(wasmUrl).catch(function (err) {
      enginePromise = null;
      throw err;
    });
  }
  return enginePromise;
}

self.addEventListener('message', async function (ev) {
  const msg = ev.data || {};
  const id = msg.id;
  try {
    const engine = await getEngine();
    const session = engine.createSession();
    try {
      const strict = msg.strict !== false;
      if (msg.type === 'eval') {
        const obs = session.eval(String(msg.code || ''), { strict: strict });
        const inspect = session.inspect();
        let lint = null;
        try { lint = session.lint(); } catch (e) { lint = null; }
        const glb = session.exportSceneBytes('glb');
        const buf = glb.buffer.slice(glb.byteOffset, glb.byteOffset + glb.byteLength);
        self.postMessage({ id: id, ok: true, obs: obs, inspect: inspect, lint: lint, glbBuffer: buf }, [buf]);
        return;
      }
      if (msg.type === 'export') {
        session.eval(String(msg.code || ''), { strict: strict });
        const fmt = String(msg.format || 'glb').toLowerCase();
        const bytes = fmt === 'svg'
          ? new TextEncoder().encode(session.exportSceneSvg())
          : session.exportSceneBytes(fmt);
        const buf = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
        self.postMessage({ id: id, ok: true, format: fmt, buffer: buf }, [buf]);
        return;
      }
      throw new Error('Unknown worker message: ' + msg.type);
    } finally {
      session.free();
    }
  } catch (err) {
    self.postMessage({
      id: id,
      ok: false,
      error: (err && err.message) ? err.message : String(err)
    });
  }
});
