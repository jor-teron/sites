import { loadApps, saveApps } from './storage.js';

function resizePhoto(file, size) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    const url = URL.createObjectURL(file);
    img.onload = () => {
      URL.revokeObjectURL(url);
      const canvas = document.createElement('canvas');
      canvas.width = size;
      canvas.height = size;
      const ctx = canvas.getContext('2d');
      const min = Math.min(img.width, img.height);
      const sx = (img.width - min) / 2;
      const sy = (img.height - min) / 2;
      ctx.drawImage(img, sx, sy, min, min, 0, 0, size, size);
      resolve(canvas.toDataURL('image/jpeg', 0.82));
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('Image load failed'));
    };
    img.src = url;
  });
}

/** Manage pinning and editing contacts in the settings modal. */
export function initContactForm({
  adminModal,
  contactName,
  contactPhone,
  contactPhoto,
  addContactBtn,
  onSave,
  showToast
}) {
  let editingContactId = null;

  function clearEditing(contactId) {
    if (editingContactId !== contactId) return;
    editingContactId = null;
    if (addContactBtn) addContactBtn.textContent = 'Pin Contact';
  }

  function startEdit(app) {
    editingContactId = app.id;
    contactName.value = app.name || '';
    contactPhone.value = app.phone || '';
    contactPhoto.value = '';
    addContactBtn.textContent = 'Save Contact';
    const pinCard = adminModal.querySelector('#pin-contact-card');
    if (pinCard) {
      pinCard.open = true;
      pinCard.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
    contactName.focus();
  }

  if (addContactBtn) {
    addContactBtn.addEventListener('click', async () => {
      const name = contactName.value.trim();
      const phone = contactPhone.value.trim();
      const file = contactPhoto.files && contactPhoto.files[0];
      if (!phone) {
        showToast('Enter contact phone number');
        return;
      }

      let photo = '';
      if (file) {
        try {
          photo = await resizePhoto(file, 256);
        } catch (_) {
          showToast('Could not read photo');
          return;
        }
      }

      const apps = loadApps();
      if (editingContactId) {
        const target = apps.find((a) => a.id === editingContactId);
        if (target) {
          target.name = name;
          target.phone = phone;
          if (photo) target.photo = photo;
        }
        editingContactId = null;
        addContactBtn.textContent = 'Pin Contact';
      } else {
        apps.push({
          id: `contact_${Date.now()}`,
          name,
          phone,
          photo,
          icon: '👤',
          enabled: true
        });
      }

      saveApps(apps);
      contactName.value = '';
      contactPhone.value = '';
      contactPhoto.value = '';
      onSave();
    });
  }

  return { startEdit, clearEditing };
}
