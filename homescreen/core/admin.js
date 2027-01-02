import { renderAboutInfo } from './about.js';
import { isInstalled } from './bridge.js';
import { initContactForm } from './contacts.js';
import { initAppearanceControls } from './prefs.js';
import { loadApps, resetApps, saveApps, setPin } from './storage.js';

const AUTO_LOCK_MS = 5 * 60 * 1000;

function normalizeWebUrl(raw) {
  const val = raw.trim();
  if (!val) return '';
  if (val.startsWith('/') || val.startsWith('./') || val.startsWith('../')) return val;
  if (/^https?:\/\//i.test(val)) return val;
  if (/^(javascript|data|vbscript|file):/i.test(val)) return '';
  if (val.includes('/') && !val.split('/')[0].includes('.')) return val;
  return `https://${val}`;
}

/** Initialize the WebView Settings modal and admin actions. */
export function initAdmin({ elements, onAppsChange, showToast }) {
  const {
    settingsBtn,
    adminModal,
    adminAppList,
    addName,
    addPkg,
    addIcon,
    addAppBtn,
    webappName,
    webappUrl,
    webappIcon,
    addWebappBtn,
    contactName,
    contactPhone,
    contactPhoto,
    addContactBtn,
    faceUnlockBtn,
    refreshCacheBtn,
    newPinInput,
    savePinBtn,
    resetAppsBtn,
    adminOkBtn
  } = elements;

  let autoLockTimer = null;

  function clearAutoLock() {
    clearTimeout(autoLockTimer);
    autoLockTimer = null;
  }

  function closeAdmin() {
    adminModal.hidden = true;
    clearAutoLock();
  }

  function resetAutoLock() {
    if (adminModal.hidden) return;
    clearAutoLock();
    autoLockTimer = setTimeout(() => {
      closeAdmin();
      showToast('WebView Settings auto-locked');
    }, AUTO_LOCK_MS);
  }

  const appearance = initAppearanceControls(adminModal);
  const contacts = initContactForm({
    adminModal,
    contactName,
    contactPhone,
    contactPhoto,
    addContactBtn,
    onSave: () => {
      renderAdminList();
      onAppsChange();
    },
    showToast
  });

  function renderAdminList() {
    const apps = loadApps();
    adminAppList.innerHTML = '';

    apps.forEach((app, idx) => {
      const row = document.createElement('div');
      row.className = 'admin-app-row';

      const info = document.createElement('div');
      info.className = 'admin-app-info';

      const icon = document.createElement('span');
      icon.textContent = app.icon || '📱';

      const textWrap = document.createElement('div');
      const title = document.createElement('div');
      title.textContent = app.name || app.phone;
      const pkg = document.createElement('div');
      pkg.className = 'admin-app-pkg';
      const sub = app.pkg || app.phone || app.url || '';
      pkg.textContent = app.pkg && !isInstalled(app.pkg) ? `${sub} · Not detected` : sub;
      textWrap.appendChild(title);
      textWrap.appendChild(pkg);

      info.appendChild(icon);
      info.appendChild(textWrap);

      const actions = document.createElement('div');
      actions.className = 'admin-app-actions';

      if (app.phone) {
        const editBtn = document.createElement('button');
        editBtn.type = 'button';
        editBtn.className = 'btn btn-sm btn-secondary';
        editBtn.textContent = 'Edit';
        editBtn.addEventListener('click', () => contacts.startEdit(app));
        actions.appendChild(editBtn);
      }

      const toggle = document.createElement('button');
      toggle.type = 'button';
      toggle.className = 'toggle-switch';
      toggle.setAttribute('role', 'switch');
      toggle.setAttribute('aria-checked', String(Boolean(app.enabled)));
      toggle.setAttribute('aria-label', `Toggle ${app.name || app.phone}`);
      toggle.addEventListener('click', () => {
        apps[idx].enabled = !apps[idx].enabled;
        saveApps(apps);
        toggle.setAttribute('aria-checked', String(apps[idx].enabled));
        onAppsChange();
      });
      actions.appendChild(toggle);

      if (app.phone || String(app.id).startsWith('custom_') || String(app.id).startsWith('webapp_')) {
        const delBtn = document.createElement('button');
        delBtn.type = 'button';
        delBtn.className = 'btn btn-sm btn-danger';
        delBtn.textContent = '✕';
        delBtn.setAttribute('aria-label', `Remove ${app.name || app.phone}`);
        delBtn.addEventListener('click', () => {
          apps.splice(idx, 1);
          saveApps(apps);
          contacts.clearEditing(app.id);
          renderAdminList();
          onAppsChange();
        });
        actions.appendChild(delBtn);
      }

      row.appendChild(info);
      row.appendChild(actions);
      adminAppList.appendChild(row);
    });
  }

  function openAdmin() {
    adminModal.querySelectorAll('.settings-card').forEach((card) => {
      card.open = false;
    });
    renderAdminList();
    appearance.render();
    renderAboutInfo(adminModal);
    adminModal.hidden = false;
    resetAutoLock();
  }

  if (settingsBtn) {
    settingsBtn.addEventListener('click', openAdmin);
  }
  adminModal.addEventListener('click', resetAutoLock);
  adminModal.addEventListener('keydown', resetAutoLock);

  if (faceUnlockBtn) {
    let faceEnabled = false;
    faceUnlockBtn.addEventListener('click', () => {
      faceEnabled = !faceEnabled;
      faceUnlockBtn.setAttribute('aria-checked', String(faceEnabled));
      if (window.AndroidBridge && typeof window.AndroidBridge.setFaceUnlockEnabled === 'function') {
        window.AndroidBridge.setFaceUnlockEnabled(faceEnabled);
      } else {
        showToast(`Preview: Face Unlock ${faceEnabled ? 'enabled' : 'disabled'}`);
      }
    });
  }

  if (refreshCacheBtn) {
    refreshCacheBtn.addEventListener('click', async () => {
      try {
        if ('caches' in window) {
          const keys = await caches.keys();
          await Promise.all(keys.map((k) => caches.delete(k)));
        }
        if ('serviceWorker' in navigator) {
          const regs = await navigator.serviceWorker.getRegistrations();
          await Promise.all(regs.map((r) => r.unregister()));
        }
        if (window.AndroidBridge && typeof window.AndroidBridge.clearCache === 'function') {
          window.AndroidBridge.clearCache();
        }
      } catch (_) { /* ignore */ }
      window.location.replace(`${window.location.pathname}?v=${Date.now()}`);
    });
  }

  addAppBtn.addEventListener('click', () => {
    const name = addName.value.trim();
    const pkg = addPkg.value.trim();
    const icon = addIcon.value.trim() || '📱';
    if (!name || !pkg) {
      showToast('Enter app name and package');
      return;
    }
    const apps = loadApps();
    apps.push({ id: `custom_${Date.now()}`, name, pkg, icon, enabled: true });
    saveApps(apps);
    addName.value = '';
    addPkg.value = '';
    addIcon.value = '';
    renderAdminList();
    onAppsChange();
  });

  if (addWebappBtn) {
    addWebappBtn.addEventListener('click', () => {
      const name = webappName.value.trim();
      const url = normalizeWebUrl(webappUrl.value);
      const icon = webappIcon.value.trim() || '🌐';
      if (!name || !url) {
        showToast('Enter WebApp name and valid URL');
        return;
      }
      const apps = loadApps();
      apps.push({ id: `webapp_${Date.now()}`, name, url, icon, enabled: true });
      saveApps(apps);
      webappName.value = '';
      webappUrl.value = '';
      webappIcon.value = '';
      renderAdminList();
      onAppsChange();
    });
  }

  savePinBtn.addEventListener('click', () => {
    const val = newPinInput.value.trim();
    if (val.length < 4) {
      showToast('PIN must be at least 4 digits');
      return;
    }
    setPin(val);
    newPinInput.value = '';
    showToast('PIN updated');
  });

  resetAppsBtn.addEventListener('click', () => {
    resetApps();
    renderAdminList();
    onAppsChange();
    showToast('Reset to default apps');
  });

  adminOkBtn.addEventListener('click', closeAdmin);

  return { openAdmin };
}
