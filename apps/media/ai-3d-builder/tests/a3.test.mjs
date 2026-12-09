import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

import { ClipenWasm } from '../vendor/clipen/clipen.mjs';
import { loadSculta } from '../vendor/sculta/edge.mjs';
import { loadHullyeah } from '../vendor/hullyeah/edge.mjs';
import { loadBoneDry } from '../vendor/bonedry/edge.mjs';
import { loadJolteon } from '../vendor/jolteon/edge.mjs';
import { planFromPrompt, buildFromPlan } from '../core/a3_planner.js';
import { buildH3dFromGlb } from '../core/a3_sculta.js';
import { CLIPEN_PRESETS, buildExtrudedScultaScript } from '../core/a3_clipen.js';
import { buildHullyeahPipe, parseHullyeahStats } from '../core/a3_hullyeah.js';
import { buildBoneDryPipe } from '../core/a3_bonedry.js';
import { buildJolteonPipe } from '../core/a3_jolteon.js';
import { createPipeline } from '../core/a3_pipeline.js';
import { parseProject } from '../../3d-builder/core/tb_io.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const appDir = path.resolve(here, '..');
const clipenWasm = fs.readFileSync(path.join(appDir, 'vendor/clipen/clipen_wasm.wasm'));
const scultaWasm = fs.readFileSync(path.join(appDir, 'vendor/sculta/sculta.wasm'));
const hullyeahWasm = fs.readFileSync(path.join(appDir, 'vendor/hullyeah/hullyeah.wasm'));
const bonedryWasm = fs.readFileSync(path.join(appDir, 'vendor/bonedry/bonedry.wasm'));
const jolteonWasm = fs.readFileSync(path.join(appDir, 'vendor/jolteon/jolteon.wasm'));

test('offline planner resolves archetypes and follow-up edits', function () {
  const mug = planFromPrompt('rounded ceramic coffee mug with handle');
  assert.equal(mug.archetype, 'mug');
  assert.ok(mug.code.includes('arc_tube'));

  const taller = planFromPrompt('make it taller', mug);
  assert.equal(taller.archetype, 'mug');
  assert.equal(taller.isFollowUp, true);
  assert.ok(taller.params.height > mug.params.height);

  const lamp = planFromPrompt('brass table lamp');
  assert.equal(lamp.archetype, 'lamp');

  const stand = planFromPrompt('phone stand');
  assert.equal(stand.archetype, 'stand');

  const gear = planFromPrompt('24 teeth steel spur gear');
  assert.equal(gear.archetype, 'gear');
  assert.equal(gear.params.teeth, 24);

  const moreTeeth = planFromPrompt('more teeth', gear);
  assert.equal(moreTeeth.params.teeth, 28);

  const sliderUpdate = buildFromPlan({
    archetype: 'box',
    label: 'Enclosure / Box',
    params: { width: 0.2, depth: 0.1, height: 0.08, wall: 0.005, bevel: 0.006, hollow: true, hole: true },
    material: { name: 'blue', color: [0.24, 0.52, 0.92], metallic: 0.2, roughness: 0.4 },
    summary: 'Updated'
  });
  assert.ok(sliderUpdate.code.includes('shell('));
  assert.ok(sliderUpdate.code.includes('cut('));
});

