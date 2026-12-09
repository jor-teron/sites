/* 3D Builder — tb_ui_files.js: New, Save/Open .h3d, Import .glb/.gltf, Export modal. */

import * as Dlg from './tb_dlg.js';
import { MAX_MODEL_BYTES, downloadH3d, parseProject, makeProject } from '../core/tb_io.js';
import { downloadBlob, downloadDataURL } from '../core/tb_export.js';

function offerDownload(title, note, doSave) {
  Dlg.open({
    title: title,
    text: note,
    actions: [
      { label: 'Cancel', cls: 'secondary-btn' },
      { label: 'Download', cls: 'primary-btn', fn: function () { doSave(); } }
    ]
  });
}

/** Wire New, Save/Open .h3d, Import GLB/glTF, and Export modal actions. */
export function wireFileActions(ui) {
  const { $, scene, history } = ui;

  if ($('newBtn')) {
    $('newBtn').addEventListener('click', async function () {
      const ok = await Dlg.confirmDlg({
        title: 'New scene',
        text: 'Start a new empty scene? The current scene will be replaced in autosave. Use Save first if you want a copy on this device.',
        okLabel: 'New scene'
      });
      if (!ok) return;
      scene.loadProject(makeProject([]));
      history.reset();
      ui.autosave();
      ui.refreshAll();
      ui.closePanels();
    });
  }

  if ($('saveBtn')) {
    $('saveBtn').addEventListener('click', function () {
      downloadH3d(scene.getProject(), 'scene.h3d');
    });
  }

  const fileInput = $('fileInput');
  if ($('openBtn') && fileInput) {
    $('openBtn').addEventListener('click', function () { fileInput.click(); });
    fileInput.addEventListener('change', function () {
      const f = fileInput.files && fileInput.files[0];
      fileInput.value = '';
      if (!f) return;
      const reader = new FileReader();
      reader.onload = function () {
        const r = parseProject(String(reader.result || ''));
        if (!r.ok) {
          Dlg.message('Could not open', r.error || 'This is not a valid .h3d project.');
          return;
        }
        scene.loadProject(r.project);
        history.reset();
        ui.autosave();
        ui.refreshAll();
        ui.closePanels();
      };
      reader.onerror = function () {
        Dlg.message('Could not open', 'The file could not be read.');
      };
      reader.readAsText(f);
    });
  }

  if ($('importBtn') && $('importInput')) {
    $('importBtn').addEventListener('click', function () { $('importInput').click(); });
    $('importInput').addEventListener('change', function () {
      const f = $('importInput').files && $('importInput').files[0];
      $('importInput').value = '';
      if (!f) return;
      if (f.size > MAX_MODEL_BYTES) {
        Dlg.message('Import', 'That file is larger than 8 MB, which is too heavy for this app.');
        return;
      }
      const name = f.name || 'model.glb';
      const isJson = /\.gltf$/i.test(name) || (f.type && f.type.indexOf('json') >= 0);
      const reader = new FileReader();
      reader.onload = function () {
        const data = reader.result;
        Dlg.open({
          title: 'Importing',
          text: 'Reading ' + name + '…',
          dismissable: false,
          actions: []
        });
        scene.importModel(data, name).then(function () {
          Dlg.close();
          ui.commit();
          ui.refreshAll();
        }).catch(function (err) {
          Dlg.message('Could not import', (err && err.message) || 'This file could not be opened. Try a self-contained .glb.');
        });
      };
      reader.onerror = function () { Dlg.message('Could not import', 'The file could not be read.'); };
      if (isJson) reader.readAsText(f);
      else reader.readAsArrayBuffer(f);
    });
  }

  if ($('exportBtn')) {
    $('exportBtn').addEventListener('click', function () {
      Dlg.open({
        title: 'Export',
        html: '<p>Save the scene for other apps, or a picture of the current view. Use Save for a .h3d project you can open here again.</p>' +
          '<div class="prop-acts" id="exportChoices">' +
          '<button type="button" class="btn secondary-btn" data-fmt="glb">glTF (.glb)</button>' +
          '<button type="button" class="btn secondary-btn" data-fmt="obj">Wavefront (.obj)</button>' +
          '<button type="button" class="btn secondary-btn" data-fmt="stl">STL (.stl)</button>' +
          '<button type="button" class="btn secondary-btn" data-fmt="png">PNG screenshot</button>' +
          '</div>',
        actions: [{ label: 'Cancel', cls: 'secondary-btn' }],
        onOpen: function () {
          const box = $('exportChoices');
          if (!box) return;
          box.addEventListener('click', function (e) {
            const b = e.target.closest('button[data-fmt]');
            if (!b) return;
            const fmt = b.getAttribute('data-fmt');
            if (fmt === 'png') {
              const url = scene.capturePNG();
              offerDownload('Screenshot ready', 'A PNG of the current view is ready to save on this device.', function () {
                downloadDataURL(url, 'view.png');
              });
              return;
            }
            Dlg.open({
              title: 'Exporting',
              text: 'Preparing scene.' + fmt + '…',
              dismissable: false,
              actions: []
            });
            scene.exportScene(fmt).then(function (blob) {
              offerDownload('Export ready', 'scene.' + fmt + ' is ready to save on this device.', function () {
                downloadBlob(blob, 'scene.' + fmt);
              });
            }).catch(function (err) {
              Dlg.message('Export failed', (err && err.message) || 'Could not export that format.');
            });
          });
        }
      });
    });
  }
}
