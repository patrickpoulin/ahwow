// Where the server gets its data. The live source reads auctionhouse.tk.gg and caches hard,
// since upstream snapshots change only once an hour. Tests swap in a fake.

import { API_BASE, decodeOverview, type House, type ItemHistory, type Market, type RawOverview, type RecipeData } from '../../src/data';
import { parseSellPrice } from '../../src/sellprice';

export interface Source {
  houses(): Promise<House[]>;
  recipes(): Promise<RecipeData>;
  market(key: string): Promise<Market>;
  history(key: string, id: number, hours: number): Promise<ItemHistory>;
  /** Vendor sell price checked on Wowhead; null if it can't be checked. */
  vendorSell(id: number): Promise<number | null>;
}

const MIN = 60_000;
const HOUR = 60 * MIN;
const WOWHEAD = 'https://nether.wowhead.com/forever/tooltip/item/';
const UA = 'ahwow-mcp (+https://github.com/patrickpoulin/ahwow)';

/** In-isolate memo, so one Worker instance decodes a snapshot once instead of per request. */
class Memo<T> {
  private items = new Map<string, { until: number; value: Promise<T> }>();
  constructor(private max = 64) {}
  get(key: string, ttl: (value: T) => number, load: () => Promise<T>): Promise<T> {
    const hit = this.items.get(key);
    if (hit && hit.until > Date.now()) return hit.value;
    const value = load();
    const entry = { until: Date.now() + MIN, value };
    this.items.set(key, entry);
    value.then(
      (v) => (entry.until = Date.now() + Math.max(MIN, ttl(v))),
      () => this.items.delete(key),
    );
    if (this.items.size > this.max) this.items.delete(this.items.keys().next().value!);
    return value;
  }
}

/** fetch() through the Workers edge cache, so isolates and nearby visitors share one upstream call. */
async function cachedFetch(url: string, ttlSeconds: number): Promise<Response> {
  const cache = typeof caches !== 'undefined' ? (caches as unknown as { default?: Cache }).default : undefined;
  const req = new Request(url, { headers: { 'user-agent': UA, accept: 'application/json' } });
  if (cache) {
    const hit = await cache.match(req);
    if (hit) return hit;
  }
  const res = await fetch(req);
  if (!res.ok) throw new Error(`Upstream ${new URL(url).pathname}: HTTP ${res.status}`);
  if (cache) {
    const copy = new Response(res.clone().body, res);
    copy.headers.set('cache-control', `public, max-age=${Math.max(60, Math.round(ttlSeconds))}`);
    await cache.put(req, copy);
  }
  return res;
}

/** Seconds until the snapshot taken at `t` is replaced (about an hour later), at least 2 minutes. */
function untilNextSnapshot(t: number): number {
  return Math.max(120, (t + HOUR + 5 * MIN - Date.now()) / 1000);
}

export class LiveSource implements Source {
  private houseMemo = new Memo<House[]>(1);
  private recipeMemo = new Memo<RecipeData>(1);
  private marketMemo = new Memo<Market>(24);
  private historyMemo = new Memo<ItemHistory>(256);
  private sellMemo = new Memo<number | null>(2048);

  houses() {
    return this.houseMemo.get('h', () => 10 * MIN, async () => {
      const r = await cachedFetch(`${API_BASE}/api/markets`, 600);
      return ((await r.json()) as { houses: House[] }).houses;
    });
  }

  recipes() {
    return this.recipeMemo.get('r', () => 24 * HOUR, async () => {
      const r = await cachedFetch(`${API_BASE}/api/recipes`, 24 * 3600);
      return (await r.json()) as RecipeData;
    });
  }

  market(key: string) {
    return this.marketMemo.get(key, (m) => untilNextSnapshot(m.t) * 1000, async () => {
      // A short edge TTL first; the decoded copy in memory carries the real expiry.
      const r = await cachedFetch(`${API_BASE}/api/m/${encodeURIComponent(key)}`, 300);
      const raw = (await r.json()) as RawOverview;
      return decodeOverview(raw);
    });
  }

  history(key: string, id: number, hours: number) {
    return this.historyMemo.get(`${key}:${id}:${hours}`, () => 15 * MIN, async () => {
      const r = await cachedFetch(`${API_BASE}/api/m/${encodeURIComponent(key)}/item/${id}?hours=${hours}`, 900);
      return (await r.json()) as ItemHistory;
    });
  }

  vendorSell(id: number) {
    return this.sellMemo.get(String(id), (v) => (v == null ? 5 * MIN : 7 * 24 * HOUR), async () => {
      try {
        const r = await cachedFetch(WOWHEAD + id, 7 * 24 * 3600);
        const j = (await r.json()) as { tooltip?: string };
        return parseSellPrice(j.tooltip ?? '');
      } catch {
        return null;
      }
    });
  }
}
