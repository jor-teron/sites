/** Render live environment details inside the About card. */
export function renderAboutInfo(adminModal) {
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
