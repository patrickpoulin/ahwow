// Shared app state: which house is selected, and the loaded data for it.

import { fetchHouses, fetchMarket, fetchRecipes, type House, type Market, type RecipeData } from './api';
import { defaultCut, type ProfitOptions } from './profit';
import { store } from './store';

export interface Ctx {
  houses: House[];
  house: House;
  recipes: RecipeData;
  market: Market;
  opts: ProfitOptions;
  /** recipe ids by crafted item id, and by reagent item id */
  makes: Map<number, number[]>;
  usedIn: Map<number, number[]>;
}

let houses: House[] | null = null;
let recipes: RecipeData | null = null;
const markets = new Map<string, Market>();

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

export function profitOptions(house: House): ProfitOptions {
  const s = store.get().settings;
  return { cut: s.cutPct != null ? s.cutPct / 100 : defaultCut(house.faction), basis: s.basis };
}

function index(data: RecipeData) {
  const makes = new Map<number, number[]>();
  const usedIn = new Map<number, number[]>();
  for (const r of data.recipes) {
    if (r.item != null) makes.set(r.item, [...(makes.get(r.item) ?? []), r.id]);
    for (const [id] of r.r) usedIn.set(id, [...(usedIn.get(id) ?? []), r.id]);
  }
  return { makes, usedIn };
}

let indexes: ReturnType<typeof index> | null = null;

export async function loadHouses(): Promise<House[]> {
  houses ??= await fetchHouses();
  return houses;
}

export async function loadCtx(force = false): Promise<Ctx> {
  const hs = await loadHouses();
  const key = store.get().settings.house;
  const house = hs.find((h) => h.key === key);
  if (!house) throw new NoHouseError();
  if (!recipes) {
    recipes = await fetchRecipes();
    indexes = index(recipes);
  }
  let market = markets.get(house.key);
  if (!market || force) {
    market = await fetchMarket(house.key);
    markets.set(house.key, market);
  }
  return { houses: hs, house, recipes, market, opts: profitOptions(house), ...indexes! };
}

/** Drop the cached market so the next load fetches the latest snapshot. */
export function invalidateMarket(key: string) {
  markets.delete(key);
}

export class NoHouseError extends Error {
  constructor() {
    super('No auction house selected');
  }
}
