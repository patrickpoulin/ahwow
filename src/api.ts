// Browser client for the open auctionhouse.tk.gg API, with IndexedDB caching.
// Types and decoding live in data.ts so the MCP server (mcp/) can share them.

import { get as idbGet, set as idbSet } from 'idb-keyval';
import { API_BASE, decodeOverview, type House, type ItemHistory, type Market, type RawOverview, type RecipeData } from './data';

export * from './data';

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

/** A snapshot is reusable until the next one is due (about an hour after it was taken). */
function overviewFresh(_at: number, v: RawOverview): boolean {
  return Date.now() < v.t + HOUR + 5 * 60_000;
}

export async function fetchMarket(key: string): Promise<Market> {
  const raw = await cached<RawOverview>(`m:${key}`, overviewFresh, () => getJson(`/api/m/${key}`));
  return decodeOverview(raw);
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
