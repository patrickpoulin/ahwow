// User data saved in this browser: settings and "My recipes". Nothing leaves the computer.

import type { PriceBasis } from './profit';

export interface Settings {
  house: string | null; // market key, e.g. "us-2-110"
  cutPct: number | null; // AH cut in percent; null = default for the house's faction
  basis: PriceBasis;
}

export interface UserData {
  version: 1;
  settings: Settings;
  myRecipes: number[]; // recipe ids
}

const KEY = 'ahwow:user';

const empty = (): UserData => ({
  version: 1,
  settings: { house: null, cutPct: null, basis: 'ask' },
  myRecipes: [],
});

let data: UserData = load();
const listeners = new Set<() => void>();

function load(): UserData {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) return normalize(JSON.parse(raw));
  } catch {
    /* corrupt or unavailable: start fresh */
  }
  return empty();
}

/** Accepts anything shaped roughly like UserData and returns a clean copy. Throws on junk. */
export function normalize(input: unknown): UserData {
  if (!input || typeof input !== 'object') throw new Error('Not a saved-data file');
  const o = input as Partial<UserData> & { settings?: Partial<Settings> };
  const base = empty();
  const s: Partial<Settings> = o.settings ?? {};
  const ids = Array.isArray(o.myRecipes) ? o.myRecipes.filter((n) => Number.isInteger(n)) : [];
  return {
    version: 1,
    settings: {
      house: typeof s.house === 'string' ? s.house : base.settings.house,
      cutPct: typeof s.cutPct === 'number' && s.cutPct >= 0 && s.cutPct < 100 ? s.cutPct : null,
      basis: s.basis === 'median' ? 'median' : 'ask',
    },
    myRecipes: [...new Set(ids)],
  };
}

function save() {
  try {
    localStorage.setItem(KEY, JSON.stringify(data));
  } catch {
    /* storage full or blocked */
  }
  listeners.forEach((fn) => fn());
}

export const store = {
  get: () => data,
  onChange(fn: () => void) {
    listeners.add(fn);
    return () => listeners.delete(fn);
  },
  setSettings(patch: Partial<Settings>) {
    data = { ...data, settings: { ...data.settings, ...patch } };
    save();
  },
  isMine: (id: number) => data.myRecipes.includes(id),
  toggleMine(id: number) {
    const mine = data.myRecipes.includes(id) ? data.myRecipes.filter((x) => x !== id) : [...data.myRecipes, id];
    data = { ...data, myRecipes: mine };
    save();
  },
  exportJson: () => JSON.stringify({ ...data, exportedAt: new Date().toISOString() }, null, 2),
  importJson(text: string) {
    data = normalize(JSON.parse(text));
    save();
  },
};
