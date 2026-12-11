// Client for the open auctionhouse.tk.gg API (World of Warcraft: Forever).
// Docs: https://auctionhouse.tk.gg/data/  ·  Prices are integer copper; times are UTC ms.

import { get as idbGet, set as idbSet } from 'idb-keyval';

export const API_BASE = 'https://auctionhouse.tk.gg';

export interface House {
  key: string; // e.g. "us-2-110"
  region: string;
  ruleset: number;
  ruleset_name: string;
  house: number;
  name: string;
  faction: 'alliance' | 'horde' | 'neutral' | string;
  grp: number;
  snapshot: number;
  listings: number;
  items: number;
  sold: number;
  traded: number;
}

export interface ItemInfo {
  id: number;
  name: string;
  q: string; // quality, e.g. "COMMON"
  icon: string;
  cls: string;
  sub: string;
  sell: number;
  buy: number;
  lvl: number;
}

/** One item's current market stats at a house, decoded from the overview's compact row. */
export interface MarketRow extends ItemInfo {
  ask: number | null;
  median: number | null;
  listed: number | null;
  listings: number | null;
  open24: number | null;
  hi24: number | null;
  lo24: number | null;
  vol24: number | null;
  value24: number | null;
  lastSoldT: number | null;
  lastSoldP: number | null;
  spark: number[]; // last 24 hourly asks
  vols: number[]; // last 24 hourly units sold
  gear: boolean; // non-commodity: sales are rough estimates
}

export interface Market {
  house: House;
  t: number; // snapshot time
  rows: Map<number, MarketRow>;
}

export interface Recipe {
  id: number;
  name: string;
  prof: string;
  cat: string;
  item: number | null; // crafted item id
  qty: number; // units made per craft
  r: [number, number][]; // [reagent item id, quantity]
}

export interface RecipeData {
  recipes: Recipe[];
  items: Record<string, ItemInfo>;
  vendor: Record<string, number>; // reagent item id -> vendor price in copper
}

export interface ItemHistory {
  item: ItemInfo;
  f: string[];
  series: Record<string, (number | null)[]> & { t: number[] };
  trades: [number, number, number, number | null][];
  book: [number, number, number][];
  bookMore: number;
  daily: { f: string[]; rows: (number | null)[][] };
  siblings: { house: House; o: (number | null)[] | null }[];
  of: string[];
}

const HOUR = 3600_000;

async function getJson<T>(path: string): Promise<T> {
  const res = await fetch(API_BASE + path);
  if (!res.ok) throw new Error(`${path}: HTTP ${res.status}`);
  return res.json() as Promise<T>;
}

/**
 * Cache a response in IndexedDB. `fresh` decides whether a cached copy can be reused.
 * Falls back to the stale copy if the network fails, so the app keeps working offline.
 */
async function cached<T>(key: string, fresh: (savedAt: number, value: T) => boolean, load: () => Promise<T>): Promise<T> {
  let hit: { savedAt: number; value: T } | undefined;
  try {
    hit = await idbGet(key);
  } catch {
    /* storage unavailable */
  }
  if (hit && fresh(hit.savedAt, hit.value)) return hit.value;
  try {
    const value = await load();
    idbSet(key, { savedAt: Date.now(), value }).catch(() => {});
    return value;
  } catch (e) {
    if (hit) return hit.value;
    throw e;
  }
}

export async function fetchHouses(): Promise<House[]> {
  const data = await cached<{ houses: House[] }>('markets', (at) => Date.now() - at < 10 * 60_000, () => getJson('/api/markets'));
  return data.houses;
}

export async function fetchRecipes(): Promise<RecipeData> {
  // Refreshed weekly upstream; a daily re-check is plenty.
  return cached<RecipeData>('recipes', (at) => Date.now() - at < 24 * HOUR, () => getJson('/api/recipes'));
}

interface RawOverview {
  house: House;
  t: number;
  f: string[];
  items: (ItemInfo & { o: (number | null)[]; s?: number[]; v?: number[]; nc?: number })[];
}

/** A snapshot is reusable until the next one is due (about an hour after it was taken). */
function overviewFresh(_at: number, v: RawOverview): boolean {
  return Date.now() < v.t + HOUR + 5 * 60_000;
}

export async function fetchMarket(key: string): Promise<Market> {
  const raw = await cached<RawOverview>(`m:${key}`, overviewFresh, () => getJson(`/api/m/${key}`));
  return decodeOverview(raw);
}

export function decodeOverview(raw: RawOverview): Market {
  const idx = (name: string) => raw.f.indexOf(name);
  const at = {
    ask: idx('ask'),
    median: idx('median'),
    listed: idx('listed'),
    listings: idx('listings'),
    open24: idx('open24'),
    hi24: idx('hi24'),
    lo24: idx('lo24'),
    vol24: idx('vol24'),
    value24: idx('value24'),
    lastSoldT: idx('lastSoldT'),
    lastSoldP: idx('lastSoldP'),
  };
  const pick = (o: (number | null)[], i: number) => (i >= 0 ? (o[i] ?? null) : null);
  const rows = new Map<number, MarketRow>();
  for (const it of raw.items) {
    const { o, s, v, nc, ...info } = it;
    rows.set(it.id, {
      ...info,
      ask: pick(o, at.ask),
      median: pick(o, at.median),
      listed: pick(o, at.listed),
      listings: pick(o, at.listings),
      open24: pick(o, at.open24),
      hi24: pick(o, at.hi24),
      lo24: pick(o, at.lo24),
      vol24: pick(o, at.vol24),
      value24: pick(o, at.value24),
      lastSoldT: pick(o, at.lastSoldT),
      lastSoldP: pick(o, at.lastSoldP),
      spark: s ?? [],
      vols: v ?? [],
      gear: !!nc,
    });
  }
  return { house: raw.house, t: raw.t, rows };
}

export async function fetchItemHistory(key: string, id: number, hours: number): Promise<ItemHistory> {
  return cached<ItemHistory & { bookT: number | null }>(
    `h:${key}:${id}:${hours}`,
    (at) => Date.now() - at < 15 * 60_000,
    () => getJson(`/api/m/${key}/item/${id}?hours=${hours}`),
  );
}

export function csvUrl(key: string, id: number, res: 'hourly' | 'daily'): string {
  return `${API_BASE}/api/m/${key}/item/${id}?format=csv&res=${res}`;
}
