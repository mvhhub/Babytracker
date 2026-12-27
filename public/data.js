import { initializeApp } from 'https://www.gstatic.com/firebasejs/11.6.1/firebase-app.js';
import {
  getAuth,
  onAuthStateChanged,
  signInWithEmailAndPassword,
  signOut,
} from 'https://www.gstatic.com/firebasejs/11.6.1/firebase-auth.js';
import {
  initializeFirestore,
  persistentLocalCache,
  persistentMultipleTabManager,
  collection,
  doc,
  setDoc,
  updateDoc,
  deleteDoc,
  onSnapshot,
} from 'https://www.gstatic.com/firebasejs/11.6.1/firebase-firestore.js';

const firebaseConfig = {
  apiKey: 'AIzaSyDgsl7q6cVfphhI-P_-jT0ayNaFBRc49a4',
  authDomain: 'babytrackermm.firebaseapp.com',
  projectId: 'babytrackermm',
  storageBucket: 'babytrackermm.firebasestorage.app',
  messagingSenderId: '911379698895',
  appId: '1:911379698895:web:a7f52332e873aa369c13ba',
};

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = initializeFirestore(app, {
  localCache: persistentLocalCache({
    tabManager: persistentMultipleTabManager(),
  }),
});

const THEME_KEY = 'babytracker_theme';

const DEFAULT_DATA = {
  events: [],
  days: {},
  settings: { bo: false, lu: false },
};

let state = structuredClone(DEFAULT_DATA);
let currentUser = null;
let authReady = false;
let firestoreUnsubs = [];

const listeners = new Set();
const authListeners = new Set();

function makeId() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 9);
}

function notify() {
  const snap = getSnapshot();
  for (const fn of listeners) fn(snap);
}

function notifyAuth() {
  const info = { user: currentUser, ready: authReady };
  for (const fn of authListeners) fn(info);
}

function stopFirestoreListeners() {
  for (const unsub of firestoreUnsubs) unsub();
  firestoreUnsubs = [];
}

function startFirestoreListeners() {
  stopFirestoreListeners();

  const onErr = err => {
    console.error('Firestore fout:', err);
  };

  firestoreUnsubs.push(
    onSnapshot(
      collection(db, 'events'),
      snap => {
        state.events = snap.docs.map(d => ({ id: d.id, ...d.data() }));
        notify();
      },
      onErr
    )
  );

  firestoreUnsubs.push(
    onSnapshot(
      collection(db, 'days'),
      snap => {
        const days = {};
        snap.docs.forEach(d => {
          const data = d.data();
          days[d.id] = { tags: Array.isArray(data?.tags) ? data.tags : [] };
        });
        state.days = days;
        notify();
      },
      onErr
    )
  );

  firestoreUnsubs.push(
    onSnapshot(
      doc(db, 'settings', 'shared'),
      snap => {
        const data = snap.exists() ? snap.data() : {};
        state.settings = {
          bo: Boolean(data?.bo),
          lu: Boolean(data?.lu),
        };
        notify();
      },
      onErr
    )
  );
}

onAuthStateChanged(auth, user => {
  currentUser = user;
  authReady = true;
  if (user) {
    startFirestoreListeners();
  } else {
    stopFirestoreListeners();
    state = structuredClone(DEFAULT_DATA);
    notify();
  }
  notifyAuth();
});

export function getSnapshot() {
  return {
    events: state.events,
    days: state.days,
    settings: state.settings,
  };
}

export function subscribe(fn) {
  listeners.add(fn);
  fn(getSnapshot());
  return () => listeners.delete(fn);
}

export function subscribeAuth(fn) {
  authListeners.add(fn);
  fn({ user: currentUser, ready: authReady });
  return () => authListeners.delete(fn);
}

export function login(email, password) {
  return signInWithEmailAndPassword(auth, email, password);
}

export function logout() {
  return signOut(auth);
}

export function dateKey(ts) {
  const d = new Date(ts);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function addEvent({ type, start, end = null, ml = null, side = null, by = null, id = null }) {
  if (!currentUser) return null;
  const eventId = id || makeId();
  const isBreast = type === 'feed' && (side === 'L' || side === 'R');
  const data = {
    type,
    start,
    end: type === 'sleep' || isBreast ? end : null,
    ml: type === 'feed' && (side || 'bottle') === 'bottle' ? (ml ?? null) : null,
    side: type === 'feed' ? (side || 'bottle') : null,
    by: by || currentUser.uid,
  };
  setDoc(doc(db, 'events', eventId), data).catch(err => console.error('Opslaan mislukt:', err));
  return { id: eventId, ...data };
}

export function updateEvent(id, patch) {
  if (!currentUser) return null;
  const existing = state.events.find(e => e.id === id);
  if (!existing) return null;
  const clean = { ...patch };
  delete clean.id;
  updateDoc(doc(db, 'events', id), clean).catch(err => console.error('Bijwerken mislukt:', err));
  return { ...existing, ...clean, id };
}

export function deleteEvent(id) {
  if (!currentUser) return null;
  const removed = state.events.find(e => e.id === id) || null;
  if (!removed) return null;
  deleteDoc(doc(db, 'events', id)).catch(err => console.error('Verwijderen mislukt:', err));
  return removed;
}

export function restoreEvent(item) {
  if (!currentUser || !item || !item.id) return;
  const isBreast = item.type === 'feed' && (item.side === 'L' || item.side === 'R');
  const data = {
    type: item.type,
    start: item.start,
    end: item.type === 'sleep' || isBreast ? (item.end ?? null) : null,
    ml: item.type === 'feed' && (item.side || 'bottle') === 'bottle' ? (item.ml ?? null) : null,
    side: item.type === 'feed' ? (item.side || 'bottle') : null,
    by: item.by || currentUser.uid,
  };
  setDoc(doc(db, 'events', item.id), data).catch(err => console.error('Herstellen mislukt:', err));
}

export function toggleDayTag(tsOrKey, tag) {
  if (!currentUser) return;
  const key = typeof tsOrKey === 'number' ? dateKey(tsOrKey) : tsOrKey;
  const current = Array.isArray(state.days[key]?.tags) ? state.days[key].tags : [];
  const next = current.includes(tag)
    ? current.filter(t => t !== tag)
    : [...current, tag];
  setDoc(doc(db, 'days', key), { tags: next }).catch(err => console.error('Dagknop opslaan mislukt:', err));
}

export function updateSettings(patch) {
  if (!currentUser) return;
  const next = {
    bo: Boolean(patch.bo ?? state.settings.bo),
    lu: Boolean(patch.lu ?? state.settings.lu),
  };
  setDoc(doc(db, 'settings', 'shared'), next).catch(err => console.error('Instellingen opslaan mislukt:', err));
}

export function getTheme() {
  try {
    return localStorage.getItem(THEME_KEY) || '';
  } catch {
    return '';
  }
}

export function setTheme(theme) {
  try {
    if (theme) localStorage.setItem(THEME_KEY, theme);
    else localStorage.removeItem(THEME_KEY);
  } catch {
    // negeer
  }
}
