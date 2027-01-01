export function isInstalled(pkg) {
  if (!pkg) return true;
  if (window.AndroidBridge && typeof window.AndroidBridge.isAppInstalled === 'function') {
    try {
      return !!window.AndroidBridge.isAppInstalled(pkg);
    } catch (_) {
      return true;
    }
  }
  return true;
}

export function launchApp(app, showToast, handlers = {}) {
  if (app.phone) {
    if (window.AndroidBridge && typeof window.AndroidBridge.callContact === 'function') {
      window.AndroidBridge.callContact(app.phone);
    } else {
      window.location.href = `tel:${app.phone}`;
    }
    return;
  }
  if (app.action === 'exitLauncher') {
    exitLauncher(showToast);
    return;
  }
  if (app.action === 'openAdmin' && typeof handlers.openAdmin === 'function') {
    handlers.openAdmin();
    return;
  }
  if (app.url) {
    window.location.href = app.url;
    return;
  }
  if (window.AndroidBridge && typeof window.AndroidBridge.launchApp === 'function') {
    try {
      const ok = window.AndroidBridge.launchApp(app.pkg);
      if (ok === false) showToast(`${app.name} is not installed`);
    } catch (_) {
      showToast(`Could not open ${app.name}`);
    }
    return;
  }
  showToast(`Preview: launchApp("${app.pkg}")`);
}

export function exitLauncher(showToast) {
  if (window.AndroidBridge && typeof window.AndroidBridge.exitLauncher === 'function') {
    window.AndroidBridge.exitLauncher();
  } else {
    showToast('Preview: AndroidBridge.exitLauncher()');
  }
}
