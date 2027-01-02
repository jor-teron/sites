export const STORAGE_APPS_KEY = 'homescreen_apps_v1';
export const STORAGE_PIN_KEY = 'homescreen_pin_v1';
export const STORAGE_PREFS_KEY = 'homescreen_prefs_v1';
export const DEFAULT_PIN = '1234';
export const DEFAULT_PREFS = { theme: 'cream', textSize: 'normal', columns: 2, showDate: true };

export const DEFAULT_APPS = [
  { id: 'tv', name: 'TV', url: '/sites/tv/', icon: '📺', enabled: true },
  { id: 'notepad', name: 'Notepad', url: 'apps/notepad/', icon: '📝', enabled: true },
  { id: 'camera-web', name: 'Camera', url: 'apps/camera/', icon: '📸', enabled: true },
  { id: 'photos-web', name: 'Photos', url: 'apps/photos/', icon: '🖼️', enabled: true },
  { id: 'flashlight-web', name: 'Flashlight', url: 'apps/flashlight/', icon: '🔦', enabled: true },
  { id: 'emergency-web', name: 'Emergency', url: 'apps/emergency/', icon: '🚑', enabled: true },
  { id: 'youtube', name: 'YouTube', pkg: 'com.google.android.youtube', icon: '▶️', enabled: true },
  { id: 'phone', name: 'Phone', pkg: 'com.google.android.dialer', icon: '📞', enabled: true },
  { id: 'contacts', name: 'Contacts', pkg: 'com.google.android.contacts', icon: '👤', enabled: true },
  { id: 'messages', name: 'Messages', pkg: 'com.google.android.apps.messaging', icon: '💬', enabled: true },
  { id: 'whatsapp', name: 'WhatsApp', pkg: 'com.whatsapp', icon: '📱', enabled: true },
  { id: 'camera', name: 'Camera', pkg: 'com.android.camera2', icon: '📷', enabled: true },
  { id: 'photos', name: 'Photos', pkg: 'com.google.android.apps.photos', icon: '🖼️', enabled: true },
  { id: 'launcher', name: 'Launcher', action: 'exitLauncher', icon: '🏠', enabled: true },
  { id: 'webview-settings', name: 'WebView Settings', action: 'openAdmin', icon: '⚙️', enabled: true }
];

export function loadApps() {
  try {
    const raw = localStorage.getItem(STORAGE_APPS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length) {
        let changed = false;
        const migrated = parsed.map((a) => {
          if (a && a.id === 'emergency-web' && a.icon === '🆘') {
            changed = true;
            return { ...a, icon: '🚑' };
          }
          return a;
        });
        const seen = new Set(migrated.map((a) => a && a.id));
        const missing = DEFAULT_APPS.filter((a) => !seen.has(a.id)).map((a) => ({ ...a }));
        if (missing.length || changed) {
          const merged = [...migrated, ...missing];
          saveApps(merged);
          return merged;
        }
        return migrated;
      }
    }
  } catch (_) { /* ignore */ }
  return DEFAULT_APPS.map((a) => ({ ...a }));
}

export function saveApps(apps) {
  try {
    localStorage.setItem(STORAGE_APPS_KEY, JSON.stringify(apps));
  } catch (_) { /* ignore */ }
}

export function resetApps() {
  const fresh = DEFAULT_APPS.map((a) => ({ ...a }));
  saveApps(fresh);
  return fresh;
}

export function getPin() {
  try {
    return localStorage.getItem(STORAGE_PIN_KEY) || DEFAULT_PIN;
  } catch (_) {
    return DEFAULT_PIN;
  }
}

export function setPin(pin) {
  try {
    localStorage.setItem(STORAGE_PIN_KEY, pin);
  } catch (_) { /* ignore */ }
}

export function loadPrefs() {
  try {
    const raw = localStorage.getItem(STORAGE_PREFS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      return {
        theme: ['cream', 'light', 'dark', 'contrast'].includes(parsed.theme)
          ? parsed.theme
          : DEFAULT_PREFS.theme,
        textSize: ['normal', 'large', 'xlarge'].includes(parsed.textSize)
          ? parsed.textSize
          : DEFAULT_PREFS.textSize,
        columns: parsed.columns === 3 ? 3 : 2,
        showDate: typeof parsed.showDate === 'boolean' ? parsed.showDate : DEFAULT_PREFS.showDate
      };
    }
  } catch (_) { /* ignore */ }
  return { ...DEFAULT_PREFS };
}

export function savePrefs(prefs) {
  try {
    localStorage.setItem(STORAGE_PREFS_KEY, JSON.stringify(prefs));
  } catch (_) { /* ignore */ }
}