test('sculta.wasm evaluates all archetypes and exports GLB/STL/OBJ/STEP/3MF/SVG + .h3d', async function () {
  const engine = await loadSculta(scultaWasm);
  const prompts = [
    'rounded ceramic coffee mug with handle',
    'terracotta vase',
    '24 teeth metallic steel spur gear',
    'hex bolt',
    'wooden oak table',
    'modern chair',
    '5 shelf bookcase',
    'rounded hollow black enclosure with hole',
    'aluminum mounting flange with 6 holes',
    'phone stand',
    'cozy cabin house',
    '6 spoke wheel',
    'brass table lamp',
    'gold text plaque saying HUBOS',
    'red rounded box',
    'blue sphere',
    'metallic cylinder with hole',
    'green cone',
    'silver torus'
  ];

  for (const p of prompts) {
    const plan = planFromPrompt(p);
    const s = engine.createSession();
    try {
      const obs = s.eval(plan.code, { strict: true });
      assert.equal(obs.ok, true, p);
      const glb = s.exportSceneBytes('glb');
      assert.ok(glb.length > 200, p + ' glb non-empty');
    } finally {
      s.free();
    }
  }

  const s = engine.createSession();
  try {
    s.eval(planFromPrompt('24 teeth spur gear').code, { strict: true });
    const glb = s.exportSceneBytes('glb');
    const stl = s.exportSceneBytes('stl');
    const obj = s.exportSceneBytes('obj');
    const step = s.exportSceneBytes('step');
    const threemf = s.exportSceneBytes('3mf');
    const svg = s.exportSceneSvg();
    assert.ok(glb.length > 200);
    assert.ok(stl.length > 100);
    assert.ok(obj.length > 100);
    assert.ok(step.length > 100);
    assert.ok(threemf.length > 100);
    assert.ok(svg.includes('<svg'));

    const h3d = buildH3dFromGlb(glb, 'Test Gear');
    const parsed = parseProject(JSON.stringify(h3d));
    assert.equal(parsed.ok, true);
    assert.equal(parsed.project.version, 3);
    assert.equal(parsed.project.objects[0].type, 'model');
  } finally {
    s.free();
  }
});

test('Clipen -> Sculta -> Hullyeah full WASM pipeline evaluates presets, caches stages, and builds hulls', async function () {
  const clipenInst = await ClipenWasm.init(clipenWasm);
  const scultaEngine = await loadSculta(scultaWasm);
  const hullyeahEngine = await loadHullyeah(hullyeahWasm);

  const pipeline = createPipeline({
    clipen: {
      toForma: async function (opts) {
        clipenInst.reset();
        const report = opts.svgText ? clipenInst.importSvg(opts.svgText) : clipenInst.eval(opts.code, { strict: false });
        return { report: report, forma: clipenInst.exportText('forma'), svg: clipenInst.exportText('svg') };
      }
    },
    sculta: {
      evalAndGlb: async function (code, opts) {
        const s = scultaEngine.createSession();
        try {
          const obs = s.eval(code, { strict: opts.strict !== false });
          return { obs: obs, inspect: s.inspect(), lint: s.lint(), glbBytes: s.exportSceneBytes('glb') };
        } finally {
          s.free();
        }
      }
    },
    hullyeah: {
      condition: async function (glbBytes, opts) {
        const hs = hullyeahEngine.createSession();
        try {
          const ld = hs.loadMesh('model.glb', 'glb', glbBytes);
          assert.equal(ld.ok, true);
          const pipe = buildHullyeahPipe(opts);
          const ev = hs.eval(pipe, { strict: false });
          assert.equal(ev.ok, true);
          const out = hs.exportBytes(opts.format || 'glb', { includeHulls: opts.includeHulls !== false });
          return { bytes: out, text: ev.text, stats: parseHullyeahStats(ev.text) };
        } finally {
          hs.free();
        }
      }
    }
  });

  for (const preset of CLIPEN_PRESETS) {
    clipenInst.reset();
    clipenInst.eval(preset.code, { strict: false });
    const scultaScript = buildExtrudedScultaScript(clipenInst.exportText('forma'), 14, { color: [0.4, 0.6, 0.9] });
    assert.ok(scultaScript.includes('0.0140'), preset.id);
  }

  const res1 = await pipeline.run({
    mode2d: { enabled: true, code: CLIPEN_PRESETS[0].code, depthMm: 16, material: { color: [0.5, 0.7, 0.9] } },
    condition: { enabled: true, targetTris: 240, uvPack: true, hulls: true, maxHulls: 4 }
  });
  assert.deepEqual(res1.stagesRan, ['clipen', 'sculta', 'hullyeah']);
  assert.ok(res1.svgText.includes('<svg'));
  assert.ok(res1.glbBytes.length > 200);
  assert.equal(res1.hullyeahStats.faces, 240);
  assert.ok(res1.hullyeahStats.uvCharts > 0);
  assert.ok(res1.hullyeahStats.hullCount >= 1);

  /* Changing only conditioning reuses cached Stage 1 & Stage 2 outputs. */
  const res2 = await pipeline.run({
    mode2d: { enabled: true, code: CLIPEN_PRESETS[0].code, depthMm: 16, material: { color: [0.5, 0.7, 0.9] } },
    condition: { enabled: true, targetTris: 160, uvPack: false, hulls: false }
  });
  assert.deepEqual(res2.stagesRan, ['hullyeah']);
  assert.equal(res2.hullyeahStats.faces, 160);

  const usdz = await pipeline.exportConditioned(res1.rawGlbBytes, { format: 'usdz', hulls: true });
  assert.ok(usdz.bytes.length > 200);
});

