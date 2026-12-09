/* AI 3D Builder — core/a3_jolteon.js: Jolteon CPU PBR & path-traced studio render client. */

import { createWorkerClient } from './a3_wasm_pool.js';

/** Build a Jolteon-Pipe render script for an already-loaded `model.glb` session. */
export function buildJolteonPipe(opts) {
  opts = opts || {};
  const engine = opts.engine === 'pt' ? 'pt' : 'fast';
  const envName = opts.env || 'studio_3point';
  const tone = opts.tone || 'agx';
  const size = Math.max(128, Math.min(1024, Number(opts.res) || 512));
  const spp = engine === 'pt' ? Math.max(4, Math.min(32, Number(opts.spp) || 8)) : 1;
  return [
    'camera(fov=38) | frame(fill=0.70, az=32, el=22)',
    'env("' + envName + '")',
    'render(engine="' + engine + '", res=(' + size + ', ' + size + '), spp=' + spp + ', tone="' + tone + '", strict=true)'
  ].join('\n');
}

/** Create a lazy Jolteon WASM worker client. */
export function createJolteonClient() {
  const rpc = createWorkerClient(new URL('./a3_jolteon_worker.js', import.meta.url));
  return {
    render: async function (glbBytes, opts) {
      opts = opts || {};
      const u8 = glbBytes instanceof Uint8Array ? glbBytes : new Uint8Array(glbBytes);
      const copy = u8.buffer.slice(u8.byteOffset, u8.byteOffset + u8.byteLength);
      const code = opts.code != null ? opts.code : buildJolteonPipe(opts);
      const res = await rpc.call({
        glbBuffer: copy,
        code: code,
        format: opts.format || 'png',
        strict: opts.strict !== false
      }, [copy]);
      return {
        bytes: new Uint8Array(res.buffer),
        format: res.format,
        summary: res.summary,
        code: code
      };
    },
    terminate: rpc.terminate
  };
}
