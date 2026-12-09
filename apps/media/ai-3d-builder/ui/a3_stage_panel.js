/* AI 3D Builder — ui/a3_stage_panel.js: Clipen 2D → 3D and Hullyeah conditioning controls. */

import { CLIPEN_PRESETS } from '../core/a3_clipen.js';

function $(id) { return document.getElementById(id); }

/** Wire Stage 1 (Clipen 2D) and Stage 3 (Hullyeah) panel controls. */
export function attachStagePanel(callbacks) {
  let pendingSvgText = '';
  let condTimer = 0;

  function readConditionOpts() {
    const enabled = !!($('condEnabled') && $('condEnabled').checked);
    const targetTris = $('condTris') ? Number($('condTris').value) : 0;
    const uvPack = !!($('condUv') && $('condUv').checked);
    const hulls = !!($('condHulls') && $('condHulls').checked);
    return {
      enabled: enabled,
      weld: true,
      fixNormals: true,
      targetTris: targetTris,
      uvPack: uvPack,
      hulls: hulls,
      maxHulls: 6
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

  function scheduleCond() {
    updateLabels();
    clearTimeout(condTimer);
    condTimer = setTimeout(function () {
      callbacks.onConditionChange(readConditionOpts());
    }, 120);
  }

  ['condEnabled', 'condUv', 'condHulls'].forEach(function (id) {
    if ($(id)) $(id).addEventListener('change', scheduleCond);
  });
  if ($('condTris')) $('condTris').addEventListener('input', scheduleCond);

  updateLabels();

  return {
    getConditionOpts: readConditionOpts,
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
