/* AI 3D Builder — core/a3_clipen_worker.js: runs Clipen 2D WASM in a Web Worker. */

import { ClipenWasm } from '../vendor/clipen/clipen.mjs';

let instancePromise = null;

function getClipen() {
  if (!instancePromise) {
    const url = new URL('../vendor/clipen/clipen_wasm.wasm', import.meta.url);
    instancePromise = fetch(url)
      .then(function (r) {
        if (!r.ok) throw new Error('Failed to load clipen_wasm.wasm (' + r.status + ')');
        return r.arrayBuffer();
      })
      .then(function (buf) { return ClipenWasm.init(buf); })
      .catch(function (err) {
        instancePromise = null;
        throw err;
      });
  }
  return instancePromise;
}

self.addEventListener('message', async function (ev) {
  const msg = ev.data || {};
  try {
    const clipen = await getClipen();
    clipen.reset();
    let report = '';
    if (msg.svgText) {
      report = clipen.importSvg(String(msg.svgText));
    } else {
      report = clipen.eval(String(msg.code || ''), { strict: msg.strict === true });
    }
    const forma = clipen.exportText('forma');
    const svg = clipen.exportText('svg');
    self.postMessage({ id: msg.id, ok: true, report: report, forma: forma, svg: svg });
  } catch (err) {
    self.postMessage({
      id: msg.id,
      ok: false,
      error: (err && err.message) ? err.message : String(err)
    });
  }
});
