const STORAGE_KEY = 'homescreen_emergency_v1';

const DEFAULTS = {
  emergencyNumber: '112',
  ambulanceNumber: '108',
  ice1Name: '',
  ice1Phone: '',
  ice2Name: '',
  ice2Phone: '',
  name: '',
  careOf: '',
  gender: '',
  dob: '',
  age: '',
  language: '',
  religion: '',
  diet: '',
  blood: '',
  allergies: '',
  meds: '',
  hospital: '',
  address: '',
  notes: ''
};

const editBtn = document.getElementById('edit-btn');
const viewModeEl = document.getElementById('view-mode');
const editModeEl = document.getElementById('edit-mode');
const callListEl = document.getElementById('call-list');
const infoListEl = document.getElementById('info-list');

const fields = {
  emergencyNumber: document.getElementById('f-emergency'),
  ambulanceNumber: document.getElementById('f-ambulance'),
  ice1Name: document.getElementById('f-ice1-name'),
  ice1Phone: document.getElementById('f-ice1-phone'),
  ice2Name: document.getElementById('f-ice2-name'),
  ice2Phone: document.getElementById('f-ice2-phone'),
  name: document.getElementById('f-name'),
  careOf: document.getElementById('f-care-of'),
  gender: document.getElementById('f-gender'),
  dob: document.getElementById('f-dob'),
  age: document.getElementById('f-age'),
  language: document.getElementById('f-language'),
  religion: document.getElementById('f-religion'),
  diet: document.getElementById('f-diet'),
  blood: document.getElementById('f-blood'),
  allergies: document.getElementById('f-allergies'),
  meds: document.getElementById('f-meds'),
  hospital: document.getElementById('f-hospital'),
  address: document.getElementById('f-address'),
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

function computeAgeDisplay(dobStr, manualAge) {
  const dob = (dobStr || '').trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(dob)) {
    const [y, m, d] = dob.split('-').map(Number);
    const now = new Date();
    let years = now.getFullYear() - y;
    const monthDiff = now.getMonth() + 1 - m;
    if (monthDiff < 0 || (monthDiff === 0 && now.getDate() < d)) {
      years -= 1;
    }
    if (years >= 0 && years <= 130) {
      return years === 1 ? '1 year' : `${years} years`;
    }
  }
  const fallback = (manualAge || '').trim();
  if (!fallback) return '';
  return /^\d+$/.test(fallback) ? (fallback === '1' ? '1 year' : `${fallback} years`) : fallback;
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
  addCallButton(callFrag, 'Emergency (India)', data.emergencyNumber || DEFAULTS.emergencyNumber, true);
  addCallButton(callFrag, 'Ambulance', data.ambulanceNumber);
  addCallButton(callFrag, data.ice1Name.trim() || 'ICE Contact 1', data.ice1Phone);
  addCallButton(callFrag, data.ice2Name.trim() || 'ICE Contact 2', data.ice2Phone);
  callListEl.appendChild(callFrag);

  const ageText = computeAgeDisplay(data.dob, data.age);
  const infoItems = [
    ['Name', data.name],
    ['Care of', data.careOf],
    ['Age', ageText],
    ['Gender', data.gender],
    ['Mother Tongue / Languages', data.language],
    ['Religion / Faith', data.religion],
    ['Dietary / Care Preferences', data.diet],
    ['Blood Group', data.blood],
    ['Allergies', data.allergies],
    ['Medications', data.meds],
    ['Preferred Hospital', data.hospital],
    ['Address', data.address],
    ['Medical Notes', data.notes]
  ].filter(([, val]) => (val || '').trim() !== '');

  if (!infoItems.length) {
    const hint = document.createElement('p');
    hint.className = 'em-empty-hint';
    hint.textContent = 'Tap Edit to add name, DOB, address, blood group, and ICE contacts.';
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
