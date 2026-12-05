// On-device data: favourites, recent tools, display settings and saved results. Two localStorage keys,
// validated on every read, never sent anywhere. Storage can be blocked, full or absent
// (private mode, file://, quota): the app then keeps working with in-memory data.
// Saved results live under their own key so an older tab that only knows the first key cannot drop them.

const KEY = 'utilitykit:v1';
const SAVED_KEY = 'utilitykit:saved:v1';
export const MAX_RECENT = 8;
export const MAX_FAV = 100;
export const MAX_SAVED = 60;
const MAX_QUERY = 1500;
export const MAX_SAVED_INPUT = MAX_QUERY;
export const CHOICES = {
  grouping: ['in', 'intl'],
  dp: ['auto', '0', '1', '2', '3', '4', '6', '8', '10'],
  theme: ['system', 'light', 'dark'],
  size: ['normal', 'large', 'xlarge'],
  awake: ['on', 'off'],
};
const ID = /^[a-z0-9-]{1,80}$/;

const ids = (a, max) => (Array.isArray(a) ? [...new Set(a.filter((x) => typeof x === 'string' && ID.test(x)))].slice(0, max) : []);
const parse = (raw) => {
  try { return JSON.parse(raw); } catch { return null; /* corrupt: start fresh */ }
};

/** Parse stored JSON into a known shape; anything unexpected is dropped. */
export function sanitize(raw) {
  const d = parse(raw);
  const o = d && typeof d === 'object' && !Array.isArray(d) ? d : {};
  const s = o.settings && typeof o.settings === 'object' ? o.settings : {};
  const settings = {};
  for (const [k, ok] of Object.entries(CHOICES)) if (Object.hasOwn(s, k) && ok.includes(s[k])) settings[k] = s[k];
  return { fav: ids(o.fav, MAX_FAV), recent: ids(o.recent, MAX_RECENT), settings };
}

/** Saved results: [{ id, q, s, t }] = tool id, input query string, one-line summary, time saved (ms). Newest first. */
export function sanitizeSaved(list) {
  const out = [];
  const seen = new Set();
  for (const e of Array.isArray(list) ? list : []) {
    if (!e || typeof e !== 'object' || typeof e.id !== 'string' || !ID.test(e.id) || typeof e.q !== 'string' || e.q.length > MAX_QUERY) continue;
    const key = `${e.id}?${e.q}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ id: e.id, q: e.q, s: typeof e.s === 'string' ? e.s.slice(0, 200) : '', t: Number.isFinite(e.t) ? e.t : 0 });
    if (out.length === MAX_SAVED) break;
  }
  return out;
}

export function browserStorage() {
  try { return globalThis.localStorage ?? null; } catch { return null; }
}

export function createStore(storage = browserStorage()) {
  let data = sanitize(null);
  let saved = [];
  const seen = { [KEY]: null, [SAVED_KEY]: null };
  // Re-read a key only when another tab changed it.
  const refreshKey = (key, apply) => {
    if (!storage) return;
    let raw;
    try { raw = storage.getItem(key); } catch { return; }
    if (raw !== seen[key]) {
      seen[key] = raw;
      apply(raw);
    }
  };
  const refresh = () => {
    refreshKey(KEY, (raw) => { data = sanitize(raw); });
    refreshKey(SAVED_KEY, (raw) => { saved = sanitizeSaved(parse(raw)); });
  };
  const write = (key, value) => {
    const raw = JSON.stringify(value);
    try {
      storage?.setItem(key, raw);
      seen[key] = raw;
      return true;
    } catch (error) {
      console.warn('Could not save UtilityKit data:', error);
      return false;
    }
  };
  const save = () => write(KEY, data);
  const saveList = () => write(SAVED_KEY, saved);
  return {
    get fav() { refresh(); return [...data.fav]; },
    get recent() { refresh(); return [...data.recent]; },
    get settings() { refresh(); return { ...data.settings }; },
    get saved() { refresh(); return saved.map((e) => ({ ...e })); },
    isFav(id) { refresh(); return data.fav.includes(id); },
    /** Toggle a favourite; returns the new state. */
    toggleFav(id) {
      if (!ID.test(id)) return false;
      refresh();
      const on = !data.fav.includes(id);
      data.fav = on ? [id, ...data.fav].slice(0, MAX_FAV) : data.fav.filter((x) => x !== id);
      save();
      return on;
    },
    visit(id) {
      if (!ID.test(id)) return;
      refresh();
      if (data.recent[0] === id) return;
      data.recent = [id, ...data.recent.filter((x) => x !== id)].slice(0, MAX_RECENT);
      save();
    },
    setSetting(k, v) {
      if (!Object.hasOwn(CHOICES, k) || !CHOICES[k].includes(v)) return;
      refresh();
      data.settings[k] = v;
      save();
    },
    /** Save a result (the same tool and inputs move to the top). Returns false when the entry is invalid or storage failed. */
    saveResult({ id, q, s }) {
      const [entry] = sanitizeSaved([{ id, q, s, t: Date.now() }]);
      if (!entry) return false;
      refresh();
      saved = sanitizeSaved([entry, ...saved]);
      return saveList();
    },
    removeSaved(id, q) {
      refresh();
      saved = saved.filter((e) => !(e.id === id && e.q === q));
      saveList();
    },
    clearSaved() {
      saved = [];
      saveList();
    },
    /** Everything this device holds, as a plain object for a backup file. */
    exportData() {
      refresh();
      return { app: 'UtilityKit', version: 1, exported: new Date().toISOString(), ...structuredClone(data), saved: structuredClone(saved) };
    },
    /** Replace the data with a backup. Returns the counts restored, or null when the file is not a UtilityKit backup. */
    importData(backup) {
      if (!backup || typeof backup !== 'object' || backup.app !== 'UtilityKit' || backup.version !== 1) return null;
      data = sanitize(JSON.stringify(backup));
      saved = sanitizeSaved(backup.saved);
      save();
      saveList();
      return { fav: data.fav.length, saved: saved.length };
    },
    clear() {
      data = sanitize(null);
      saved = [];
      try {
        storage?.removeItem(KEY);
        storage?.removeItem(SAVED_KEY);
        seen[KEY] = seen[SAVED_KEY] = null;
        return true;
      } catch (error) {
        console.warn('Could not clear UtilityKit data:', error);
        return false;
      }
    },
  };
}
