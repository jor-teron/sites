const homeLink = document.getElementById('home-link');
const toneBtn = document.getElementById('tone-btn');
const toggleBtn = document.getElementById('toggle-btn');
const powerLabel = document.getElementById('power-label');
const statusText = document.getElementById('status-text');

let isOn = false;
let isWarm = false;
let stream = null;
let torchTrack = null;

function stopTorch() {
  if (torchTrack) {
    try {
      torchTrack.applyConstraints({ advanced: [{ torch: false }] }).catch(() => {});
    } catch (_) { /* ignore */ }
    torchTrack = null;
  }
  if (stream) {
    stream.getTracks().forEach((track) => track.stop());
    stream = null;
  }
}

function updateToneUi() {
  document.body.classList.toggle('is-warm', isWarm);
  toneBtn.textContent = isWarm ? 'White' : 'Warm';
}

function setUiOff() {
  isOn = false;
  document.body.classList.remove('is-screen-on', 'is-warm');
  toneBtn.hidden = true;
  toggleBtn.setAttribute('aria-pressed', 'false');
  toggleBtn.setAttribute('aria-label', 'Turn Flashlight On');
  powerLabel.textContent = 'OFF';
  statusText.textContent = 'Tap to turn on';
}

function setScreenLightOn() {
  document.body.classList.add('is-screen-on');
  updateToneUi();
  toneBtn.hidden = false;
  statusText.textContent = 'Screen light on';
}

async function turnOn() {
  isOn = true;
  toggleBtn.setAttribute('aria-pressed', 'true');
  toggleBtn.setAttribute('aria-label', 'Turn Flashlight Off');
  powerLabel.textContent = 'ON';
  statusText.textContent = 'Starting...';

  if (navigator.mediaDevices && typeof navigator.mediaDevices.getUserMedia === 'function') {
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: 'environment' } },
        audio: false
      });
      if (!isOn) {
        stopTorch();
        return;
      }
      const track = stream.getVideoTracks()[0];
      const caps = track && typeof track.getCapabilities === 'function' ? track.getCapabilities() : {};
      if (track && caps.torch) {
        await track.applyConstraints({ advanced: [{ torch: true }] });
        torchTrack = track;
        statusText.textContent = 'Torch on';
        return;
      }
      stopTorch();
    } catch (_) {
      stopTorch();
    }
  }

  if (isOn) {
    setScreenLightOn();
  }
}

function turnOff() {
  stopTorch();
  setUiOff();
}

toggleBtn.addEventListener('click', () => {
  if (isOn) {
    turnOff();
  } else {
    turnOn();
  }
});

toneBtn.addEventListener('click', () => {
  isWarm = !isWarm;
  updateToneUi();
});

homeLink.addEventListener('click', turnOff);
window.addEventListener('pagehide', turnOff);
document.addEventListener('visibilitychange', () => {
  if (document.hidden && isOn) {
    turnOff();
  }
});
