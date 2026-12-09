/* AI 3D Builder — core/a3_clipen.js: Clipen 2D WASM client, 2D presets, and Sculta bridge. */

import { createWorkerClient } from './a3_wasm_pool.js';

export const CLIPEN_PRESETS = [
  {
    id: 'bracket',
    label: '2D Bracket',
    code: 'artboard(w=200, h=200, units="mm"); coords("cad"); origin("center");\n' +
      'plate = rect_center(120, 76) | fillet(all, 12) | diff(circle(13), at=[(-34, 0), (34, 0)])'
  },
  {
    id: 'star_badge',
    label: '2D Star Badge',
    code: 'artboard(w=200, h=200, units="mm"); coords("cad"); origin("center");\n' +
      'badge = star(5, r_outer=52, r_inner=24) | diff(circle(10))'
  },
  {
    id: 'gear_blank',
    label: '2D Spur Wheel',
    code: 'artboard(w=200, h=200, units="mm"); coords("cad"); origin("center");\n' +
      'wheel = gear(teeth=16, module=5.0) | diff(circle(12)) | diff(circle(6), at=[(24, 0), (-24, 0), (0, 24), (0, -24)])'
  },
  {
    id: 'gasket',
    label: '2D Gasket',
    code: 'artboard(w=200, h=200, units="mm"); coords("cad"); origin("center");\n' +
      '_cut = rect_center(62, 46) | fillet(all, 8);\n' +
      'gasket = rect_center(110, 90) | fillet(all, 18) | diff(_cut) | diff(circle(5), at=[(-42, -32), (42, -32), (42, 32), (-42, 32)])'
  }
];

/**
 * Adapt a Clipen-exported Forma/Sculta `extrude2d(...)` script to a chosen extrusion height (mm)
 * and append a Sculta PBR material clause to each assigned 2D profile part.
 */
export function buildExtrudedScultaScript(formaScript, depthMm, mat) {
  const depthM = Math.max(0.001, (Number(depthMm) || 12) * 0.001).toFixed(4);
  const c = (mat && mat.color) || [0.35, 0.58, 0.90];
  const metallic = mat && mat.metallic != null ? mat.metallic : 0.25;
  const roughness = mat && mat.roughness != null ? mat.roughness : 0.4;
  const matExpr = 'mat("profile", color=(' +
    c[0].toFixed(3) + ', ' + c[1].toFixed(3) + ', ' + c[2].toFixed(3) +
    '), metallic=' + metallic.toFixed(2) + ', roughness=' + roughness.toFixed(2) + ')';

  const lines = String(formaScript || '').split(/\r?\n/);
  const parts = [];
  const out = lines.map(function (line) {
    const m = line.match(/^\s*([a-zA-Z_][a-zA-Z0-9_]*)\s*=\s*extrude2d\(/);
    if (!m) return line;
    parts.push(m[1]);
    return line.replace(/(\],\s*0\.0000,\s*)[0-9.]+/, '$1' + depthM);
  });
  if (!parts.length) {
    throw new Error('No closed 2D profiles were produced for extrusion.');
  }
  parts.forEach(function (name) {
    out.push(name + ' = ' + name + ' | ' + matExpr);
  });
  return out.join('\n');
}

/** Create a lazy Clipen 2D WASM worker client. */
export function createClipenClient() {
  const rpc = createWorkerClient(new URL('./a3_clipen_worker.js', import.meta.url));
  return {
    toForma: async function (opts) {
      opts = opts || {};
      const res = await rpc.call({
        code: opts.code || '',
        svgText: opts.svgText || '',
        strict: opts.strict === true
      });
      return { report: res.report, forma: res.forma, svg: res.svg };
    },
    terminate: rpc.terminate
  };
}