test('5-engine WASM stack: Clipen -> Sculta -> Hullyeah -> BoneDry -> Jolteon', async function () {
  const clipenInst = await ClipenWasm.init(clipenWasm);
  const scultaEngine = await loadSculta(scultaWasm);
  const hullyeahEngine = await loadHullyeah(hullyeahWasm);
  const bonedryEngine = await loadBoneDry(bonedryWasm);
  const jolteonEngine = await loadJolteon(jolteonWasm);

  const pipeline = createPipeline({
    clipen: {
      toForma: async function (opts) {
        clipenInst.reset();
        const report = clipenInst.eval(opts.code, { strict: false });
        return { report: report, forma: clipenInst.exportText('forma'), svg: clipenInst.exportText('svg') };
      }
    },
    sculta: {
      evalAndGlb: async function (code, opts) {
        const s = scultaEngine.createSession();
        try {
          const obs = s.eval(code, { strict: opts.strict !== false });
          return { obs: obs, inspect: s.inspect(), lint: s.lint(), glbBytes: s.exportSceneBytes('glb') };
        } finally {
          s.free();
        }
      }
    },
    hullyeah: {
      condition: async function (glbBytes, opts) {
        const hs = hullyeahEngine.createSession();
        try {
          hs.loadMesh('model.glb', 'glb', glbBytes);
          const ev = hs.eval(buildHullyeahPipe(opts), { strict: false });
          return { bytes: hs.exportBytes(opts.format || 'glb', { includeHulls: opts.includeHulls !== false }), text: ev.text, stats: parseHullyeahStats(ev.text) };
        } finally {
          hs.free();
        }
      }
    },
    bonedry: {
      rigAndAnimate: async function (glbBytes, opts) {
        const bs = bonedryEngine.createSession();
        assert.equal(bs.mountFile('model.glb', glbBytes), 0);
        const code = buildBoneDryPipe(opts);
        const res = bs.eval(code, { strict: false, out: [opts.outName || 'rigged.glb'] });
        assert.equal(res.ok, true, res.error || '');
        return { bytes: res.artifacts[0].bytes, path: res.artifacts[0].path, result: res.result, code: code };
      }
    },
    jolteon: {
      render: async function (glbBytes, opts) {
        const js = jolteonEngine.createSession();
        try {
          const ld = js.loadMesh('model.glb', 'glb', glbBytes);
          assert.equal(ld.ok, true);
          const code = buildJolteonPipe(opts);
          const ev = js.eval(code, { strict: true });
          assert.equal(ev.ok, true, ev.text);
          const bytes = js.exportBytes(opts.format || 'png');
          return { bytes: bytes, format: opts.format || 'png', summary: ev.text, code: code };
        } finally {
          js.free();
        }
      }
    }
  });

  const out = await pipeline.run({
    mode2d: { enabled: true, code: CLIPEN_PRESETS[1].code, depthMm: 12, material: { color: [0.85, 0.65, 0.25], metallic: 0.7, roughness: 0.3 } },
    condition: { enabled: true, targetTris: 220, uvPack: true, hulls: false },
    rig: { enabled: true, mode: 'turntable', duration: 1.5 }
  });
  assert.deepEqual(out.stagesRan, ['clipen', 'sculta', 'hullyeah', 'bonedry']);
  assert.ok(out.glbBytes.length > 500);
  assert.equal(out.rigInfo.mode, 'turntable');

  const urdf = await pipeline.exportRigged(out.rawGlbBytes, { mode: 'rig_only', outName: 'asset.urdf' });
  assert.ok(new TextDecoder().decode(urdf.bytes).includes('<robot'));

  const png = await pipeline.renderStudio(out.glbBytes, { engine: 'fast', env: 'studio_3point', res: 256, format: 'png' });
  assert.ok(png.bytes.length > 1000);
  assert.equal(png.bytes[0], 0x89); // PNG magic byte
});
