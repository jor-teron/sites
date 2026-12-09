/* AI 3D Builder — core/a3_hullyeah_worker.js: runs Hullyeah mesh conditioning WASM in a Worker. */

import { loadHullyeah } from '../vendor/hullyeah/edge.mjs';

let enginePromise = null;

function getEngine() {
  if (!enginePromise) {
    const url = new URL('../vendor/hullyeah/hullyeah.wasm', import.meta.url);
    enginePromise = fetch(url)
      .then(function (r) {
        if (!r.ok) throw new Error('Failed to load hullyeah.wasm (' + r.status + ')');
        return r.arrayBuffer();
      })
      .then(function (buf) { return loadHullyeah(buf); })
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
      const loadRes = session.loadMesh('model.glb', 'glb', glbBytes);
      if (!loadRes.ok) throw new Error(loadRes.text || 'Could not load GLB in Hullyeah.');

      let evalText = loadRes.text;
      const pipe = String(msg.pipe || '').trim();
      if (pipe) {
        const evalRes = session.eval(pipe, { strict: msg.strict === true });
        if (!evalRes.ok) throw new Error(evalRes.text || 'Hullyeah conditioning failed.');
        evalText = evalRes.text;
      }

      const fmt = String(msg.format || 'glb').toLowerCase();
      const outBytes = session.exportBytes(fmt, { includeHulls: msg.includeHulls !== false });
      const buf = outBytes.buffer.slice(outBytes.byteOffset, outBytes.byteOffset + outBytes.byteLength);
      self.postMessage({ id: msg.id, ok: true, format: fmt, text: evalText, buffer: buf }, [buf]);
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
