import { loadApps, resetApps, saveApps, setPin } from './storage.js';

const AUTO_LOCK_MS = 5 * 60 * 1000;

export function initAdmin({ elements, onAppsChange, showToast }) {
  const {
    settingsBtn,
    pinModal,
    pinInput,
    pinError,
    pinCancel,
    pinSubmit,
    adminModal,
    adminAppList,
    addName,
    addPkg,
    addIcon,
    addAppBtn,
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

  function openAdmin() {
    renderAdminList();
    adminModal.hidden = false;
    resetAutoLock();
  }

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
      title.textContent = app.name;
      const pkg = document.createElement('div');
      pkg.className = 'admin-app-pkg';
      pkg.textContent = app.pkg;
      textWrap.appendChild(title);
      textWrap.appendChild(pkg);

      info.appendChild(icon);
      info.appendChild(textWrap);

      const toggle = document.createElement('button');
      toggle.type = 'button';
      toggle.className = `btn btn-sm ${app.enabled ? 'btn-primary' : 'btn-secondary'}`;
      toggle.textContent = app.enabled ? 'Shown' : 'Hidden';
      toggle.addEventListener('click', () => {
        apps[idx].enabled = !apps[idx].enabled;
        saveApps(apps);
        renderAdminList();
        onAppsChange();
      });

      row.appendChild(info);
      row.appendChild(toggle);
      adminAppList.appendChild(row);
    });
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
      faceUnlockBtn.textContent = `Face Unlock: ${faceEnabled ? 'On' : 'Off'}`;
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
