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

    const icon = document.createElement('div');
    icon.className = 'app-icon';
    icon.textContent = app.icon || '📱';

    const name = document.createElement('div');
    name.className = 'app-name';
    name.textContent = app.name;

    btn.appendChild(icon);
    btn.appendChild(name);
    btn.addEventListener('click', () => onLaunch(app));
    gridEl.appendChild(btn);
  });
}
