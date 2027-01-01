export function initClock(timeEl, dateEl) {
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
  update();
  return setInterval(update, 15000);
}
