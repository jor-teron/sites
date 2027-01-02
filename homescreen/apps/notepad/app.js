const STORAGE_NOTES_KEY = 'homescreen_notepad_v1';

const listView = document.getElementById('list-view');
const editorView = document.getElementById('editor-view');
const notesListEl = document.getElementById('notes-list');
const emptyStateEl = document.getElementById('empty-state');
const newNoteBtn = document.getElementById('new-note-btn');
const emptyNewBtn = document.getElementById('empty-new-btn');
const backListBtn = document.getElementById('back-list-btn');
const deleteNoteBtn = document.getElementById('delete-note-btn');
const noteTitleInput = document.getElementById('note-title');
const noteBodyInput = document.getElementById('note-body');

let notes = loadNotes();
let activeNoteId = null;
let saveTimer = null;
let deleteArmed = false;
let deleteResetTimer = null;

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
    return new Date(ts).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
  } catch (_) {
    return '';
  }
}

function deriveTitle(note) {
  const title = (note.title || '').trim();
  if (title) return title;
  const firstLine = (note.body || '').trim().split('\n')[0];
  return firstLine ? firstLine.slice(0, 50) : 'Untitled';
}

function deriveSnippet(note) {
  const date = formatDate(note.updatedAt);
  const body = (note.body || '').trim().replace(/\s+/g, ' ');
  if (!body) return date;
  return date ? `${date} · ${body}` : body;
}

function resetDeleteState() {
  deleteArmed = false;
  clearTimeout(deleteResetTimer);
  deleteNoteBtn.textContent = 'Delete';
}

function renderList() {
  notesListEl.innerHTML = '';
  const sorted = [...notes].sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
  emptyStateEl.hidden = sorted.length > 0;

  const frag = document.createDocumentFragment();
  sorted.forEach((note) => {
    const row = document.createElement('button');
    row.type = 'button';
    row.className = 'np-row';

    const title = document.createElement('div');
    title.className = 'np-row-title';
    title.textContent = deriveTitle(note);

    const meta = document.createElement('div');
    meta.className = 'np-row-meta';
    meta.textContent = deriveSnippet(note);

    row.appendChild(title);
    row.appendChild(meta);
    row.addEventListener('click', () => openNote(note.id));
    frag.appendChild(row);
  });
  notesListEl.appendChild(frag);
}

function openNote(id) {
  const note = notes.find((n) => n.id === id);
  if (!note) return;
  activeNoteId = id;
  resetDeleteState();
  noteTitleInput.value = note.title || '';
  noteBodyInput.value = note.body || '';
  listView.hidden = true;
  editorView.hidden = false;
}

function createNote() {
  const now = Date.now();
  const note = { id: `note_${now}`, title: '', body: '', updatedAt: now };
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
}

function scheduleSave() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(saveActiveNote, 250);
}

function showListView() {
  clearTimeout(saveTimer);
  resetDeleteState();
  if (activeNoteId) {
    saveActiveNote();
    const note = notes.find((n) => n.id === activeNoteId);
    if (note && !note.title.trim() && !note.body.trim()) {
      notes = notes.filter((n) => n.id !== activeNoteId);
      persistNotes();
    }
  }
  activeNoteId = null;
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
  if (!deleteArmed) {
    deleteArmed = true;
    deleteNoteBtn.textContent = 'Tap to delete';
    clearTimeout(deleteResetTimer);
    deleteResetTimer = setTimeout(resetDeleteState, 3000);
    return;
  }
  clearTimeout(saveTimer);
  resetDeleteState();
  notes = notes.filter((n) => n.id !== activeNoteId);
  activeNoteId = null;
  persistNotes();
  editorView.hidden = true;
  listView.hidden = false;
  renderList();
});

window.addEventListener('pagehide', saveActiveNote);

renderList();
