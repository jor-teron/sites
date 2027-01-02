const STORAGE_KEY = 'homescreen_emergency_v1';

const DEFAULTS = {
  emergencyNumber: '112',
  ice1Name: '',
  ice1Phone: '',
  ice2Name: '',
  ice2Phone: '',
  name: '',
  blood: '',
  allergies: '',
  notes: ''
};

const editBtn = document.getElementById('edit-btn');
const viewModeEl = document.getElementById('view-mode');
const editModeEl = document.getElementById('edit-mode');
const callListEl = document.getElementById('call-list');
const infoListEl = document.getElementById('info-list');

const fields = {
  emergencyNumber: document.getElementById('f-emergency'),
  ice1Name: document.getElementById('f-ice1-name'),
  ice1Phone: document.getElementById('f-ice1-phone'),
  ice2Name: document.getElementById('f-ice2-name'),
  ice2Phone: document.getElementById('f-ice2-phone'),
  name: document.getElementById('f-name'),
  blood: document.getElementById('f-blood'),
  allergies: document.getElementById('f-allergies'),
  notes: document.getElementById('f-notes')
};

let isEditing = false;

function loadData() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) return { ...DEFAULTS, ...JSON.parse(raw) };
  } catch (_) { /* ignore */ }
  return { ...DEFAULTS };
}

function saveData(data) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
  } catch (_) { /* ignore */ }
}

function placeCall(phone) {
  const clean = (phone || '').trim();
  if (!clean) return;
  if (window.AndroidBridge && typeof window.AndroidBridge.callContact === 'function') {
    window.AndroidBridge.callContact(clean);
  } else {
    window.location.href = `tel:${clean}`;
  }
}

function addCallButton(frag, label, phone, primary = false) {
  const clean = (phone || '').trim();
  if (!clean) return;
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = primary ? 'em-call-btn em-call-btn-primary' : 'em-call-btn';

  const nameSpan = document.createElement('span');
  nameSpan.className = 'em-call-name';
  nameSpan.textContent = label;

  const phoneSpan = document.createElement('span');
  phoneSpan.className = 'em-call-phone';
  phoneSpan.textContent = clean;

  btn.appendChild(nameSpan);
  btn.appendChild(phoneSpan);
  btn.addEventListener('click', () => placeCall(clean));
  frag.appendChild(btn);
}

function renderView() {
  const data = loadData();
  callListEl.innerHTML = '';
  infoListEl.innerHTML = '';

  const callFrag = document.createDocumentFragment();
  addCallButton(callFrag, 'Emergency Services', data.emergencyNumber || '112', true);
  addCallButton(callFrag, data.ice1Name.trim() || 'ICE Contact 1', data.ice1Phone);
  addCallButton(callFrag, data.ice2Name.trim() || 'ICE Contact 2', data.ice2Phone);
  callListEl.appendChild(callFrag);

  const infoItems = [
    ['Name', data.name],
    ['Blood Group', data.blood],
    ['Allergies', data.allergies],
    ['Medical Notes', data.notes]
  ].filter(([, val]) => (val || '').trim() !== '');

  if (!infoItems.length) {
    const hint = document.createElement('p');
    hint.className = 'em-empty-hint';
    hint.textContent = 'Tap Edit to add name, blood group, allergies, and ICE contacts.';
    infoListEl.appendChild(hint);
    return;
  }

  const infoFrag = document.createDocumentFragment();
  infoItems.forEach(([label, val]) => {
    const row = document.createElement('div');
    row.className = 'em-info-row';

    const labelEl = document.createElement('div');
    labelEl.className = 'em-info-label';
    labelEl.textContent = label;

    const valEl = document.createElement('div');
    valEl.className = 'em-info-val';
    valEl.textContent = val.trim();

    row.appendChild(labelEl);
    row.appendChild(valEl);
    infoFrag.appendChild(row);
  });
  infoListEl.appendChild(infoFrag);
}

function openEdit() {
  const data = loadData();
  Object.keys(fields).forEach((key) => {
    fields[key].value = data[key] || '';
  });
  isEditing = true;
  editBtn.textContent = 'Done';
  viewModeEl.hidden = true;
  editModeEl.hidden = false;
}

function closeEdit() {
  const next = {};
  Object.keys(fields).forEach((key) => {
    next[key] = fields[key].value.trim();
  });
  if (!next.emergencyNumber) next.emergencyNumber = DEFAULTS.emergencyNumber;
  saveData(next);
  isEditing = false;
  editBtn.textContent = 'Edit';
  editModeEl.hidden = true;
  viewModeEl.hidden = false;
  renderView();
}

editBtn.addEventListener('click', () => {
  if (isEditing) {
    closeEdit();
  } else {
    openEdit();
  }
});

renderView();
