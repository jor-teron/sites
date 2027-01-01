import { isInstalled } from './bridge.js';
import { loadApps } from './storage.js';

export function renderGrid(gridEl, onLaunch) {
  const apps = loadApps();
  gridEl.innerHTML = '';

  apps.forEach((app) => {
    if (!app.enabled || !isInstalled(app.pkg)) return;

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'app-tile';
    btn.setAttribute('aria-label', app.name);
    btn.title = app.name;

    const icon = document.createElement('div');
    icon.className = 'app-icon';
    icon.textContent = app.icon || '📱';

    btn.appendChild(icon);
    btn.addEventListener('click', () => onLaunch(app));
    gridEl.appendChild(btn);
  });
}
