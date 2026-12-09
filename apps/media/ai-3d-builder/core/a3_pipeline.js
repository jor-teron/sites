/* AI 3D Builder — core/a3_pipeline.js: composable Clipen → Sculta → Hullyeah pipeline. */

import { buildExtrudedScultaScript } from './a3_clipen.js';

/**
 * Chain Clipen (2D), Sculta (3D), and Hullyeah (mesh conditioning) client-side with stage caching.
 * Optional stages (rig / render) can be attached through hooks later.
 */
export function createPipeline(engines) {
  const sculta = engines.sculta;
  const clipen = engines.clipen || null;
  const hullyeah = engines.hullyeah || null;

  let cachedStage1Key = '';
  let cachedStage1 = null;
  let cachedStage2Key = '';
  let cachedStage2 = null;

  async function run(spec) {
    spec = spec || {};
    const stagesRan = [];
    let scultaCode = String(spec.scultaCode || '');
    let svgText = '';

    /* Stage 1: Clipen 2D → Sculta extrude2d bridge (optional). */
    if (spec.mode2d && spec.mode2d.enabled && clipen) {
      const s1Key = JSON.stringify({
        code: spec.mode2d.code || '',
        svgText: spec.mode2d.svgText || '',
        depthMm: spec.mode2d.depthMm || 12,
        mat: spec.mode2d.material || null
      });
      if (s1Key === cachedStage1Key && cachedStage1) {
        svgText = cachedStage1.svg;
        scultaCode = cachedStage1.scultaCode;
      } else {
        const res1 = await clipen.toForma({
          code: spec.mode2d.code || '',
          svgText: spec.mode2d.svgText || '',
          strict: false
        });
        svgText = res1.svg;
        scultaCode = buildExtrudedScultaScript(res1.forma, spec.mode2d.depthMm || 12, spec.mode2d.material);
        cachedStage1Key = s1Key;
        cachedStage1 = { svg: svgText, scultaCode: scultaCode };
        stagesRan.push('clipen');
      }
    }

    /* Stage 2: Sculta 3D solid modeling → GLB. */
    const s2Key = scultaCode;
    let stage2;
    if (s2Key === cachedStage2Key && cachedStage2) {
      stage2 = cachedStage2;
    } else {
      stage2 = await sculta.evalAndGlb(scultaCode, { strict: spec.strict !== false });
      cachedStage2Key = s2Key;
      cachedStage2 = stage2;
      stagesRan.push('sculta');
    }

    let finalGlb = stage2.glbBytes;
    let hullyeahResult = null;

    /* Stage 3: Hullyeah mesh conditioning / QEM decimation / UV / collision hulls (optional). */
    if (spec.condition && spec.condition.enabled && hullyeah) {
      hullyeahResult = await hullyeah.condition(stage2.glbBytes, {
        weld: spec.condition.weld !== false,
        fixNormals: spec.condition.fixNormals !== false,
        targetTris: spec.condition.targetTris || 0,
        uvPack: !!spec.condition.uvPack,
        hulls: !!spec.condition.hulls,
        maxHulls: spec.condition.maxHulls || 6,
        includeHulls: !!spec.condition.hulls,
        format: 'glb'
      });
      finalGlb = hullyeahResult.bytes;
      stagesRan.push('hullyeah');
    }

    return {
      glbBytes: finalGlb,
      rawGlbBytes: stage2.glbBytes,
      svgText: svgText,
      scultaCode: scultaCode,
      obs: stage2.obs,
      inspect: stage2.inspect,
      lint: stage2.lint,
      hullyeahStats: hullyeahResult ? hullyeahResult.stats : null,
      stagesRan: stagesRan
    };
  }

  return {
    run: run,
    exportConditioned: function (glbBytes, opts) {
      if (!hullyeah) return Promise.reject(new Error('Hullyeah engine is not available.'));
      return hullyeah.condition(glbBytes, opts);
    }
  };
}
