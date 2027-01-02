import { loadPrefs, savePrefs } from './storage.js';

/** Apply saved appearance preferences to the document root. */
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

/** Wire Appearance controls inside the settings modal. */
export function initAppearanceControls(adminModal) {
  function render() {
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

  function updatePref(mutate) {
    const prefs = loadPrefs();
    mutate(prefs);
    savePrefs(prefs);
    applyPrefs(prefs);
    render();
  }

  function bindPrefButtons(selector, readValue, key) {
    adminModal.querySelectorAll(selector).forEach((btn) => {
      btn.addEventListener('click', () => {
        updatePref((prefs) => {
          prefs[key] = readValue(btn);
        });
      });
    });
  }

  bindPrefButtons('[data-pref-theme]', (b) => b.dataset.prefTheme, 'theme');
  bindPrefButtons('[data-pref-text-size]', (b) => b.dataset.prefTextSize, 'textSize');
  bindPrefButtons('[data-pref-columns]', (b) => Number(b.dataset.prefColumns), 'columns');

  const showDateBtn = adminModal.querySelector('#pref-show-date');
  if (showDateBtn) {
    showDateBtn.addEventListener('click', () => {
      updatePref((prefs) => {
        prefs.showDate = !prefs.showDate;
      });
    });
  }

  return { render };
}
