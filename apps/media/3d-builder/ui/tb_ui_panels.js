/* 3D Builder — tb_ui_panels.js: outliner, properties inspector, sky, textures, toolbar status. */

import * as Theme from './tb_theme.js';
import * as Dlg from './tb_dlg.js';
import { SHAPE_TYPES, LIGHT_TYPES, TYPE_LABELS, makeId, roundN } from '../core/tb_io.js';
import { resizeImageToDataURL } from '../core/tb_tex.js';

const HEX_RE = /^#([0-9a-fA-F]{6})$/;

/** Attach outliner, inspector, sky, texture, and status helpers and wire their DOM listeners. */
export function attachPanels(ui) {
  const { $, scene } = ui;

  function setVal(id, v, force) {
    const el = $(id);
    if (!el) return;
    if (!force && el === document.activeElement) return;
    if (el.type === 'checkbox') el.checked = !!v;
    else el.value = v;
  }

  function setTxt(id, v) {
    const el = $(id);
    if (el) el.textContent = v;
  }

  function num(id, fallback) {
    const el = $(id);
    const n = el ? parseFloat(el.value) : NaN;
    return isFinite(n) ? n : fallback;
  }

  function refreshList() {
    const ul = $('objectList');
    const empty = $('listEmpty');
    if (!ul) return;
    const items = scene.listObjects();
    const selIds = (scene.getSelection() || []).map(function (n) { return n.userData.id; });
    ul.textContent = '';
    items.forEach(function (it) {
      const li = document.createElement('li');
      li.tabIndex = 0;
      li.dataset.id = it.id;
      li.style.setProperty('--depth', String(it.depth || 0));
      let cls = 'obj-item';
      if (selIds.indexOf(it.id) >= 0) cls += ' on';
      if (!it.visible) cls += ' hidden-obj';
      if (it.locked) cls += ' locked-obj';
      li.className = cls;

      const lab = document.createElement('span');
      lab.className = 'obj-name';
      lab.textContent = it.name;
      const typ = document.createElement('span');
      typ.className = 'obj-type';
      typ.textContent = TYPE_LABELS[it.type] || it.type;
      const tools = document.createElement('span');
      tools.className = 'obj-tools';

      const eye = document.createElement('button');
      eye.type = 'button';
      eye.className = 'mini' + (it.visible ? '' : ' on');
      eye.title = it.visible ? 'Hide' : 'Show';
      eye.setAttribute('aria-label', eye.title);
      eye.textContent = it.visible ? '●' : '○';
      eye.addEventListener('click', function (e) {
        e.stopPropagation();
        scene.setVisible(it.id, !it.visible);
        ui.commit();
        ui.refreshAll();
      });

      const lock = document.createElement('button');
      lock.type = 'button';
      lock.className = 'mini' + (it.locked ? ' on' : '');
      lock.title = it.locked ? 'Unlock' : 'Lock';
      lock.setAttribute('aria-label', lock.title);
      lock.textContent = it.locked ? 'L' : 'l';
      lock.addEventListener('click', function (e) {
        e.stopPropagation();
        scene.setLocked(it.id, !it.locked);
        ui.commit();
        ui.refreshAll();
      });

      tools.appendChild(eye);
      tools.appendChild(lock);
      li.appendChild(lab);
      li.appendChild(typ);
      li.appendChild(tools);
      li.addEventListener('click', function (e) {
        scene.selectById(it.id, e.shiftKey || e.ctrlKey || e.metaKey);
      });
      li.addEventListener('dblclick', function (e) {
        e.preventDefault();
        ui.renameSelected();
      });
      li.addEventListener('keydown', function (e) {
        if (e.key === 'Enter') {
          e.preventDefault();
          scene.selectById(it.id, e.shiftKey || e.ctrlKey || e.metaKey);
        }
      });
      ul.appendChild(li);
    });
    if (empty) empty.hidden = items.length > 0;
  }

  function fillSky(force) {
    const sky = scene.getSky();
    setVal('skyCustom', sky.skyCustom, force);
    const col = sky.skyCustom ? sky.sky : (Theme.resolve() === 'dark' ? '#0f172a' : '#e8eef5');
    setVal('skyColor', col, force);
    setVal('skyHex', col, force);
    const sk = $('skyColor');
    const hx = $('skyHex');
    if (sk) sk.disabled = !sky.skyCustom;
    if (hx) hx.disabled = !sky.skyCustom;
  }

  function fillProps(live) {
    const form = $('propsForm');
    const empty = $('propsEmpty');
    const note = $('multiNote');
    const rec = scene.getProps();
    fillSky(!live);
    if (!form || !empty) return;
    if (!rec) {
      form.hidden = true;
      empty.hidden = false;
      if (note) note.hidden = true;
      return;
    }
    form.hidden = false;
    empty.hidden = true;
    if (note) {
      if (rec.selectedCount > 1) {
        note.hidden = false;
        note.textContent = rec.selectedCount + ' objects selected. Edits below apply to ' + rec.name + '.';
      } else {
        note.hidden = true;
      }
    }
    ui.applying = true;
    const force = !live;
    const isLight = rec.type && rec.type.indexOf('light-') === 0;
    const isGroup = rec.type === 'group';
    const isShape = !isLight && !isGroup;
    setVal('propName', rec.name, force);
    setVal('propPx', roundN(rec.position[0], 3), force);
    setVal('propPy', roundN(rec.position[1], 3), force);
    setVal('propPz', roundN(rec.position[2], 3), force);
    setVal('propRx', roundN(rec.rotation[0], 2), force);
    setVal('propRy', roundN(rec.rotation[1], 2), force);
    setVal('propRz', roundN(rec.rotation[2], 2), force);
    setVal('propSx', roundN(rec.scale[0], 3), force);
    setVal('propSy', roundN(rec.scale[1], 3), force);
    setVal('propSz', roundN(rec.scale[2], 3), force);
    setVal('propColor', rec.color, force);
    setVal('propHex', rec.color, force);
    if ($('scaleFields')) $('scaleFields').hidden = isLight;
    if ($('matFields')) $('matFields').hidden = !isShape;
    if ($('texFields')) $('texFields').hidden = !isShape;
    if ($('lightFields')) $('lightFields').hidden = !isLight;
    if (isShape && rec.material) {
      setVal('propRough', rec.material.roughness, force);
      setVal('propMetal', rec.material.metalness, force);
      setVal('propOpacity', rec.material.opacity, force);
      setTxt('propRoughV', Number(rec.material.roughness).toFixed(2));
      setTxt('propMetalV', Number(rec.material.metalness).toFixed(2));
      setTxt('propOpacityV', Number(rec.material.opacity).toFixed(2));
    }
    if (isShape) {
      const st = $('texStatus');
      if (st) {
        if (!rec.texture) st.textContent = 'None';
        else if (rec.texture.kind === 'image') st.textContent = 'Image';
        else if (rec.texture.kind === 'text') st.textContent = 'Text: ' + (rec.texture.text || '');
      }
    }
    if (isLight) {
      setVal('propIntensity', rec.intensity, force);
      setVal('propDistance', rec.distance, force);
      setVal('propAngle', rec.angle, force);
      setVal('propPenumbra', rec.penumbra, force);
      setTxt('propIntensityV', Number(rec.intensity).toFixed(2));
      setTxt('propDistanceV', String(rec.distance));
      setTxt('propAngleV', Math.round(rec.angle) + '°');
      setTxt('propPenumbraV', Number(rec.penumbra).toFixed(2));
      if ($('distRow')) $('distRow').hidden = rec.type === 'light-directional';
      if ($('angleRow')) $('angleRow').hidden = rec.type !== 'light-spot';
      if ($('penumbraRow')) $('penumbraRow').hidden = rec.type !== 'light-spot';
    }
    ui.applying = false;
  }

  function readPropsFromForm() {
    const rec = scene.getProps();
    if (!rec) return null;
    const hex = $('propHex');
    const col = $('propColor');
    let color = rec.color;
    if (hex && HEX_RE.test(hex.value.trim())) color = hex.value.trim();
    else if (col) color = col.value;
    const nameEl = $('propName');
    const out = {
      name: nameEl ? nameEl.value : rec.name,
      position: [num('propPx', rec.position[0]), num('propPy', rec.position[1]), num('propPz', rec.position[2])],
      rotation: [num('propRx', rec.rotation[0]), num('propRy', rec.rotation[1]), num('propRz', rec.rotation[2])],
      scale: [num('propSx', rec.scale[0]), num('propSy', rec.scale[1]), num('propSz', rec.scale[2])],
      color: color
    };
    const isShape = rec.type && SHAPE_TYPES.indexOf(rec.type) >= 0;
    const isLight = rec.type && LIGHT_TYPES.indexOf(rec.type) >= 0;
    if (isShape) {
      out.material = {
        roughness: num('propRough', rec.material ? rec.material.roughness : 0.55),
        metalness: num('propMetal', rec.material ? rec.material.metalness : 0.12),
        opacity: num('propOpacity', rec.material ? rec.material.opacity : 1)
      };
    }
    if (isLight) {
      out.intensity = num('propIntensity', rec.intensity);
      out.distance = num('propDistance', rec.distance);
      out.angle = num('propAngle', rec.angle);
      out.penumbra = num('propPenumbra', rec.penumbra);
    }
    return out;
  }

  function applyForm(live) {
    if (ui.applying) return;
    const p = readPropsFromForm();
    if (!p) return;
    scene.applyProps(p, !!live);
    if (!live) {
      refreshList();
      updateStatus();
    } else {
      if ($('propRough')) setTxt('propRoughV', num('propRough', 0).toFixed(2));
      if ($('propMetal')) setTxt('propMetalV', num('propMetal', 0).toFixed(2));
      if ($('propOpacity')) setTxt('propOpacityV', num('propOpacity', 0).toFixed(2));
      if ($('propIntensity')) setTxt('propIntensityV', num('propIntensity', 0).toFixed(2));
      if ($('propDistance')) setTxt('propDistanceV', String(num('propDistance', 0)));
      if ($('propAngle')) setTxt('propAngleV', Math.round(num('propAngle', 0)) + '°');
      if ($('propPenumbra')) setTxt('propPenumbraV', num('propPenumbra', 0).toFixed(2));
    }
  }

  function updateModeSeg() {
    const mode = scene.getMode();
    const seg = $('modeSeg');
    if (!seg) return;
    seg.querySelectorAll('button').forEach(function (b) {
      b.classList.toggle('on', b.getAttribute('data-v') === mode);
    });
  }

  function updateViewSeg() {
    const v = scene.getView();
    const seg = $('viewSeg');
    if (!seg) return;
    seg.querySelectorAll('button').forEach(function (b) {
      b.classList.toggle('on', b.getAttribute('data-v') === v);
    });
  }

  function updateSnapBtn() {
    const b = $('snapBtn');
    if (!b) return;
    const on = scene.getSnap();
    b.classList.toggle('on', on);
    b.setAttribute('aria-pressed', on ? 'true' : 'false');
  }

  function updateStatus() {
    const el = $('status');
    if (!el) return;
    const n = scene.listObjects().length;
    const selN = (scene.getSelection() || []).length;
    const rec = scene.getProps();
    const mode = scene.getMode();
    const modeLab = mode === 'rotate' ? 'Rotate' : mode === 'scale' ? 'Scale' : 'Move';
    const snap = scene.getSnap() ? 'Snap on' : 'Snap off';
    const sel = selN > 1 ? (selN + ' selected') : (rec ? rec.name + ' selected' : 'Nothing selected');
    el.textContent = n + (n === 1 ? ' object' : ' objects') + ' · ' + snap + ' · ' + modeLab + ' · ' + sel;
  }

  function applySky() {
    const custom = $('skyCustom') && $('skyCustom').checked;
    let color = ($('skyHex') && $('skyHex').value) || '';
    if ($('skyColor') && $('skyColor').value && custom && !HEX_RE.test(color.trim())) {
      color = $('skyColor').value;
    }
    scene.setSky(color, custom);
  }

  if ($('skyCustom')) {
    $('skyCustom').addEventListener('change', function () { applySky(); ui.commit(); ui.refreshAll(); });
  }
  if ($('skyColor')) {
    $('skyColor').addEventListener('input', function () {
      if ($('skyHex')) $('skyHex').value = $('skyColor').value;
      applySky();
    });
    $('skyColor').addEventListener('change', function () { applySky(); ui.commit(); });
  }
  if ($('skyHex')) {
    $('skyHex').addEventListener('change', function () {
      if (HEX_RE.test($('skyHex').value.trim()) && $('skyColor')) {
        $('skyColor').value = $('skyHex').value.trim();
      }
      applySky();
      ui.commit();
    });
  }

  const form = $('propsForm');
  if (form) {
    form.addEventListener('input', function (e) {
      if (e.target && e.target.id === 'propColor') {
        const hex = $('propHex');
        if (hex) hex.value = e.target.value;
      }
      if (e.target && e.target.id === 'propHex' && HEX_RE.test(e.target.value.trim())) {
        const col = $('propColor');
        if (col) col.value = e.target.value.trim();
      }
      applyForm(true);
    });
    form.addEventListener('change', function () {
      applyForm(false);
      ui.commit();
      ui.refreshAll();
    });
  }
  if ($('renameBtn')) $('renameBtn').addEventListener('click', ui.renameSelected);
  if ($('dupBtn')) {
    $('dupBtn').addEventListener('click', function () {
      if (scene.duplicateSelected()) { ui.commit(); ui.refreshAll(); }
    });
  }
  if ($('delBtn')) {
    $('delBtn').addEventListener('click', function () {
      if (scene.deleteSelected()) { ui.commit(); ui.refreshAll(); ui.closePanels(); }
    });
  }

  if ($('texImageBtn') && $('texImageInput')) {
    $('texImageBtn').addEventListener('click', function () { $('texImageInput').click(); });
    $('texImageInput').addEventListener('change', function () {
      const f = $('texImageInput').files && $('texImageInput').files[0];
      $('texImageInput').value = '';
      if (!f) return;
      resizeImageToDataURL(f).then(function (res) {
        const id = makeId();
        scene.putTexture(id, res.dataURL);
        scene.applyProps({ texture: { kind: 'image', id: id } }, false);
        ui.commit();
        ui.refreshAll();
      }).catch(function (err) {
        Dlg.message('Image', (err && err.message) || 'Could not use that image.');
      });
    });
  }
  if ($('texClearBtn')) {
    $('texClearBtn').addEventListener('click', function () {
      scene.applyProps({ texture: null }, false);
      ui.commit();
      ui.refreshAll();
    });
  }
  if ($('texTextBtn')) {
    $('texTextBtn').addEventListener('click', function () {
      const rec = scene.getProps();
      const cur = (rec && rec.texture && rec.texture.kind === 'text') ? rec.texture : {};
      Dlg.open({
        title: 'Text texture',
        html: '<label class="dlg-field"><span>Text</span>' +
          '<input type="text" id="dlgTexText" maxlength="120" autocomplete="off"></label>' +
          '<label class="dlg-field"><span>Text colour</span>' +
          '<input type="text" id="dlgTexFg" maxlength="7" value="#ffffff"></label>' +
          '<label class="dlg-field"><span>Background</span>' +
          '<input type="text" id="dlgTexBg" maxlength="7" value="#1e293b"></label>' +
          '<label class="dlg-field"><span>Size</span>' +
          '<input type="number" id="dlgTexSize" min="12" max="128" value="48"></label>',
        actions: [
          { label: 'Cancel', cls: 'secondary-btn' },
          {
            label: 'Apply',
            cls: 'primary-btn',
            fn: function () {
              const text = ($('dlgTexText') && $('dlgTexText').value) || '';
              scene.applyProps({
                texture: {
                  kind: 'text',
                  text: text,
                  textColor: ($('dlgTexFg') && $('dlgTexFg').value) || '#ffffff',
                  bgColor: ($('dlgTexBg') && $('dlgTexBg').value) || '#1e293b',
                  fontSize: ($('dlgTexSize') && Number($('dlgTexSize').value)) || 48
                }
              }, false);
              ui.commit();
              ui.refreshAll();
            }
          }
        ],
        onOpen: function () {
          if ($('dlgTexText')) { $('dlgTexText').value = cur.text || 'Text'; $('dlgTexText').focus(); }
          if ($('dlgTexFg')) $('dlgTexFg').value = cur.textColor || '#ffffff';
          if ($('dlgTexBg')) $('dlgTexBg').value = cur.bgColor || '#1e293b';
          if ($('dlgTexSize')) $('dlgTexSize').value = cur.fontSize || 48;
        }
      });
    });
  }

  Object.assign(ui, {
    refreshList,
    fillProps,
    updateModeSeg,
    updateViewSeg,
    updateSnapBtn,
    updateStatus
  });
}
