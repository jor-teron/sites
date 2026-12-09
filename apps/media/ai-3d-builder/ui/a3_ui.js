/* AI 3D Builder — ui/a3_ui.js: prompt, sliders, Clipen/Sculta/Hullyeah pipeline & export UI. */

import * as Theme from './a3_theme.js';
import * as Dlg from './a3_dlg.js';
import { createViewer } from './a3_viewer.js';
import { attachStagePanel } from './a3_stage_panel.js';
import { createScultaClient, buildH3dFromGlb } from '../core/a3_sculta.js';
import { createClipenClient } from '../core/a3_clipen.js';
import { createHullyeahClient } from '../core/a3_hullyeah.js';
import { createPipeline } from '../core/a3_pipeline.js';
import { planFromPrompt, buildFromPlan } from '../core/a3_planner.js';

const STORAGE_KEY = 'ai3dbuilder.state';

function $(id) { return document.getElementById(id); }

function downloadBytes(bytes, filename, mime) {
  const blob = bytes instanceof Blob ? bytes : new Blob([bytes], { type: mime || 'application/octet-stream' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  setTimeout(function () {
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }, 400);
}

function downloadDataUrl(url, filename) {
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  setTimeout(function () { document.body.removeChild(a); }, 200);
}

function summarizeMetrics(inspect, hullStats) {
  const parts = inspect && inspect.parts ? Object.values(inspect.parts) : [];
  if (!parts.length) return null;
  const min = [Infinity, Infinity, Infinity];
  const max = [-Infinity, -Infinity, -Infinity];
  let tris = 0;
  let allWt = true;
  parts.forEach(function (p) {
    tris += p.tris || 0;
    if (!p.watertight) allWt = false;
    for (let i = 0; i < 3; i++) {
      if (p.bbox_min && p.bbox_min[i] < min[i]) min[i] = p.bbox_min[i];
      if (p.bbox_max && p.bbox_max[i] > max[i]) max[i] = p.bbox_max[i];
    }
  });
  const sx = (max[0] - min[0]).toFixed(3);
  const sy = (max[1] - min[1]).toFixed(3);
  const sz = (max[2] - min[2]).toFixed(3);
  const faces = hullStats && hullStats.faces != null ? hullStats.faces : tris;
  const wt = hullStats && hullStats.watertight != null ? hullStats.watertight : allWt;
  return { count: parts.length, faces: faces, wt: wt, dims: sx + ' × ' + sy + ' × ' + sz, isConditioned: !!hullStats };
}

/** Boot the AI 3D Builder UI. */
export function boot() {
  const viewport = $('viewport');
  if (!viewport) return;

  const viewer = createViewer(viewport);
  const sculta = createScultaClient();
  const clipen = createClipenClient();
  const hullyeah = createHullyeahClient();
  const pipeline = createPipeline({ sculta: sculta, clipen: clipen, hullyeah: hullyeah });

  Theme.onChange(function (eff) { viewer.setTheme(eff); });
  viewer.setTheme(Theme.resolve());

  if (!viewer.webglOk()) {
    Dlg.message('AI 3D Builder', 'This browser could not start WebGL, so the 3D view cannot open.');
  }

  let currentPlan = null;
  let active2dSpec = null;
  let lastGlb = null;
  let lastRawGlb = null;
  let evalSeq = 0;
  let sliderTimer = 0;

  function setStatus(msg, ok) {
    const el = $('statusMsg');
    if (!el) return;
    el.textContent = msg;
    el.dataset.state = ok === false ? 'err' : 'ok';
  }

  function updateNetPill() {
    const pill = $('netPill');
    if (!pill) return;
    const online = typeof navigator === 'undefined' || navigator.onLine !== false;
    pill.textContent = online ? 'Online' : 'Offline';
    pill.dataset.net = online ? 'online' : 'offline';
  }
  updateNetPill();
  window.addEventListener('online', updateNetPill);
  window.addEventListener('offline', updateNetPill);

  const stagePanel = attachStagePanel({
    is2dActive: function () { return !!(active2dSpec && active2dSpec.enabled); },
    onRun2d: function (spec2d) {
      currentPlan = null;
      renderSliders();
      active2dSpec = Object.assign({}, spec2d, {
        material: { color: [0.35, 0.58, 0.90], metallic: 0.3, roughness: 0.38 }
      });
      runCurrentPipeline(true);
    },
    onConditionChange: function () {
      runCurrentPipeline(false);
    }
  });

  function saveLocal() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({
        prompt: ($('promptInput') && $('promptInput').value) || '',
        code: ($('codeEditor') && $('codeEditor').value) || '',
        plan: currentPlan
      }));
    } catch (e) { /* ignore quota */ }
  }

  function renderMetrics(res, loaded) {
    const info = summarizeMetrics(res && res.inspect, res && res.hullyeahStats);
    if (!info) {
      if ($('metricParts')) $('metricParts').textContent = '0 parts';
      if ($('metricTris')) $('metricTris').textContent = '0 tris';
      if ($('metricWt')) $('metricWt').textContent = 'Empty';
      if ($('metricDims')) $('metricDims').textContent = '—';
      return;
    }
    if ($('metricParts')) $('metricParts').textContent = info.count + (info.count === 1 ? ' part' : ' parts');
    if ($('metricTris')) $('metricTris').textContent = info.faces + (info.isConditioned ? ' faces' : ' tris');
    if ($('metricWt')) {
      $('metricWt').textContent = info.wt ? 'Watertight' : 'Open mesh';
      $('metricWt').dataset.wt = info.wt ? 'ok' : 'warn';
    }
    if ($('metricDims')) $('metricDims').textContent = info.dims;
    if ($('hullsBtn')) {
      const hasHulls = !!(loaded && loaded.hullCount > 0);
      $('hullsBtn').hidden = !hasHulls;
      $('hullsBtn').classList.toggle('on', viewer.getShowHulls());
    }
  }

  function renderSliders() {
    const wrap = $('slidersWrap');
    const sec = $('slidersSection');
    if (!wrap || !sec) return;
    wrap.textContent = '';
    const sliders = (currentPlan && currentPlan.sliders) || [];
    sec.hidden = sliders.length === 0;
    sliders.forEach(function (s) {
      const row = document.createElement('label');
      row.className = 'slider-row';
      const head = document.createElement('span');
      head.className = 'slider-head';
      const title = document.createElement('span');
      title.textContent = s.label;
      const valEl = document.createElement('strong');
      valEl.textContent = String(currentPlan.params[s.key]);
      head.appendChild(title);
      head.appendChild(valEl);

      const input = document.createElement('input');
      input.type = 'range';
      input.min = String(s.min);
      input.max = String(s.max);
      input.step = String(s.step);
      input.value = String(currentPlan.params[s.key]);
      input.addEventListener('input', function () {
        const v = Number(input.value);
        currentPlan.params[s.key] = v;
        valEl.textContent = String(v);
        const rebuilt = buildFromPlan(currentPlan);
        currentPlan = rebuilt;
        if ($('codeEditor')) $('codeEditor').value = rebuilt.code;
        clearTimeout(sliderTimer);
        sliderTimer = setTimeout(function () { runCurrentPipeline(false); }, 130);
      });
      row.appendChild(head);
      row.appendChild(input);
      wrap.appendChild(row);
    });
  }

  async function runCurrentPipeline(autoFrame) {
    const seq = ++evalSeq;
    const scultaCode = ($('codeEditor') && $('codeEditor').value) || '';
    if (!active2dSpec && !scultaCode.trim()) {
      setStatus('Enter a prompt, 2D profile, or Sculta-Pipe script.', false);
      return;
    }
    setStatus('Building 3D pipeline…', true);
    try {
      const res = await pipeline.run({
        mode2d: active2dSpec,
        scultaCode: scultaCode,
        condition: stagePanel.getConditionOpts(),
        strict: true
      });
      if (seq !== evalSeq) return;
      lastGlb = res.glbBytes;
      lastRawGlb = res.rawGlbBytes;
      if (res.scultaCode && $('codeEditor')) $('codeEditor').value = res.scultaCode;
      stagePanel.setSvgPreview(res.svgText);
      stagePanel.setConditionStats(res.hullyeahStats);
      const loaded = await viewer.loadGlb(res.glbBytes, !!autoFrame);
      renderMetrics(res, loaded);
      saveLocal();
      const ms = res.obs && res.obs.elapsed_ms != null ? (' in ' + res.obs.elapsed_ms + ' ms') : '';
      const label = active2dSpec ? 'Extruded 2D profile' : (currentPlan ? currentPlan.summary : 'Built');
      const condNote = res.hullyeahStats ? ' + conditioned' : '';
      setStatus(label + condNote + ms, true);
    } catch (err) {
      if (seq !== evalSeq) return;
      setStatus((err && err.message) || 'Could not evaluate 3D pipeline.', false);
    }
  }

  function runPrompt(text, forceNew) {
    const p = String(text || '').trim();
    if (!p) return;
    active2dSpec = null;
    stagePanel.setSvgPreview('');
    const plan = planFromPrompt(p, forceNew ? null : currentPlan);
    if (!plan) return;
    currentPlan = plan;
    if ($('promptInput')) $('promptInput').value = p;
    if ($('codeEditor')) $('codeEditor').value = plan.code;
    renderSliders();
    runCurrentPipeline(!plan.isFollowUp);
  }

  if ($('promptForm')) {
    $('promptForm').addEventListener('submit', function (e) {
      e.preventDefault();
      runPrompt($('promptInput').value, false);
    });
  }
  if ($('newPromptBtn')) {
    $('newPromptBtn').addEventListener('click', function () {
      runPrompt($('promptInput').value, true);
    });
  }
  if ($('chipsWrap')) {
    $('chipsWrap').addEventListener('click', function (e) {
      const b = e.target.closest('button[data-prompt]');
      if (b) runPrompt(b.getAttribute('data-prompt'), true);
    });
  }
  if ($('refineWrap')) {
    $('refineWrap').addEventListener('click', function (e) {
      const b = e.target.closest('button[data-refine]');
      if (b) runPrompt(b.getAttribute('data-refine'), false);
    });
  }
  if ($('runCodeBtn')) {
    $('runCodeBtn').addEventListener('click', function () {
      active2dSpec = null;
      currentPlan = null;
      renderSliders();
      stagePanel.setSvgPreview('');
      runCurrentPipeline(true);
    });
  }

  if ($('viewSeg')) {
    $('viewSeg').addEventListener('click', function (e) {
      const b = e.target.closest('button[data-v]');
      if (!b) return;
      const v = viewer.setView(b.getAttribute('data-v'));
      $('viewSeg').querySelectorAll('button').forEach(function (btn) {
        btn.classList.toggle('on', btn.getAttribute('data-v') === v);
      });
    });
  }
  if ($('frameBtn')) $('frameBtn').addEventListener('click', function () { viewer.frameModel(); });
  if ($('wireBtn')) {
    $('wireBtn').addEventListener('click', function () {
      const on = viewer.setWireframe(!viewer.getWireframe());
      $('wireBtn').classList.toggle('on', on);
      $('wireBtn').setAttribute('aria-pressed', on ? 'true' : 'false');
    });
  }
  if ($('hullsBtn')) {
    $('hullsBtn').addEventListener('click', function () {
      const on = viewer.setShowHulls(!viewer.getShowHulls());
      $('hullsBtn').classList.toggle('on', on);
      $('hullsBtn').setAttribute('aria-pressed', on ? 'true' : 'false');
    });
  }

  if ($('exportBtn')) {
    $('exportBtn').addEventListener('click', function () {
      const code = ($('codeEditor') && $('codeEditor').value) || '';
      if (!code.trim()) {
        Dlg.message('Export', 'Build a 3D model first before exporting.');
        return;
      }
      const condOpts = stagePanel.getConditionOpts();
      Dlg.open({
        title: 'Export 3D Model',
        html: '<p>Export directly offline on this device, or package as a <code>.h3d</code> project for 3D Builder.</p>' +
          '<div class="export-grid" id="exportChoices">' +
          '<button type="button" class="btn secondary-btn" data-fmt="glb">glTF (.glb)</button>' +
          '<button type="button" class="btn secondary-btn" data-fmt="stl">STL (.stl)</button>' +
          '<button type="button" class="btn secondary-btn" data-fmt="obj">Wavefront (.obj)</button>' +
          '<button type="button" class="btn secondary-btn" data-fmt="step">CAD STEP (.step)</button>' +
          '<button type="button" class="btn secondary-btn" data-fmt="3mf">3MF Print (.3mf)</button>' +
          '<button type="button" class="btn secondary-btn" data-fmt="usdz">Apple USDZ (.usdz)</button>' +
          '<button type="button" class="btn secondary-btn" data-fmt="svg">Blueprint (.svg)</button>' +
          '<button type="button" class="btn secondary-btn" data-fmt="h3d">3D Builder (.h3d)</button>' +
          '<button type="button" class="btn secondary-btn" data-fmt="png">PNG View (.png)</button>' +
          '</div>',
        actions: [{ label: 'Close', cls: 'secondary-btn' }],
        onOpen: function () {
          const box = $('exportChoices');
          if (!box) return;
          box.addEventListener('click', async function (e) {
            const b = e.target.closest('button[data-fmt]');
            if (!b) return;
            const fmt = b.getAttribute('data-fmt');
            try {
              if (fmt === 'png') {
                downloadDataUrl(viewer.capturePngDataUrl(), 'ai-3d-view.png');
                Dlg.close();
                return;
              }
              if (fmt === 'h3d') {
                const glb = lastGlb || await sculta.exportFormat(code, 'glb');
                const h3d = buildH3dFromGlb(glb, currentPlan ? currentPlan.label : 'AI Model');
                downloadBytes(JSON.stringify(h3d, null, 2), 'ai-model.h3d', 'application/json');
                Dlg.close();
                return;
              }
              if (fmt === 'usdz' || (condOpts.enabled && (fmt === 'glb' || fmt === 'stl' || fmt === 'obj'))) {
                const raw = lastRawGlb || await sculta.exportFormat(code, 'glb');
                const out = await pipeline.exportConditioned(raw, Object.assign({}, condOpts, {
                  format: fmt,
                  includeHulls: !!condOpts.hulls
                }));
                downloadBytes(out.bytes, 'ai-model.' + fmt, 'application/octet-stream');
                Dlg.close();
                return;
              }
              const bytes = await sculta.exportFormat(code, fmt);
              const mime = fmt === 'svg' ? 'image/svg+xml' : 'application/octet-stream';
              downloadBytes(bytes, 'ai-model.' + fmt, mime);
              Dlg.close();
            } catch (err) {
              Dlg.message('Export failed', (err && err.message) || 'Could not export .' + fmt);
            }
          });
        }
      });
    });
  }

  let restored = false;
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null');
    if (saved && saved.code) {
      currentPlan = saved.plan || null;
      if ($('promptInput')) $('promptInput').value = saved.prompt || '';
      if ($('codeEditor')) $('codeEditor').value = saved.code;
      renderSliders();
      runCurrentPipeline(true);
      restored = true;
    }
  } catch (e) { restored = false; }

  if (!restored) {
    runPrompt('rounded ceramic coffee mug with handle', true);
  }
}
