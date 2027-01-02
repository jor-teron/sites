import { isInstalled } from './bridge.js';
import { loadApps } from './storage.js';

function formatContactFallback(name, phone) {
  const trimmed = (name || '').trim();
  if (trimmed) {
    return trimmed
      .split(/\s+/)
      .slice(0, 2)
      .map((w) => w[0].toUpperCase())
      .join(' ');
  }
  const num = (phone || '').trim();
  if (num.length <= 3) return num;
  return `${num[0]}****${num.slice(-2)}`;
}

export function renderGrid(gridEl, onLaunch) {
  const apps = loadApps();
  gridEl.innerHTML = '';

  const spacer = document.createElement('div');
  spacer.className = 'app-grid-spacer';
  spacer.setAttribute('aria-hidden', 'true');
  gridEl.appendChild(spacer);

  apps.forEach((app) => {
    if (!app.enabled || !isInstalled(app.pkg)) return;

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'app-tile';
    btn.setAttribute('aria-label', app.name || app.phone || 'App');
    btn.title = app.name || app.phone || '';

    const icon = document.createElement('div');
    icon.className = 'app-icon';
    if (app.photo) {
      const img = document.createElement('img');
      img.src = app.photo;
      img.alt = app.name || app.phone || '';
      icon.appendChild(img);
    } else if (app.phone) {
      icon.classList.add('app-icon--text');
      icon.textContent = formatContactFallback(app.name, app.phone);
    } else {
      icon.textContent = app.icon || '📱';
    }

    btn.appendChild(icon);
    btn.addEventListener('click', () => onLaunch(app));
    gridEl.appendChild(btn);
  });
}
