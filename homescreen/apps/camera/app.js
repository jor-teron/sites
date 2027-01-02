const DB_NAME = 'homescreen_camera_v1';
const STORE_NAME = 'photos';

const viewfinder = document.getElementById('viewfinder');
const flashEl = document.getElementById('flash');
const homeLink = document.getElementById('home-link');
const fallbackEl = document.getElementById('camera-fallback');
const fallbackMsg = document.getElementById('fallback-msg');
const retryBtn = document.getElementById('retry-btn');
const nativeCapture = document.getElementById('native-capture');
const thumbBtn = document.getElementById('thumb-btn');
const thumbImg = document.getElementById('thumb-img');
const shutterBtn = document.getElementById('shutter-btn');
const flipBtn = document.getElementById('flip-btn');
const previewModal = document.getElementById('preview-modal');
const closePreviewBtn = document.getElementById('close-preview-btn');
const savePhotoBtn = document.getElementById('save-photo-btn');
const deletePhotoBtn = document.getElementById('delete-photo-btn');
const previewImg = document.getElementById('preview-img');

let stream = null;
let facingMode = 'environment';
let latestPhoto = null;
let thumbUrl = '';
let previewUrl = '';
let deleteArmed = false;
let deleteTimer = null;

function openDb() {
  return new Promise((resolve, reject) => {
    if (!('indexedDB' in window)) {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function savePhotoRecord(blob) {
  const record = { id: `photo_${Date.now()}`, createdAt: Date.now(), blob };
  try {
    const db = await openDb();
    await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put(record);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch (_) { /* ignore storage errors */ }
  return record;
}

async function loadLatestPhoto() {
  try {
    const db = await openDb();
    const record = await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).getAll();
      req.onsuccess = () => {
        const items = req.result || [];
        items.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
        resolve(items[0] || null);
      };
      req.onerror = () => reject(req.error);
    });
    db.close();
    return record;
  } catch (_) {
    return null;
  }
}

async function deletePhotoRecord(id) {
  try {
    const db = await openDb();
    await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch (_) { /* ignore */ }
}

function setThumbnail(record) {
  latestPhoto = record;
  if (thumbUrl) {
    URL.revokeObjectURL(thumbUrl);
    thumbUrl = '';
  }
  if (record && record.blob) {
    thumbUrl = URL.createObjectURL(record.blob);
    thumbImg.src = thumbUrl;
    thumbImg.hidden = false;
    thumbBtn.disabled = false;
  } else {
    thumbImg.removeAttribute('src');
    thumbImg.hidden = true;
    thumbBtn.disabled = true;
  }
}

function stopStream() {
  if (!stream) return;
  stream.getTracks().forEach((track) => track.stop());
  stream = null;
  viewfinder.srcObject = null;
}

async function startCamera() {
  stopStream();
  fallbackEl.hidden = true;
  shutterBtn.disabled = true;

  if (!navigator.mediaDevices || typeof navigator.mediaDevices.getUserMedia !== 'function') {
    fallbackMsg.textContent = 'Live camera is unavailable here. Use Device Camera instead.';
    fallbackEl.hidden = false;
    return;
  }

  try {
    stream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: { ideal: facingMode } },
      audio: false
    });
    viewfinder.srcObject = stream;
    viewfinder.classList.toggle('is-mirrored', facingMode === 'user');
    await viewfinder.play().catch(() => {});
    shutterBtn.disabled = false;
  } catch (_) {
    fallbackMsg.textContent = 'Could not access the camera. Allow camera permission or use Device Camera.';
    fallbackEl.hidden = false;
  }
}

function triggerFlash() {
  flashEl.classList.add('is-active');
  requestAnimationFrame(() => {
    requestAnimationFrame(() => {
      flashEl.classList.remove('is-active');
    });
  });
}

function capturePhoto() {
  if (!stream || !viewfinder.videoWidth || !viewfinder.videoHeight) return;

  const canvas = document.createElement('canvas');
  canvas.width = viewfinder.videoWidth;
  canvas.height = viewfinder.videoHeight;
  const ctx = canvas.getContext('2d');
  if (facingMode === 'user') {
    ctx.translate(canvas.width, 0);
    ctx.scale(-1, 1);
  }
  ctx.drawImage(viewfinder, 0, 0, canvas.width, canvas.height);

  triggerFlash();
  canvas.toBlob(async (blob) => {
    if (!blob) return;
    const record = await savePhotoRecord(blob);
    setThumbnail(record);
  }, 'image/jpeg', 0.92);
}

function resetDeleteState() {
  deleteArmed = false;
  clearTimeout(deleteTimer);
  deletePhotoBtn.textContent = 'Delete';
}

function openPreview() {
  if (!latestPhoto || !latestPhoto.blob) return;
  resetDeleteState();
  if (previewUrl) URL.revokeObjectURL(previewUrl);
  previewUrl = URL.createObjectURL(latestPhoto.blob);
  previewImg.src = previewUrl;
  savePhotoBtn.href = previewUrl;
  savePhotoBtn.download = `photo-${latestPhoto.createdAt}.jpg`;
  previewModal.hidden = false;
}

function closePreview() {
  resetDeleteState();
  previewModal.hidden = true;
  previewImg.removeAttribute('src');
  if (previewUrl) {
    URL.revokeObjectURL(previewUrl);
    previewUrl = '';
  }
}

shutterBtn.addEventListener('click', capturePhoto);

flipBtn.addEventListener('click', () => {
  facingMode = facingMode === 'environment' ? 'user' : 'environment';
  startCamera();
});

retryBtn.addEventListener('click', startCamera);

nativeCapture.addEventListener('change', async () => {
  const file = nativeCapture.files && nativeCapture.files[0];
  nativeCapture.value = '';
  if (!file) return;
  const record = await savePhotoRecord(file);
  setThumbnail(record);
  openPreview();
});

thumbBtn.addEventListener('click', openPreview);
closePreviewBtn.addEventListener('click', closePreview);

deletePhotoBtn.addEventListener('click', async () => {
  if (!latestPhoto) return;
  if (!deleteArmed) {
    deleteArmed = true;
    deletePhotoBtn.textContent = 'Tap to delete';
    clearTimeout(deleteTimer);
    deleteTimer = setTimeout(resetDeleteState, 3000);
    return;
  }
  await deletePhotoRecord(latestPhoto.id);
  closePreview();
  setThumbnail(await loadLatestPhoto());
});

homeLink.addEventListener('click', stopStream);
window.addEventListener('pagehide', stopStream);
document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    stopStream();
  } else if (previewModal.hidden) {
    startCamera();
  }
});

loadLatestPhoto().then(setThumbnail);
startCamera();
