/* AI 3D Builder — core/a3_pipeline.js: composable Clipen → Sculta → Hullyeah → BoneDry → Jolteon pipeline. */

import { buildExtrudedScultaScript } from './a3_clipen.js';

/**
 * Chain Clipen (2D), Sculta (3D), Hullyeah (mesh conditioning), BoneDry (optional rig),
 * and Jolteon (optional CPU studio render) client-side with stage caching.
 * Includes an optional envHook slot for future world/environment generation (e.g. Rootcause).
 */
export function createPipeline(engines) {
  const sculta = engines.sculta;
  const clipen = engines.clipen || null;
  const hullyeah = engines.hullyeah || null;
  const bonedry = engines.bonedry || null;
  const jolteon = engines.jolteon || null;
  const envHook = engines.envHook || null;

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

    let currentGlb = stage2.glbBytes;
    let hullyeahResult = null;

    /* Stage 3: Hullyeah mesh conditioning / QEM decimation / UV / collision hulls (optional). */
    if (spec.condition && spec.condition.enabled && hullyeah) {
      hullyeahResult = await hullyeah.condition(currentGlb, {
        weld: spec.condition.weld !== false,
        fixNormals: spec.condition.fixNormals !== false,
        targetTris: spec.condition.targetTris || 0,
        uvPack: !!spec.condition.uvPack,
        hulls: !!spec.condition.hulls,
        maxHulls: spec.condition.maxHulls || 6,
        includeHulls: !!spec.condition.hulls,
        format: 'glb'
      });
      currentGlb = hullyeahResult.bytes;
      stagesRan.push('hullyeah');
    }

    let rigResult = null;

    /* Stage 4: BoneDry rigging & procedural animation (optional). */
    if (spec.rig && spec.rig.enabled && bonedry) {
      rigResult = await bonedry.rigAndAnimate(currentGlb, {
        mode: spec.rig.mode || 'turntable',
        duration: spec.rig.duration || 2.5,
        outName: 'rigged.glb',
        strict: false
      });
      currentGlb = rigResult.bytes;
      stagesRan.push('bonedry');
    }

    /* Optional external environment stage (e.g. Rootcause). */
    if (spec.env && envHook) {
      currentGlb = await envHook(currentGlb, spec.env);
      stagesRan.push('env');
    }

    return {
      glbBytes: currentGlb,
      rawGlbBytes: stage2.glbBytes,
      svgText: svgText,
      scultaCode: scultaCode,
      obs: stage2.obs,
      inspect: stage2.inspect,
      lint: stage2.lint,
      hullyeahStats: hullyeahResult ? hullyeahResult.stats : null,
      rigInfo: rigResult ? { mode: spec.rig.mode || 'turntable', path: rigResult.path } : null,
      stagesRan: stagesRan
    };
  }

  return {
    run: run,
    exportConditioned: function (glbBytes, opts) {
      if (!hullyeah) return Promise.reject(new Error('Hullyeah engine is not available.'));
      return hullyeah.condition(glbBytes, opts);
    },
    exportRigged: function (glbBytes, opts) {
      if (!bonedry) return Promise.reject(new Error('BoneDry engine is not available.'));
      return bonedry.rigAndAnimate(glbBytes, opts);
    },
    renderStudio: function (glbBytes, opts) {
      if (!jolteon) return Promise.reject(new Error('Jolteon engine is not available.'));
      return jolteon.render(glbBytes, opts);
    }
  };
}
