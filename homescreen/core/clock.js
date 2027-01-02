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
    const stickY = 24;
    let stuck = false;

    const updateSticky = () => {
      if (!stuck) {
        const extraHeight = (dateEl.offsetHeight || 28) + 8 + 80;
        const maxScrollAfter =
          document.documentElement.scrollHeight - window.innerHeight - extraHeight;
        if (window.scrollY > stickY && maxScrollAfter > stickY) {
          stuck = true;
          topBarEl.classList.add('is-stuck');
        }
      } else if (window.scrollY <= stickY) {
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
