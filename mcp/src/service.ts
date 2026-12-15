// What the tools and the JSON API answer. Every function returns plain JSON, shared by MCP and REST.

import { houseLabel, RULESETS, rulesetName, type House, type Market, type MarketRow } from '../../src/data';
import { allProfits, defaultCut, type PriceBasis } from '../../src/profit';
import { vendorArbitrage, type ArbMode } from '../../src/arbitrage';
import { price } from './money';
import type { Source } from './source';

/** A problem with the request (unknown house, ambiguous item...). Shown to the user as is. */
export class UserError extends Error {}

const clamp = (n: number | undefined, lo: number, hi: number, dflt: number) =>
  n == null || !Number.isFinite(n) ? dflt : Math.min(hi, Math.max(lo, Math.round(n)));

const iso = (t: number | null | undefined) => (t ? new Date(t).toISOString() : null);

// ---------- houses ----------

const FACTIONS: Record<string, string> = { alliance: 'alliance', ally: 'alliance', a: 'alliance', horde: 'horde', h: 'horde', neutral: 'neutral', blackwater: 'neutral', goblin: 'neutral', bw: 'neutral' };
const RULESET_WORDS: Record<string, string> = { normal: 'Normal', pve: 'Normal', pvp: 'PvP', rp: 'Roleplay', roleplay: 'Roleplay', rppvp: 'Roleplay PvP', hardcore: 'Hardcore', hc: 'Hardcore' };

function describeHouse(h: House) {
  return {
    key: h.key,
    label: houseLabel(h),
    region: h.region,
    ruleset: rulesetName(h),
    faction: h.faction,
    ahCutPercent: defaultCut(h.faction) * 100,
    snapshot: iso(h.snapshot),
    listings: h.listings,
    items: h.items,
  };
}

export async function listHouses(src: Source, region?: string) {
  const all = await src.houses();
  const r = region?.trim().toLowerCase();
  const order = (h: House) => RULESETS.findIndex((x) => x.grp === h.grp);
  const houses = all
    .filter((h) => !r || h.region.toLowerCase() === r)
    .sort((a, b) => a.region.localeCompare(b.region) || order(a) - order(b) || a.faction.localeCompare(b.faction))
    .map(describeHouse);
  return { count: houses.length, houses };
}

/** Accepts a house key ("us-2-110") or words like "us pvp horde" / "EU hardcore blackwater". */
export async function resolveHouse(src: Source, query: string): Promise<House> {
  const all = await src.houses();
  const q = (query ?? '').trim().toLowerCase();
  if (!q) throw new UserError('Say which auction house, e.g. "us normal alliance". Use list_houses to see them all.');
  const byKey = all.find((h) => h.key.toLowerCase() === q);
  if (byKey) return byKey;

  const text = q.replace(/role[\s-]?play/g, 'roleplay').replace(/\brp[\s-]?pvp\b/g, 'rppvp').replace(/roleplay[\s-]?pvp/g, 'rppvp');
  const words = text.split(/[^a-z0-9]+/).filter(Boolean);
  const regions = new Set(all.map((h) => h.region.toLowerCase()));
  let region: string | undefined;
  let ruleset: string | undefined;
  let faction: string | undefined;
  for (const w of words) {
    if (regions.has(w)) region = w;
    else if (RULESET_WORDS[w]) ruleset = RULESET_WORDS[w];
    else if (FACTIONS[w]) faction = FACTIONS[w];
  }
  if (!region && !ruleset && !faction) throw new UserError(`No auction house matches "${query}". Use list_houses to see them.`);
  const matches = all.filter(
    (h) => (!region || h.region.toLowerCase() === region) && (!ruleset || rulesetName(h) === ruleset) && (!faction || h.faction === faction),
  );
  if (matches.length === 1) return matches[0];
  // Ruleset left out: Normal is by far the most common, so assume it.
  if (!ruleset) {
    const normal = matches.filter((h) => rulesetName(h) === 'Normal');
    if (normal.length === 1) return normal[0];
  }
  if (!matches.length) throw new UserError(`No auction house matches "${query}". Use list_houses to see them.`);
  throw new UserError(
    `"${query}" matches ${matches.length} auction houses; be more specific (region, ruleset and faction). Options: ${matches
      .slice(0, 12)
      .map((h) => `${houseLabel(h)} [${h.key}]`)
      .join('; ')}`,
  );
}

// ---------- items ----------

