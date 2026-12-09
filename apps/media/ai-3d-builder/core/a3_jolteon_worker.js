/* AI 3D Builder — core/a3_jolteon_worker.js: runs Jolteon CPU PBR renderer WASM in a Worker. */

import { loadJolteon } from '../vendor/jolteon/edge.mjs';

let enginePromise = null;

function getEngine() {
  if (!enginePromise) {
    const url = new URL('../vendor/jolteon/jolteon.wasm', import.meta.url);
    enginePromise = fetch(url)
      .then(function (r) {
        if (!r.ok) throw new Error('Failed to load jolteon.wasm (' + r.status + ')');
        return r.arrayBuffer();
      })
      .then(function (buf) { return loadJolteon(buf); })
      .catch(function (err) {
        enginePromise = null;
        throw err;
      });
  }
  return enginePromise;
}

self.addEventListener('message', async function (ev) {
  const msg = ev.data || {};
  try {
    const engine = await getEngine();
    const session = engine.createSession();
    try {
      const glbBytes = new Uint8Array(msg.glbBuffer);
      const ld = session.loadMesh('model.glb', 'glb', glbBytes);
      if (!ld.ok) throw new Error(ld.text || 'Could not load GLB in Jolteon.');

      const evRes = session.eval(String(msg.code || ''), { strict: msg.strict !== false });
      if (!evRes.ok) throw new Error(evRes.text || 'Jolteon render failed.');

      const fmt = String(msg.format || 'png').toLowerCase();
      const out = session.exportBytes(fmt);
      const buf = out.buffer.slice(out.byteOffset, out.byteOffset + out.byteLength);
      self.postMessage({ id: msg.id, ok: true, format: fmt, summary: evRes.text, buffer: buf }, [buf]);
    } finally {
      session.free();
    }
  } catch (err) {
    self.postMessage({
      id: msg.id,
      ok: false,
      error: (err && err.message) ? err.message : String(err)
    });
  }
});
