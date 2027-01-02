const STORAGE_NOTES_KEY = 'homescreen_notepad_v1';

const listView = document.getElementById('list-view');
const editorView = document.getElementById('editor-view');
const notesListEl = document.getElementById('notes-list');
const emptyStateEl = document.getElementById('empty-state');
const newNoteBtn = document.getElementById('new-note-btn');
const emptyNewBtn = document.getElementById('empty-new-btn');
const backListBtn = document.getElementById('back-list-btn');
const deleteNoteBtn = document.getElementById('delete-note-btn');
const deleteConfirmEl = document.getElementById('delete-confirm');
const cancelDeleteBtn = document.getElementById('cancel-delete-btn');
const confirmDeleteBtn = document.getElementById('confirm-delete-btn');
const noteTitleInput = document.getElementById('note-title');
const noteBodyInput = document.getElementById('note-body');
const saveStatusEl = document.getElementById('save-status');

let notes = loadNotes();
let activeNoteId = null;
let saveTimer = null;

function loadNotes() {
  try {
    const raw = localStorage.getItem(STORAGE_NOTES_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed;
    }
  } catch (_) { /* ignore */ }
  return [];
}

function persistNotes() {
  try {
    localStorage.setItem(STORAGE_NOTES_KEY, JSON.stringify(notes));
  } catch (_) { /* ignore */ }
}

function formatDate(ts) {
  try {
    return new Date(ts).toLocaleString(undefined, {
      month: 'short',
      day: 'numeric',
      hour: 'numeric',
      minute: '2-digit'
    });
  } catch (_) {
    return '';
  }
}

function deriveTitle(note) {
  const title = (note.title || '').trim();
  if (title) return title;
  const firstLine = (note.body || '').trim().split('\n')[0];
  return firstLine ? firstLine.slice(0, 50) : 'Untitled Note';
}

function renderList() {
  notesListEl.innerHTML = '';
  const sorted = [...notes].sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
  emptyStateEl.hidden = sorted.length > 0;

  const frag = document.createDocumentFragment();
  sorted.forEach((note) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'np-card';

    const title = document.createElement('div');
    title.className = 'np-card-title';
    title.textContent = deriveTitle(note);

    const bodyText = (note.body || '').trim();
    if (bodyText) {
      const preview = document.createElement('div');
      preview.className = 'np-card-preview';
      preview.textContent = bodyText;
      btn.appendChild(title);
      btn.appendChild(preview);
    } else {
      btn.appendChild(title);
    }

    const date = document.createElement('div');
    date.className = 'np-card-date';
    date.textContent = `Updated ${formatDate(note.updatedAt)}`;
    btn.appendChild(date);

    btn.addEventListener('click', () => openNote(note.id));
    frag.appendChild(btn);
  });
  notesListEl.appendChild(frag);
}

function openNote(id) {
  const note = notes.find((n) => n.id === id);
  if (!note) return;
  activeNoteId = id;
  deleteConfirmEl.hidden = true;
  noteTitleInput.value = note.title || '';
  noteBodyInput.value = note.body || '';
  saveStatusEl.textContent = 'Saved';
  listView.hidden = true;
  editorView.hidden = false;
}

function createNote() {
  const now = Date.now();
  const note = {
    id: `note_${now}`,
    title: '',
    body: '',
    updatedAt: now
  };
  notes.unshift(note);
  persistNotes();
  openNote(note.id);
  noteTitleInput.focus();
}

function saveActiveNote() {
  if (!activeNoteId) return;
  const note = notes.find((n) => n.id === activeNoteId);
  if (!note) return;
  note.title = noteTitleInput.value;
  note.body = noteBodyInput.value;
  note.updatedAt = Date.now();
  persistNotes();
  saveStatusEl.textContent = 'Saved';
}

function scheduleSave() {
  saveStatusEl.textContent = 'Saving...';
  clearTimeout(saveTimer);
  saveTimer = setTimeout(saveActiveNote, 250);
}

function showListView() {
  clearTimeout(saveTimer);
  if (activeNoteId) {
    saveActiveNote();
    const note = notes.find((n) => n.id === activeNoteId);
    if (note && !note.title.trim() && !note.body.trim()) {
      notes = notes.filter((n) => n.id !== activeNoteId);
      persistNotes();
    }
  }
  activeNoteId = null;
  deleteConfirmEl.hidden = true;
  editorView.hidden = true;
  listView.hidden = false;
  renderList();
}

newNoteBtn.addEventListener('click', createNote);
emptyNewBtn.addEventListener('click', createNote);
backListBtn.addEventListener('click', showListView);

noteTitleInput.addEventListener('input', scheduleSave);
noteBodyInput.addEventListener('input', scheduleSave);
noteTitleInput.addEventListener('blur', saveActiveNote);
noteBodyInput.addEventListener('blur', saveActiveNote);

deleteNoteBtn.addEventListener('click', () => {
  deleteConfirmEl.hidden = false;
});

cancelDeleteBtn.addEventListener('click', () => {
  deleteConfirmEl.hidden = true;
});

confirmDeleteBtn.addEventListener('click', () => {
  clearTimeout(saveTimer);
  notes = notes.filter((n) => n.id !== activeNoteId);
  activeNoteId = null;
  persistNotes();
  deleteConfirmEl.hidden = true;
  editorView.hidden = true;
  listView.hidden = false;
  renderList();
});

window.addEventListener('pagehide', saveActiveNote);

renderList();
