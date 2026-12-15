// Upstream data types and decoding for the auctionhouse.tk.gg API (World of Warcraft: Forever).
// Docs: https://auctionhouse.tk.gg/data/  ·  Prices are integer copper; times are UTC ms.
// No browser APIs here: this module is shared with the MCP server in mcp/.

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

export interface RawOverview {
  house: House;
  t: number;
  f: string[];
  items: (ItemInfo & { o: (number | null)[]; s?: number[]; v?: number[]; nc?: number })[];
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

/**
 * The API labels every house "Normal" and tells the realm rulesets apart only by `grp`.
 * Mapped by matching listing totals against auctionhouse.tk.gg's own ruleset tabs (Dec 2026).
 * Listed in the order the picker shows them.
 */
export const RULESETS: { grp: number; name: string }[] = [
  { grp: 2, name: 'Normal' },
  { grp: 1, name: 'PvP' },
  { grp: 4, name: 'Roleplay' },
  { grp: 5, name: 'Roleplay PvP' },
  { grp: 3, name: 'Hardcore' },
];

export function rulesetName(h: House): string {
  return RULESETS.find((r) => r.grp === h.grp)?.name ?? `${h.ruleset_name} ${h.grp}`;
}

export function houseLabel(h: House): string {
  const side = h.faction === 'neutral' ? 'Blackwater (neutral)' : h.faction === 'alliance' ? 'Alliance' : 'Horde';
  return `${h.region.toUpperCase()} · ${rulesetName(h)} · ${side}`;
}