function marketSummary(r: MarketRow) {
  const change = r.ask != null && r.open24 ? (r.ask - r.open24) / r.open24 : null;
  return {
    id: r.id,
    name: r.name,
    quality: r.q,
    type: [r.cls, r.sub].filter(Boolean).join(' / '),
    cheapest: price(r.ask),
    median: price(r.median),
    unitsListed: r.listed,
    auctions: r.listings,
    soldLast24h: r.vol24,
    salesAreEstimates: r.gear,
    change24hPercent: change == null ? null : Math.round(change * 1000) / 10,
    high24h: price(r.hi24),
    low24h: price(r.lo24),
    lastSold: r.lastSoldT ? { at: iso(r.lastSoldT), price: price(r.lastSoldP) } : null,
    vendorSellsFor: price(r.sell || null),
  };
}

function rank(name: string, q: string): number {
  const n = name.toLowerCase();
  if (n === q) return 0;
  if (n.startsWith(q)) return 1;
  if (n.split(/\W+/).some((w) => w.startsWith(q))) return 2;
  return n.includes(q) ? 3 : -1;
}

function search(market: Market, query: string): MarketRow[] {
  const q = query.trim().toLowerCase();
  const scored: [number, MarketRow][] = [];
  for (const r of market.rows.values()) {
    const s = rank(r.name, q);
    if (s >= 0) scored.push([s, r]);
  }
  return scored.sort((a, b) => a[0] - b[0] || (b[1].vol24 ?? 0) - (a[1].vol24 ?? 0) || a[1].name.localeCompare(b[1].name)).map((x) => x[1]);
}

export async function findItems(src: Source, houseQuery: string, query: string, limit?: number) {
  if (!query?.trim()) throw new UserError('Give part of an item name to search for.');
  const house = await resolveHouse(src, houseQuery);
  const market = await src.market(house.key);
  const hits = search(market, query);
  const n = clamp(limit, 1, 50, 10);
  return { house: describeHouse(house), snapshot: iso(market.t), totalMatches: hits.length, items: hits.slice(0, n).map(marketSummary) };
}

/** An item id, or a name. Names must be exact or pick out one item, else the user gets the options. */
function resolveItem(market: Market, item: string | number): MarketRow {
  const asId = typeof item === 'number' ? item : /^\d+$/.test(String(item).trim()) ? Number(item) : null;
  if (asId != null) {
    const row = market.rows.get(asId);
    if (!row) throw new UserError(`Item ${asId} has no auction data at this house (nothing listed recently).`);
    return row;
  }
  const hits = search(market, String(item));
  if (!hits.length) throw new UserError(`No item named like "${item}" at this house. Try find_items with a shorter name.`);
  const exact = hits.filter((r) => r.name.toLowerCase() === String(item).trim().toLowerCase());
  if (exact.length >= 1) return exact[0];
  if (hits.length === 1) return hits[0];
  throw new UserError(
    `"${item}" matches ${hits.length} items. Use the exact name or an id: ${hits
      .slice(0, 10)
      .map((r) => `${r.name} [${r.id}]`)
      .join('; ')}`,
  );
}

export async function getPrice(src: Source, houseQuery: string, item: string | number) {
  const house = await resolveHouse(src, houseQuery);
  const market = await src.market(house.key);
  const row = resolveItem(market, item);
  return { house: describeHouse(house), snapshot: iso(market.t), item: marketSummary(row) };
}

const RANGES: Record<string, number> = { '24h': 24, '7d': 168, '30d': 720 };

/** Keep at most `max` evenly spaced points, always including the newest. */
function thin<T>(xs: T[], max: number): T[] {
  if (xs.length <= max) return xs;
  const step = (xs.length - 1) / (max - 1);
  return Array.from({ length: max }, (_, i) => xs[Math.round(i * step)]);
}

