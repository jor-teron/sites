/* AI 3D Builder — ui/a3_stage_panel.js: Clipen 2D, Hullyeah condition, BoneDry rig, Jolteon render controls. */

import { CLIPEN_PRESETS } from '../core/a3_clipen.js';

function $(id) { return document.getElementById(id); }

/** Wire Stage 1 (Clipen), Stage 3 (Hullyeah), Stage 4 (BoneDry), and Stage 5 (Jolteon) controls. */
export function attachStagePanel(callbacks) {
  let pendingSvgText = '';
  let condTimer = 0;

  function readConditionOpts() {
    return {
      enabled: !!($('condEnabled') && $('condEnabled').checked),
      weld: true,
      fixNormals: true,
      targetTris: $('condTris') ? Number($('condTris').value) : 0,
      uvPack: !!($('condUv') && $('condUv').checked),
      hulls: !!($('condHulls') && $('condHulls').checked),
      maxHulls: 6
    };
  }

  function readRigOpts() {
    return {
      enabled: !!($('rigEnabled') && $('rigEnabled').checked),
      mode: ($('rigMode') && $('rigMode').value) || 'turntable',
      duration: 2.5
    };
  }

  function readRenderOpts() {
    return {
      engine: ($('renderEngine') && $('renderEngine').value) || 'fast',
      env: ($('renderEnv') && $('renderEnv').value) || 'studio_3point',
      format: ($('renderShot') && $('renderShot').value) || 'png',
      res: 512,
      spp: 8,
      tone: 'agx'
    };
  }

  function updateLabels() {
    if ($('depth2dVal') && $('depth2dInput')) {
      $('depth2dVal').textContent = $('depth2dInput').value + ' mm';
    }
    if ($('condTrisVal') && $('condTris')) {
      const v = Number($('condTris').value);
      $('condTrisVal').textContent = v >= 40 ? (v + ' tris') : 'Original';
    }
  }

  const chips2d = $('chips2dWrap');
  if (chips2d) {
    CLIPEN_PRESETS.forEach(function (preset) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'chip';
      b.textContent = preset.label;
      b.addEventListener('click', function () {
        pendingSvgText = '';
        if ($('clipenEditor')) $('clipenEditor').value = preset.code;
        callbacks.onRun2d({
          enabled: true,
          code: preset.code,
          svgText: '',
          depthMm: Number(($('depth2dInput') && $('depth2dInput').value) || 12)
        });
      });
      chips2d.appendChild(b);
    });
  }

  if ($('clipenEditor') && !$('clipenEditor').value) {
    $('clipenEditor').value = CLIPEN_PRESETS[0].code;
  }

  if ($('run2dBtn')) {
    $('run2dBtn').addEventListener('click', function () {
      pendingSvgText = '';
      callbacks.onRun2d({
        enabled: true,
        code: ($('clipenEditor') && $('clipenEditor').value) || '',
        svgText: '',
        depthMm: Number(($('depth2dInput') && $('depth2dInput').value) || 12)
      });
    });
  }

  if ($('depth2dInput')) {
    $('depth2dInput').addEventListener('input', function () {
      updateLabels();
      if (!callbacks.is2dActive()) return;
      clearTimeout(condTimer);
      condTimer = setTimeout(function () {
        callbacks.onRun2d({
          enabled: true,
          code: pendingSvgText ? '' : (($('clipenEditor') && $('clipenEditor').value) || ''),
          svgText: pendingSvgText,
          depthMm: Number($('depth2dInput').value || 12)
        });
      }, 140);
    });
  }

  if ($('svgImportBtn') && $('svgImportInput')) {
    $('svgImportBtn').addEventListener('click', function () { $('svgImportInput').click(); });
    $('svgImportInput').addEventListener('change', function () {
      const f = $('svgImportInput').files && $('svgImportInput').files[0];
      $('svgImportInput').value = '';
      if (!f) return;
      const reader = new FileReader();
      reader.onload = function () {
        pendingSvgText = String(reader.result || '');
        callbacks.onRun2d({
          enabled: true,
          code: '',
          svgText: pendingSvgText,
          depthMm: Number(($('depth2dInput') && $('depth2dInput').value) || 12)
        });
      };
      reader.readAsText(f);
    });
  }

  function schedulePipelineRefresh() {
    updateLabels();
    clearTimeout(condTimer);
    condTimer = setTimeout(function () {
      callbacks.onStageChange();
    }, 120);
  }

  ['condEnabled', 'condUv', 'condHulls', 'rigEnabled', 'rigMode'].forEach(function (id) {
    if ($(id)) $(id).addEventListener('change', schedulePipelineRefresh);
  });
  if ($('condTris')) $('condTris').addEventListener('input', schedulePipelineRefresh);

  if ($('renderBtn')) {
    $('renderBtn').addEventListener('click', function () {
      callbacks.onStudioRender(readRenderOpts());
    });
  }

  updateLabels();

  return {
    getConditionOpts: readConditionOpts,
    getRigOpts: readRigOpts,
    setConditionStats: function (stats) {
      const el = $('condStats');
      if (!el) return;
      if (!stats) { el.textContent = 'Off (raw Sculta solid)'; return; }
      const bits = [];
      if (stats.faces != null) bits.push(stats.faces + ' faces');
      if (stats.uvCoverage) bits.push('UV ' + stats.uvCoverage);
      if (stats.hullCount) bits.push(stats.hullCount + ' hulls');
      el.textContent = bits.join(' · ') || 'Conditioned';
    },
    setRigStats: function (rigInfo) {
      const el = $('rigStats');
      if (!el) return;
      el.textContent = rigInfo ? ('Active: ' + rigInfo.mode) : 'Off (static GLB)';
    },
    setSvgPreview: function (svgText) {
      const box = $('svg2dPreview');
      if (!box) return;
      if (!svgText) {
        box.hidden = true;
        box.textContent = '';
        return;
      }
      box.hidden = false;
      box.innerHTML = svgText;
      const svgEl = box.querySelector('svg');
      if (svgEl) {
        svgEl.removeAttribute('width');
        svgEl.removeAttribute('height');
      }
    }
  };
}
