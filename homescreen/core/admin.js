import { loadApps, loadPrefs, resetApps, saveApps, savePrefs, setPin } from './storage.js';

const AUTO_LOCK_MS = 5 * 60 * 1000;

export function applyPrefs(prefs) {
  const root = document.documentElement;
  if (prefs.theme && prefs.theme !== 'cream') {
    root.dataset.theme = prefs.theme;
  } else {
    delete root.dataset.theme;
  }
  if (prefs.textSize && prefs.textSize !== 'normal') {
    root.dataset.textSize = prefs.textSize;
  } else {
    delete root.dataset.textSize;
  }
  if (prefs.columns === 3) {
    root.dataset.columns = '3';
  } else {
    delete root.dataset.columns;
  }
  if (prefs.showDate === false) {
    root.dataset.hideDate = 'true';
  } else {
    delete root.dataset.hideDate;
  }
}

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
  let editingContactId = null;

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

  function renderAboutInfo() {
    const aboutEl = adminModal.querySelector('#about-info');
    if (!aboutEl) return;

    const hasBridge = Boolean(window.AndroidBridge);
    const rows = [
      ['App', 'Hub OS Home Screen (v1)'],
      ['Bridge', hasBridge ? 'Connected' : 'Browser Preview'],
      ['Network', navigator.onLine ? 'Online' : 'Offline'],
      ['Offline Cache', 'serviceWorker' in navigator ? 'Checking...' : 'Not supported']
    ];

    aboutEl.innerHTML = '';
    const valueEls = {};
    rows.forEach(([label, value]) => {
      const row = document.createElement('div');
      row.className = 'about-row';

      const labelEl = document.createElement('span');
      labelEl.className = 'about-label';
      labelEl.textContent = label;

      const valEl = document.createElement('span');
      valEl.className = 'about-value';
      valEl.textContent = value;
      valueEls[label] = valEl;

      row.appendChild(labelEl);
      row.appendChild(valEl);
      aboutEl.appendChild(row);
    });

    if ('serviceWorker' in navigator) {
      navigator.serviceWorker
        .getRegistrations()
        .then((regs) => {
          valueEls['Offline Cache'].textContent = regs.length > 0 ? 'Active' : 'Not registered';
        })
        .catch(() => {
          valueEls['Offline Cache'].textContent = 'Unavailable';
        });
    }
  }

  function renderAppearanceControls() {
    const prefs = loadPrefs();
    adminModal.querySelectorAll('[data-pref-theme]').forEach((btn) => {
      const active = btn.dataset.prefTheme === prefs.theme;
      btn.className = `btn ${active ? 'btn-primary' : 'btn-secondary'}`;
    });
    adminModal.querySelectorAll('[data-pref-text-size]').forEach((btn) => {
      const active = btn.dataset.prefTextSize === prefs.textSize;
      btn.className = `btn ${active ? 'btn-primary' : 'btn-secondary'}`;
    });
    adminModal.querySelectorAll('[data-pref-columns]').forEach((btn) => {
      const active = Number(btn.dataset.prefColumns) === prefs.columns;
      btn.className = `btn ${active ? 'btn-primary' : 'btn-secondary'}`;
    });
    const dateBtn = adminModal.querySelector('#pref-show-date');
    if (dateBtn) {
      dateBtn.textContent = `Clock Date: ${prefs.showDate ? 'Shown' : 'Hidden'}`;
      dateBtn.className = `btn ${prefs.showDate ? 'btn-primary' : 'btn-secondary'}`;
    }
  }

  function openAdmin() {
    adminModal.querySelectorAll('.settings-card').forEach((card) => {
      card.open = false;
    });
    renderAdminList();
    renderAppearanceControls();
    renderAboutInfo();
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

      const actions = document.createElement('div');
      actions.className = 'admin-app-actions';

      if (app.phone) {
        const editBtn = document.createElement('button');
        editBtn.type = 'button';
        editBtn.className = 'btn btn-sm btn-secondary';
        editBtn.textContent = 'Edit';
        editBtn.addEventListener('click', () => {
          editingContactId = app.id;
          contactName.value = app.name || '';
          contactPhone.value = app.phone || '';
          contactPhoto.value = '';
          addContactBtn.textContent = 'Save Contact';
          const pinCard = adminModal.querySelector('#pin-contact-card');
          if (pinCard) {
            pinCard.open = true;
            pinCard.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
          }
          contactName.focus();
        });
        actions.appendChild(editBtn);
      }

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
      actions.appendChild(toggle);

      if (app.phone || String(app.id).startsWith('custom_')) {
        const delBtn = document.createElement('button');
        delBtn.type = 'button';
        delBtn.className = 'btn btn-sm btn-danger';
        delBtn.textContent = '✕';
        delBtn.setAttribute('aria-label', `Remove ${app.name || app.phone}`);
        delBtn.addEventListener('click', () => {
          apps.splice(idx, 1);
          saveApps(apps);
          if (editingContactId === app.id) {
            editingContactId = null;
            addContactBtn.textContent = 'Pin Contact';
          }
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

  if (settingsBtn) {
    settingsBtn.addEventListener('click', openAdmin);
  }
  adminModal.addEventListener('click', resetAutoLock);
  adminModal.addEventListener('keydown', resetAutoLock);

  adminModal.querySelectorAll('[data-pref-theme]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const prefs = loadPrefs();
      prefs.theme = btn.dataset.prefTheme;
      savePrefs(prefs);
      applyPrefs(prefs);
      renderAppearanceControls();
    });
  });

  adminModal.querySelectorAll('[data-pref-text-size]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const prefs = loadPrefs();
      prefs.textSize = btn.dataset.prefTextSize;
      savePrefs(prefs);
      applyPrefs(prefs);
      renderAppearanceControls();
    });
  });

  adminModal.querySelectorAll('[data-pref-columns]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const prefs = loadPrefs();
      prefs.columns = Number(btn.dataset.prefColumns);
      savePrefs(prefs);
      applyPrefs(prefs);
      renderAppearanceControls();
    });
  });

  const prefShowDateBtn = adminModal.querySelector('#pref-show-date');
  if (prefShowDateBtn) {
    prefShowDateBtn.addEventListener('click', () => {
      const prefs = loadPrefs();
      prefs.showDate = !prefs.showDate;
      savePrefs(prefs);
      applyPrefs(prefs);
      renderAppearanceControls();
    });
  }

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

  if (addContactBtn) {
    addContactBtn.addEventListener('click', async () => {
      const name = contactName.value.trim();
      const phone = contactPhone.value.trim();
      const file = contactPhoto.files && contactPhoto.files[0];
      if (!phone) {
        showToast('Enter contact phone number');
        return;
      }
      let photo = '';
      if (file) {
        try {
          photo = await resizePhoto(file, 256);
        } catch (_) {
          showToast('Could not read photo');
          return;
        }
      }
      const apps = loadApps();
      if (editingContactId) {
        const target = apps.find((a) => a.id === editingContactId);
        if (target) {
          target.name = name;
          target.phone = phone;
          if (photo) target.photo = photo;
        }
        editingContactId = null;
        addContactBtn.textContent = 'Pin Contact';
      } else {
        apps.push({
          id: `contact_${Date.now()}`,
          name,
          phone,
          photo,
          icon: '👤',
          enabled: true
        });
      }
      saveApps(apps);
      contactName.value = '';
      contactPhone.value = '';
      contactPhoto.value = '';
      renderAdminList();
      onAppsChange();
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

function resizePhoto(file, size) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    const url = URL.createObjectURL(file);
    img.onload = () => {
      URL.revokeObjectURL(url);
      const canvas = document.createElement('canvas');
      canvas.width = size;
      canvas.height = size;
      const ctx = canvas.getContext('2d');
      const min = Math.min(img.width, img.height);
      const sx = (img.width - min) / 2;
      const sy = (img.height - min) / 2;
      ctx.drawImage(img, sx, sy, min, min, 0, 0, size, size);
      resolve(canvas.toDataURL('image/jpeg', 0.82));
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('Image load failed'));
    };
    img.src = url;
  });
}