export async function getHistory(src: Source, houseQuery: string, item: string | number, range = '7d') {
  const hours = RANGES[range];
  if (!hours) throw new UserError('range must be 24h, 7d or 30d.');
  const house = await resolveHouse(src, houseQuery);
  const market = await src.market(house.key);
  const row = resolveItem(market, item);
  const h = await src.history(house.key, row.id, hours);

  const s = h.series ?? ({ t: [] } as unknown as typeof h.series);
  const hourly = (s.t ?? []).map((t, i) => ({
    at: iso(t),
    cheapest: s.ask?.[i] ?? null,
    median: s.median?.[i] ?? null,
    sold: s.sold?.[i] ?? null,
  }));
  const asks = hourly.map((p) => p.cheapest).filter((x): x is number => x != null && x > 0);
  const totalSold = hourly.reduce((a, p) => a + (p.sold ?? 0), 0);

  const df = h.daily?.f ?? [];
  const col = (r: (number | null)[], n: string) => (df.indexOf(n) >= 0 ? r[df.indexOf(n)] : null);
  const daily = (h.daily?.rows ?? []).slice(-60).map((r) => ({
    day: iso(col(r, 'd'))?.slice(0, 10) ?? null,
    low: col(r, 'low'),
    close: col(r, 'close'),
    high: col(r, 'high'),
  }));

  const oAsk = h.of?.indexOf('ask') ?? -1;
  const oVol = h.of?.indexOf('vol24') ?? -1;
  const otherHouses = (h.siblings ?? [])
    .map((x) => ({ house: houseLabel(x.house), key: x.house.key, cheapest: price(x.o && oAsk >= 0 ? x.o[oAsk] : null), soldLast24h: x.o && oVol >= 0 ? x.o[oVol] : null }))
    .filter((x) => x.cheapest);

  return {
    house: describeHouse(house),
    item: marketSummary(row),
    range,
    note: 'Prices are in copper (10000 = 1g) unless shown as text. Sales are inferred from snapshot changes, so treat them as a floor.',
    summary: {
      cheapestNow: price(row.ask),
      lowest: price(asks.length ? Math.min(...asks) : null),
      highest: price(asks.length ? Math.max(...asks) : null),
      average: price(asks.length ? asks.reduce((a, b) => a + b, 0) / asks.length : null),
      firstInRange: price(asks[0] ?? null),
      unitsSold: totalSold,
    },
    hourly: thin(hourly, 72),
    daily,
    orderBook: (h.book ?? []).slice(0, 10).map(([p, units, auctions]) => ({ price: price(p), units, auctions })),
    otherHouses,
  };
}

// ---------- crafting ----------

export interface CraftQuery {
  house: string;
  profession?: string;
  search?: string;
  minSold24h?: number;
  basis?: PriceBasis;
  cutPercent?: number;
  sort?: 'profit' | 'margin';
  limit?: number;
}

export async function topCrafts(src: Source, q: CraftQuery) {
  const house = await resolveHouse(src, q.house);
  const [market, data] = await Promise.all([src.market(house.key), src.recipes()]);
  const cut = q.cutPercent != null && q.cutPercent >= 0 && q.cutPercent < 100 ? q.cutPercent / 100 : defaultCut(house.faction);
  const basis: PriceBasis = q.basis === 'median' ? 'median' : 'ask';
  const prof = q.profession?.trim().toLowerCase();
  const term = q.search?.trim().toLowerCase();
  const minSold = q.minSold24h ?? 1;
  const professions = [...new Set(data.recipes.map((r) => r.prof))].sort();

  if (prof && !professions.some((p) => p.toLowerCase() === prof))
    throw new UserError(`Unknown profession "${q.profession}". Options: ${professions.join(', ')}`);

  const rows = allProfits(data, market.rows, { cut, basis })
    .filter((p) => p.sellable && p.profit != null && p.profit > 0)
    .filter((p) => !prof || p.recipe.prof.toLowerCase() === prof)
    .filter((p) => !term || p.name.toLowerCase().includes(term) || p.recipe.name.toLowerCase().includes(term))
    .filter((p) => (p.vol24 ?? 0) >= minSold);
  const sort = q.sort === 'margin' ? 'margin' : 'profit';
  rows.sort((a, b) => (sort === 'margin' ? b.margin! - a.margin! : b.profit! - a.profit!));
  const n = clamp(q.limit, 1, 50, 15);

  return {
    house: describeHouse(house),
    snapshot: iso(market.t),
    assumptions: {
      ahCutPercent: Math.round(cut * 1000) / 10,
      priceBasis: basis === 'median' ? 'median listing' : 'cheapest listing',
      reagents: 'cheaper of auction house or vendor',
      minSold24h: minSold,
    },
    professions,
    totalProfitable: rows.length,
    crafts: rows.slice(0, n).map((p) => ({
      recipe: p.recipe.name,
      recipeId: p.recipe.id,
      profession: p.recipe.prof,
      makes: { id: p.recipe.item, name: p.name, quantity: p.recipe.qty || 1 },
      cost: price(p.cost),
      salePricePerUnit: price(p.salePrice),
      revenueAfterCut: price(p.revenue),
      profit: price(p.profit),
      marginPercent: p.margin == null ? null : Math.round(p.margin * 1000) / 10,
      soldLast24h: p.vol24,
      salesAreEstimates: p.gear,
      reagents: p.reagents.map((r) => ({ id: r.id, name: r.name, quantity: r.qty, unitPrice: price(r.unit), from: r.source })),
    })),
  };
}

// ---------- vendor arbitrage ----------

export interface FlipQuery {
  house: string;
  mode?: ArbMode;
  minSold24h?: number;
  cutPercent?: number;
  limit?: number;
}

/** How many "sell to a vendor" candidates to check on Wowhead per request. */
const VERIFY_MAX = 30;

