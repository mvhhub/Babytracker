const STORAGE_KEY = 'babytracker_data_v1';
const THEME_KEY = 'babytracker_theme';

const DEFAULT_DATA = {
  events: [],
  days: {},
  settings: { bo: false, lu: false },
};

function makeId() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 9);
}

function loadState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return structuredClone(DEFAULT_DATA);
    const parsed = JSON.parse(raw);
    return {
      events: Array.isArray(parsed.events) ? parsed.events : [],
      days: parsed.days && typeof parsed.days === 'object' ? parsed.days : {},
      settings: {
        bo: Boolean(parsed.settings?.bo),
        lu: Boolean(parsed.settings?.lu),
      },
    };
  } catch {
    return structuredClone(DEFAULT_DATA);
  }
}

let state = loadState();
const listeners = new Set();

function persist() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Opslag vol of geblokkeerd
  }
  for (const fn of listeners) fn(getSnapshot());
}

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

export function dateKey(ts) {
  const d = new Date(ts);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function addEvent({ type, start, end = null, ml = null, side = null, by = 'local', id = null }) {
  const item = {
    id: id || makeId(),
    type,
    start,
    end: type === 'sleep' ? end : null,
    ml: type === 'feed' && side === 'bottle' ? (ml ?? null) : null,
    side: type === 'feed' ? (side || 'bottle') : null,
    by,
  };
  state.events.push(item);
  persist();
  return item;
}

export function updateEvent(id, patch) {
  const idx = state.events.findIndex(e => e.id === id);
  if (idx === -1) return null;
  state.events[idx] = { ...state.events[idx], ...patch, id };
  persist();
  return state.events[idx];
}

export function deleteEvent(id) {
  const idx = state.events.findIndex(e => e.id === id);
  if (idx === -1) return null;
  const [removed] = state.events.splice(idx, 1);
  persist();
  return removed;
}

export function restoreEvent(item) {
  if (!item || !item.id) return;
  if (state.events.some(e => e.id === item.id)) return;
  state.events.push(item);
  persist();
}

export function toggleDayTag(tsOrKey, tag) {
  const key = typeof tsOrKey === 'number' ? dateKey(tsOrKey) : tsOrKey;
  const current = Array.isArray(state.days[key]?.tags) ? state.days[key].tags : [];
  const next = current.includes(tag)
    ? current.filter(t => t !== tag)
    : [...current, tag];
  state.days[key] = { tags: next };
  persist();
}

export function updateSettings(patch) {
  state.settings = { ...state.settings, ...patch };
  persist();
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
