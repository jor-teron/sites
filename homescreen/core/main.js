import { initAdmin } from './admin.js';
import { launchApp } from './bridge.js';
import { initClock } from './clock.js';
import { renderGrid } from './grid.js';
import { createToast } from './toast.js';

const gridEl = document.getElementById('app-grid');
const showToast = createToast(document.getElementById('toast'));

function refreshGrid() {
  renderGrid(gridEl, (app) => launchApp(app, showToast));
}

initClock(
  document.getElementById('clock-time'),
  document.getElementById('clock-date')
);

initAdmin({
  elements: {
    adminBtn: document.getElementById('admin-btn'),
    pinModal: document.getElementById('pin-modal'),
    pinInput: document.getElementById('pin-input'),
    pinError: document.getElementById('pin-error'),
    pinCancel: document.getElementById('pin-cancel'),
    pinSubmit: document.getElementById('pin-submit'),
    adminModal: document.getElementById('admin-modal'),
    adminClose: document.getElementById('admin-close'),
    adminAppList: document.getElementById('admin-app-list'),
    addName: document.getElementById('add-name'),
    addPkg: document.getElementById('add-pkg'),
    addIcon: document.getElementById('add-icon'),
    addAppBtn: document.getElementById('add-app-btn'),
    newPinInput: document.getElementById('new-pin'),
    savePinBtn: document.getElementById('save-pin-btn'),
    resetAppsBtn: document.getElementById('reset-apps-btn'),
    exitLauncherBtn: document.getElementById('exit-launcher-btn')
  },
  onAppsChange: refreshGrid,
  showToast
});

refreshGrid();
