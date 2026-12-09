/* AI 3D Builder — core/a3_hullyeah.js: Hullyeah mesh conditioner client & pipe builder. */

import { createWorkerClient } from './a3_wasm_pool.js';

/** Build a Hullyeah-Pipe conditioning string from UI options. */
export function buildHullyeahPipe(opts) {
  opts = opts || {};
  const steps = [];
  if (opts.weld !== false) steps.push('weld()');
  if (opts.fixNormals !== false) steps.push('fix_normals()');
  const targetTris = Number(opts.targetTris) || 0;
  if (targetTris >= 40) steps.push('decimate(tris=' + Math.round(targetTris) + ')');
  if (opts.uvPack) steps.push('uv_pack()');
  if (opts.hulls) {
    const maxHulls = Math.max(1, Math.min(16, Number(opts.maxHulls) || 6));
    steps.push('decompose(max_hulls=' + maxHulls + ')');
  }
  return steps.join(' | ');
}

/** Parse compact Hullyeah summary text (`V=... F=... WT=...`, `uv:`, `hulls:`) into metrics. */
export function parseHullyeahStats(text) {
  const s = String(text || '');
  const mTop = s.match(/V=(\d+)\s+F=(\d+)[^\n]*WT=([a-zA-Z]+)/);
  const mUv = s.match(/uv:\s*charts=(\d+)\s+coverage=([0-9.]+%)/);
  const mHull = s.match(/hulls:\s*count=(\d+)/);
  return {
    verts: mTop ? Number(mTop[1]) : null,
    faces: mTop ? Number(mTop[2]) : null,
    watertight: mTop ? mTop[3] === 'ok' : null,
    uvCharts: mUv ? Number(mUv[1]) : 0,
    uvCoverage: mUv ? mUv[2] : null,
    hullCount: mHull ? Number(mHull[1]) : 0,
    raw: s
  };
}

/** Create a lazy Hullyeah WASM worker client. */
export function createHullyeahClient() {
  const rpc = createWorkerClient(new URL('./a3_hullyeah_worker.js', import.meta.url));
  return {
    condition: async function (glbBytes, opts) {
      opts = opts || {};
      const u8 = glbBytes instanceof Uint8Array ? glbBytes : new Uint8Array(glbBytes);
      const copy = u8.buffer.slice(u8.byteOffset, u8.byteOffset + u8.byteLength);
      const pipe = opts.pipe != null ? opts.pipe : buildHullyeahPipe(opts);
      const res = await rpc.call({
        glbBuffer: copy,
        pipe: pipe,
        format: opts.format || 'glb',
        includeHulls: opts.includeHulls !== false,
        strict: opts.strict === true
      }, [copy]);
      return {
        bytes: new Uint8Array(res.buffer),
        text: res.text,
        stats: parseHullyeahStats(res.text)
      };
    },
    terminate: rpc.terminate
  };
}
