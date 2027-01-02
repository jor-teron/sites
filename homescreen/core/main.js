import { launchApp } from './bridge.js';
import { initClock } from './clock.js';
import { renderGrid } from './grid.js';
import { createToast } from './toast.js';

const gridEl = document.getElementById('app-grid');
const showToast = createToast(document.getElementById('toast'));

let adminPromise = null;

function getAdmin() {
  if (!adminPromise) {
    adminPromise = import('./admin.js').then(({ initAdmin }) =>
      initAdmin({
        elements: {
          settingsBtn: null,
          adminModal: document.getElementById('admin-modal'),
          adminAppList: document.getElementById('admin-app-list'),
          addName: document.getElementById('add-name'),
          addPkg: document.getElementById('add-pkg'),
          addIcon: document.getElementById('add-icon'),
          addAppBtn: document.getElementById('add-app-btn'),
          webappName: document.getElementById('webapp-name'),
          webappUrl: document.getElementById('webapp-url'),
          webappIcon: document.getElementById('webapp-icon'),
          addWebappBtn: document.getElementById('add-webapp-btn'),
          contactName: document.getElementById('contact-name'),
          contactPhone: document.getElementById('contact-phone'),
          contactPhoto: document.getElementById('contact-photo'),
          addContactBtn: document.getElementById('add-contact-btn'),
          faceUnlockBtn: document.getElementById('face-unlock-btn'),
          refreshCacheBtn: document.getElementById('refresh-cache-btn'),
          newPinInput: document.getElementById('new-pin'),
          savePinBtn: document.getElementById('save-pin-btn'),
          resetAppsBtn: document.getElementById('reset-apps-btn'),
          adminOkBtn: document.getElementById('admin-ok-btn')
        },
        onAppsChange: refreshGrid,
        showToast
      })
    );
  }
  return adminPromise;
}

async function openAdmin() {
  const admin = await getAdmin();
  admin.openAdmin();
}

const settingsBtn = document.getElementById('settings-btn');
if (settingsBtn) {
  settingsBtn.addEventListener('click', openAdmin);
}

function refreshGrid() {
  renderGrid(gridEl, (app) => launchApp(app, showToast, { openAdmin }));
}

initClock(
  document.getElementById('clock-time'),
  document.getElementById('clock-date'),
  document.querySelector('.top-bar')
);

if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('./sw.js').catch(() => {});
}

refreshGrid();
