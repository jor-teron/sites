(function () {
  'use strict';

  var STORAGE_APPS_KEY = 'homescreen_apps_v1';
  var STORAGE_PIN_KEY = 'homescreen_pin_v1';
  var DEFAULT_PIN = '1234';

  var DEFAULT_APPS = [
    { id: 'phone', name: 'Phone', pkg: 'com.google.android.dialer', icon: '📞', enabled: true },
    { id: 'contacts', name: 'Contacts', pkg: 'com.google.android.contacts', icon: '👤', enabled: true },
    { id: 'messages', name: 'Messages', pkg: 'com.google.android.apps.messaging', icon: '💬', enabled: true },
    { id: 'whatsapp', name: 'WhatsApp', pkg: 'com.whatsapp', icon: '📱', enabled: true },
    { id: 'camera', name: 'Camera', pkg: 'com.android.camera2', icon: '📷', enabled: true },
    { id: 'photos', name: 'Photos', pkg: 'com.google.android.apps.photos', icon: '🖼️', enabled: true }
  ];

  var gridEl = document.getElementById('app-grid');
  var timeEl = document.getElementById('clock-time');
  var dateEl = document.getElementById('clock-date');
  var toastEl = document.getElementById('toast');

  var adminBtn = document.getElementById('admin-btn');
  var pinModal = document.getElementById('pin-modal');
  var pinInput = document.getElementById('pin-input');
  var pinError = document.getElementById('pin-error');
  var pinCancel = document.getElementById('pin-cancel');
  var pinSubmit = document.getElementById('pin-submit');

  var adminModal = document.getElementById('admin-modal');
  var adminClose = document.getElementById('admin-close');
  var adminAppList = document.getElementById('admin-app-list');
  var addName = document.getElementById('add-name');
  var addPkg = document.getElementById('add-pkg');
  var addIcon = document.getElementById('add-icon');
  var addAppBtn = document.getElementById('add-app-btn');
  var newPinInput = document.getElementById('new-pin');
  var savePinBtn = document.getElementById('save-pin-btn');
  var resetAppsBtn = document.getElementById('reset-apps-btn');
  var exitLauncherBtn = document.getElementById('exit-launcher-btn');

  var toastTimer = null;

  function showToast(msg) {
    toastEl.textContent = msg;
    toastEl.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () {
      toastEl.hidden = true;
    }, 2600);
  }

  function loadApps() {
    try {
      var raw = localStorage.getItem(STORAGE_APPS_KEY);
      if (raw) {
        var parsed = JSON.parse(raw);
        if (Array.isArray(parsed) && parsed.length) return parsed;
      }
    } catch (_) { /* ignore */ }
    return DEFAULT_APPS.map(function (a) { return Object.assign({}, a); });
  }

  function saveApps(apps) {
    try {
      localStorage.setItem(STORAGE_APPS_KEY, JSON.stringify(apps));
    } catch (_) { /* ignore */ }
  }

  function getPin() {
    try {
      return localStorage.getItem(STORAGE_PIN_KEY) || DEFAULT_PIN;
    } catch (_) {
      return DEFAULT_PIN;
    }
  }

  function setPin(pin) {
    try {
      localStorage.setItem(STORAGE_PIN_KEY, pin);
    } catch (_) { /* ignore */ }
  }

  function isInstalled(pkg) {
    if (window.AndroidBridge && typeof window.AndroidBridge.isAppInstalled === 'function') {
      try {
        return !!window.AndroidBridge.isAppInstalled(pkg);
      } catch (_) {
        return true;
      }
    }
    return true;
  }

  function launchApp(app) {
    if (window.AndroidBridge && typeof window.AndroidBridge.launchApp === 'function') {
      try {
        var ok = window.AndroidBridge.launchApp(app.pkg);
        if (ok === false) showToast(app.name + ' is not installed');
      } catch (_) {
        showToast('Could not open ' + app.name);
      }
      return;
    }
    showToast('Preview: launchApp("' + app.pkg + '")');
  }

  function renderGrid() {
    var apps = loadApps();
    gridEl.innerHTML = '';
    apps.forEach(function (app) {
      if (!app.enabled || !isInstalled(app.pkg)) return;
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'app-tile';
      btn.setAttribute('aria-label', app.name);

      var icon = document.createElement('div');
      icon.className = 'app-icon';
      icon.textContent = app.icon || '📱';

      var name = document.createElement('div');
      name.className = 'app-name';
      name.textContent = app.name;

      btn.appendChild(icon);
      btn.appendChild(name);
      btn.addEventListener('click', function () { launchApp(app); });
      gridEl.appendChild(btn);
    });
  }

  function renderAdminList() {
    var apps = loadApps();
    adminAppList.innerHTML = '';
    apps.forEach(function (app, idx) {
      var row = document.createElement('div');
      row.className = 'admin-app-row';

      var info = document.createElement('div');
      info.className = 'admin-app-info';

      var icon = document.createElement('span');
      icon.textContent = app.icon || '📱';

      var textWrap = document.createElement('div');
      var title = document.createElement('div');
      title.textContent = app.name;
      var pkg = document.createElement('div');
      pkg.className = 'admin-app-pkg';
      pkg.textContent = app.pkg;
      textWrap.appendChild(title);
      textWrap.appendChild(pkg);

      info.appendChild(icon);
      info.appendChild(textWrap);

      var toggle = document.createElement('button');
      toggle.type = 'button';
      toggle.className = 'btn btn-sm ' + (app.enabled ? 'btn-primary' : 'btn-secondary');
      toggle.textContent = app.enabled ? 'Shown' : 'Hidden';
      toggle.addEventListener('click', function () {
        apps[idx].enabled = !apps[idx].enabled;
        saveApps(apps);
        renderAdminList();
        renderGrid();
      });

      row.appendChild(info);
      row.appendChild(toggle);
      adminAppList.appendChild(row);
    });
  }

  function updateClock() {
    var now = new Date();
    timeEl.textContent = now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    dateEl.textContent = now.toLocaleDateString([], { weekday: 'long', month: 'short', day: 'numeric' });
  }

  adminBtn.addEventListener('click', function () {
    pinInput.value = '';
    pinError.hidden = true;
    pinModal.hidden = false;
    pinInput.focus();
  });

  pinCancel.addEventListener('click', function () {
    pinModal.hidden = true;
  });

  function checkPin() {
    if (pinInput.value === getPin()) {
      pinModal.hidden = true;
      renderAdminList();
      adminModal.hidden = false;
    } else {
      pinError.hidden = false;
    }
  }

  pinSubmit.addEventListener('click', checkPin);
  pinInput.addEventListener('keydown', function (e) {
    if (e.key === 'Enter') checkPin();
  });

  adminClose.addEventListener('click', function () {
    adminModal.hidden = true;
  });

  addAppBtn.addEventListener('click', function () {
    var name = addName.value.trim();
    var pkg = addPkg.value.trim();
    var icon = addIcon.value.trim() || '📱';
    if (!name || !pkg) {
      showToast('Enter app name and package');
      return;
    }
    var apps = loadApps();
    apps.push({ id: 'custom_' + Date.now(), name: name, pkg: pkg, icon: icon, enabled: true });
    saveApps(apps);
    addName.value = '';
    addPkg.value = '';
    addIcon.value = '';
    renderAdminList();
    renderGrid();
  });

  savePinBtn.addEventListener('click', function () {
    var val = newPinInput.value.trim();
    if (val.length < 4) {
      showToast('PIN must be at least 4 digits');
      return;
    }
    setPin(val);
    newPinInput.value = '';
    showToast('PIN updated');
  });

  resetAppsBtn.addEventListener('click', function () {
    var fresh = DEFAULT_APPS.map(function (a) { return Object.assign({}, a); });
    saveApps(fresh);
    renderAdminList();
    renderGrid();
    showToast('Reset to default apps');
  });

  exitLauncherBtn.addEventListener('click', function () {
    if (window.AndroidBridge && typeof window.AndroidBridge.exitLauncher === 'function') {
      window.AndroidBridge.exitLauncher();
    } else {
      showToast('Preview: AndroidBridge.exitLauncher()');
    }
  });

  updateClock();
  setInterval(updateClock, 15000);
  renderGrid();
})();
