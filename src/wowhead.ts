// Vendor sell prices checked against Wowhead's WoW Forever database.
// The auction data's `sell` field is wrong for some items (e.g. new Forever reagents show 2g 50s
// where the game pays 50s), so anything we tell you to sell to a vendor is verified here first.

import { get as idbGet, set as idbSet } from 'idb-keyval';

const TOOLTIP = 'https://nether.wowhead.com/forever/tooltip/item/';
const known = new Map<number, number>(); // item id -> copper a vendor pays (0 = can't be sold)
const pending = new Map<number, Promise<number | null>>();
let active = 0;
const queue: (() => void)[] = [];

/** Reads the "Sell Price" line out of a Wowhead tooltip. Returns 0 when the item has none. */
export function parseSellPrice(html: string): number {
  const m = html.match(/Sell Price:([\s\S]*?)<\/div>/i);
  if (!m) return 0;
  const coin = (cls: string) => Number((m[1].match(new RegExp(`money${cls}">(\\d+)`)) ?? [])[1] ?? 0);
  return coin('gold') * 10000 + coin('silver') * 100 + coin('copper');
}

export function verifiedSell(id: number): number | undefined {
  return known.get(id);
}

async function slot<T>(fn: () => Promise<T>): Promise<T> {
  if (active >= 6) await new Promise<void>((r) => queue.push(r));
  active++;
  try {
    return await fn();
  } finally {
    active--;
    queue.shift()?.();
  }
}

/** Vendor sell price from Wowhead, cached in this browser for good. null if Wowhead can't be reached. */
export function fetchSellPrice(id: number): Promise<number | null> {
  if (known.has(id)) return Promise.resolve(known.get(id)!);
  let p = pending.get(id);
  if (p) return p;
  p = (async () => {
    const key = `wh:sell:${id}`;
    try {
      const hit = await idbGet<number>(key);
      if (typeof hit === 'number') {
        known.set(id, hit);
        return hit;
      }
    } catch {
      /* storage unavailable */
    }
    try {
      const res = await slot(() => fetch(TOOLTIP + id));
      if (!res.ok) return null;
      const j = (await res.json()) as { tooltip?: string };
      const sell = parseSellPrice(j.tooltip ?? '');
      known.set(id, sell);
      idbSet(key, sell).catch(() => {});
      return sell;
    } catch {
      return null;
    } finally {
      pending.delete(id);
    }
  })();
  pending.set(id, p);
  return p;
}
