export function initClock(timeEl, dateEl, topBarEl) {
  function update() {
    const now = new Date();
    timeEl.textContent = now.toLocaleTimeString('en-US', {
      hour: 'numeric',
      minute: '2-digit',
      hour12: true
    });
    const day = now.getDate();
    const month = now.toLocaleDateString('en-US', { month: 'short' });
    const weekday = now.toLocaleDateString('en-US', { weekday: 'long' });
    dateEl.textContent = `${day} ${month}, ${weekday}`;
  }

  if (topBarEl) {
    const syncHeaderHeight = () => {
      document.documentElement.style.setProperty('--header-height', `${topBarEl.offsetHeight}px`);
    };
    syncHeaderHeight();
    if (typeof ResizeObserver === 'function') {
      new ResizeObserver(syncHeaderHeight).observe(topBarEl);
    } else {
      window.addEventListener('resize', syncHeaderHeight, { passive: true });
    }

    let stuck = false;

    const updateSticky = () => {
      const y = window.scrollY;
      if (!stuck && y > 36) {
        stuck = true;
        topBarEl.classList.add('is-stuck');
      } else if (stuck && y < 12) {
        stuck = false;
        topBarEl.classList.remove('is-stuck');
      }
    };

    window.addEventListener('scroll', updateSticky, { passive: true });
    updateSticky();
  }

  update();
  return setInterval(update, 15000);
}