export async function vendorFlips(src: Source, q: FlipQuery) {
  const house = await resolveHouse(src, q.house);
  const [market, data] = await Promise.all([src.market(house.key), src.recipes()]);
  const cut = q.cutPercent != null && q.cutPercent >= 0 && q.cutPercent < 100 ? q.cutPercent / 100 : defaultCut(house.faction);
  const mode: ArbMode = q.mode === 'toVendor' ? 'toVendor' : 'toAh';
  const minSold = q.minSold24h ?? (mode === 'toAh' ? 1 : 0);
  const n = clamp(q.limit, 1, 50, 15);

  let rows = vendorArbitrage(market.rows, data, mode, cut).filter((a) => (a.row.vol24 ?? 0) >= minSold);

  if (mode === 'toVendor') {
    // The auction data's vendor price is wrong for some items, so check the best candidates on Wowhead.
    const checked = new Map<number, number>();
    const top = [...rows].sort((a, b) => b.profit * (b.row.listed ?? 1) - a.profit * (a.row.listed ?? 1)).slice(0, VERIFY_MAX);
    await Promise.all(
      top.map(async (a) => {
        const v = await src.vendorSell(a.row.id);
        if (v != null) checked.set(a.row.id, v);
      }),
    );
    rows = vendorArbitrage(market.rows, data, mode, cut, false, (id) => checked.get(id))
      .filter((a) => (a.row.vol24 ?? 0) >= minSold)
      .filter((a) => a.verified);
  }

  rows.sort((a, b) => b.profit - a.profit);
  return {
    house: describeHouse(house),
    snapshot: iso(market.t),
    mode,
    explanation:
      mode === 'toAh'
        ? 'Buy from a vendor, sell on the auction house. Sale price is the cheapest listing minus the AH cut.'
        : 'Buy the cheapest auction, sell it to a vendor. Vendor prices are checked against Wowhead; unchecked items are left out.',
    ahCutPercent: Math.round(cut * 1000) / 10,
    total: rows.length,
    flips: rows.slice(0, n).map((a) => ({
      id: a.row.id,
      name: a.row.name,
      buy: price(a.buy),
      sell: price(a.sell),
      profitPerUnit: price(a.profit),
      marginPercent: Math.round(a.margin * 1000) / 10,
      unitsListed: a.row.listed,
      soldLast24h: a.row.vol24,
    })),
  };
}

// ---------- search / fetch (the pair ChatGPT connectors and deep research look for) ----------

export const SITE = 'https://patrickpoulin.github.io/ahwow/';
const DEFAULT_HOUSE = 'us normal alliance';

/** Splits "linen cloth eu pvp horde" into house words and item words. */
async function splitQuery(src: Source, query: string): Promise<{ house: House; houseGiven: boolean; itemText: string }> {
  const all = await src.houses();
  const regions = new Set(all.map((h) => h.region.toLowerCase()));
  const keys = new Set(all.map((h) => h.key.toLowerCase()));
  const isHouseWord = (w: string) => keys.has(w) || regions.has(w) || !!RULESET_WORDS[w] || (w.length > 1 && !!FACTIONS[w]);
  const words = query
    .toLowerCase()
    .replace(/role[\s-]?play/g, 'roleplay')
    .replace(/roleplay[\s-]?pvp|\brp[\s-]?pvp\b/g, 'rppvp')
    .split(/\s+/)
    .filter(Boolean);
  const houseWords = words.filter(isHouseWord);
  const itemText = words.filter((w) => !isHouseWord(w)).join(' ');
  const house = await resolveHouse(src, houseWords.length ? houseWords.join(' ') : DEFAULT_HOUSE);
  return { house, houseGiven: houseWords.length > 0, itemText };
}

export async function searchDocs(src: Source, query: string) {
  const { house, itemText } = await splitQuery(src, query ?? '');
  if (!itemText) return { results: [] };
  const market = await src.market(house.key);
  return {
    results: search(market, itemText)
      .slice(0, 10)
      .map((r) => ({
        id: `${house.key}:${r.id}`,
        title: `${r.name}: ${price(r.ask)?.text ?? 'not listed'} (${houseLabel(house)})`,
        url: `${SITE}#/item/${r.id}`,
      })),
  };
}

export async function fetchDoc(src: Source, id: string) {
  const m = /^([a-z]+-\d+-\d+):(\d+)$/i.exec((id ?? '').trim());
  if (!m) throw new UserError(`Unknown id "${id}". Ids come from search and look like "us-2-111:2589".`);
  const history = await getHistory(src, m[1], Number(m[2]), '7d');
  return {
    id,
    title: `${history.item.name} at ${history.house.label}`,
    text: JSON.stringify(history),
    url: `${SITE}#/item/${history.item.id}`,
    metadata: { house: history.house.key, itemId: String(history.item.id) },
  };
}
