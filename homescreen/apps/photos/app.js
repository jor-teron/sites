const DB_NAME = 'homescreen_camera_v1';
const STORE_NAME = 'photos';

const photoGridEl = document.getElementById('photo-grid');
const emptyStateEl = document.getElementById('empty-state');
const importInput = document.getElementById('import-input');
const emptyImportInput = document.getElementById('empty-import-input');
const previewModal = document.getElementById('preview-modal');
const closePreviewBtn = document.getElementById('close-preview-btn');
const savePhotoBtn = document.getElementById('save-photo-btn');
const deletePhotoBtn = document.getElementById('delete-photo-btn');
const previewImg = document.getElementById('preview-img');

let thumbUrls = [];
let previewUrl = '';
let activePhoto = null;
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

async function getAllPhotos() {
  try {
    const db = await openDb();
    const items = await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).getAll();
      req.onsuccess = () => resolve(req.result || []);
      req.onerror = () => reject(req.error);
    });
    db.close();
    return items.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
  } catch (_) {
    return [];
  }
}

async function saveFiles(files) {
  if (!files || !files.length) return;
  try {
    const db = await openDb();
    const base = Date.now();
    await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      Array.from(files).forEach((file, idx) => {
        store.put({
          id: `photo_${base}_${idx}`,
          createdAt: base + idx,
          blob: file
        });
      });
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch (_) { /* ignore */ }
}

async function deletePhoto(id) {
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

function revokeThumbs() {
  thumbUrls.forEach((url) => URL.revokeObjectURL(url));
  thumbUrls = [];
}

function resetDeleteState() {
  deleteArmed = false;
  clearTimeout(deleteTimer);
  deletePhotoBtn.textContent = 'Delete';
}

function openPreview(photo) {
  if (!photo || !photo.blob) return;
  activePhoto = photo;
  resetDeleteState();
  if (previewUrl) URL.revokeObjectURL(previewUrl);
  previewUrl = URL.createObjectURL(photo.blob);
  previewImg.src = previewUrl;
  savePhotoBtn.href = previewUrl;
  savePhotoBtn.download = `photo-${photo.createdAt || Date.now()}.jpg`;
  previewModal.hidden = false;
}

function closePreview() {
  resetDeleteState();
  activePhoto = null;
  previewModal.hidden = true;
  previewImg.removeAttribute('src');
  if (previewUrl) {
    URL.revokeObjectURL(previewUrl);
    previewUrl = '';
  }
}

async function renderGrid() {
  revokeThumbs();
  photoGridEl.innerHTML = '';
  const photos = await getAllPhotos();
  emptyStateEl.hidden = photos.length > 0;

  const frag = document.createDocumentFragment();
  photos.forEach((photo) => {
    if (!photo.blob) return;
    const url = URL.createObjectURL(photo.blob);
    thumbUrls.push(url);

    const tile = document.createElement('button');
    tile.type = 'button';
    tile.className = 'ph-tile';
    tile.setAttribute('aria-label', 'View photo');

    const img = document.createElement('img');
    img.src = url;
    img.alt = 'Saved photo';
    img.decoding = 'async';

    tile.appendChild(img);
    tile.addEventListener('click', () => openPreview(photo));
    frag.appendChild(tile);
  });
  photoGridEl.appendChild(frag);
}

async function handleImport(inputEl) {
  const files = inputEl.files;
  if (files && files.length) {
    await saveFiles(files);
    inputEl.value = '';
    renderGrid();
  }
}

importInput.addEventListener('change', () => handleImport(importInput));
emptyImportInput.addEventListener('change', () => handleImport(emptyImportInput));
closePreviewBtn.addEventListener('click', closePreview);

deletePhotoBtn.addEventListener('click', async () => {
  if (!activePhoto) return;
  if (!deleteArmed) {
    deleteArmed = true;
    deletePhotoBtn.textContent = 'Tap to delete';
    clearTimeout(deleteTimer);
    deleteTimer = setTimeout(resetDeleteState, 3000);
    return;
  }
  const id = activePhoto.id;
  closePreview();
  await deletePhoto(id);
  renderGrid();
});

window.addEventListener('pagehide', revokeThumbs);

renderGrid();
