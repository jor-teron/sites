/* AI 3D Builder — core/a3_bonedry.js: BoneDry rigging & procedural animation client. */

import { createWorkerClient } from './a3_wasm_pool.js';

/** Build a BoneDry-Pipe script for rigging and animating any mounted `model.glb`. */
export function buildBoneDryPipe(opts) {
  opts = opts || {};
  const mode = opts.mode || 'turntable';
  const duration = Math.max(0.5, Math.min(8, Number(opts.duration) || 2.5));
  const fps = 24;
  const lines = ['rig = load("model.glb") | rig_from_parts(name="asset")'];
  if (mode === 'explode') {
    lines.push('clip = rig | animate(name="explode", duration=' + duration.toFixed(1) + ', fps=' + fps + ', loop=true) | explode()');
  } else if (mode === 'sway') {
    lines.push('clip = rig | animate(name="sway", duration=' + duration.toFixed(1) + ', fps=' + fps + ', loop=true) | wind_sway()');
  } else if (mode === 'rig_only') {
    /* Static rig hierarchy only. */
  } else {
    lines.push('clip = rig | animate(name="spin", duration=' + duration.toFixed(1) + ', fps=' + fps + ', loop=true) | turntable()');
  }
  return lines.join('\n');
}

/** Create a lazy BoneDry WASM worker client. */
export function createBoneDryClient() {
  const rpc = createWorkerClient(new URL('./a3_bonedry_worker.js', import.meta.url));
  return {
    rigAndAnimate: async function (glbBytes, opts) {
      opts = opts || {};
      const u8 = glbBytes instanceof Uint8Array ? glbBytes : new Uint8Array(glbBytes);
      const copy = u8.buffer.slice(u8.byteOffset, u8.byteOffset + u8.byteLength);
      const code = opts.code != null ? opts.code : buildBoneDryPipe(opts);
      const outName = opts.outName || 'rigged.glb';
      const res = await rpc.call({
        glbBuffer: copy,
        code: code,
        outName: outName,
        strict: opts.strict === true
      }, [copy]);
      return {
        bytes: new Uint8Array(res.buffer),
        path: res.path,
        result: res.result,
        code: code
      };
    },
    terminate: rpc.terminate
  };
}
