/* AI 3D Builder — core/a3_bonedry_worker.js: runs BoneDry rigging/animation WASM in a Worker. */

import { loadBoneDry } from '../vendor/bonedry/edge.mjs';

let enginePromise = null;

function getEngine() {
  if (!enginePromise) {
    const url = new URL('../vendor/bonedry/bonedry.wasm', import.meta.url);
    enginePromise = fetch(url)
      .then(function (r) {
        if (!r.ok) throw new Error('Failed to load bonedry.wasm (' + r.status + ')');
        return r.arrayBuffer();
      })
      .then(function (buf) { return loadBoneDry(buf); })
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
    const glbBytes = new Uint8Array(msg.glbBuffer);
    const rc = session.mountFile('model.glb', glbBytes);
    if (rc !== 0) throw new Error('Could not mount GLB in BoneDry (' + rc + ').');

    const outName = msg.outName || 'rigged.glb';
    const res = session.eval(String(msg.code || ''), { strict: msg.strict === true, out: [outName] });
    if (!res.ok) throw new Error(res.error || 'BoneDry rigging failed.');
    if (!res.artifacts || !res.artifacts.length) throw new Error('BoneDry produced no output file.');

    const art = res.artifacts[0];
    const buf = art.bytes.buffer.slice(art.bytes.byteOffset, art.bytes.byteOffset + art.bytes.byteLength);
    self.postMessage({ id: msg.id, ok: true, path: art.path, result: res.result, buffer: buf }, [buf]);
  } catch (err) {
    self.postMessage({
      id: msg.id,
      ok: false,
      error: (err && err.message) ? err.message : String(err)
    });
  }
});
