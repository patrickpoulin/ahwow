// Crafting profit math. Pure functions so they are easy to test.

import type { MarketRow, Recipe, RecipeData } from './data';

export type PriceBasis = 'ask' | 'median';

export interface ProfitOptions {
  /** Auction house cut taken from each sale, as a fraction (0.05 = 5%). */
  cut: number;
  /** Which listed price to use for buying reagents and selling the result. */
  basis: PriceBasis;
}

export type ReagentSource = 'ah' | 'vendor' | 'none';

export interface ReagentCost {
  id: number;
  name: string;
  qty: number;
  unit: number | null; // copper per unit actually used
  source: ReagentSource;
  ah: number | null;
  vendor: number | null;
  total: number | null;
}

export interface RecipeProfit {
  recipe: Recipe;
  name: string;
  reagents: ReagentCost[];
  /** Total copper to buy all reagents for one craft; null if any reagent has no price. */
  cost: number | null;
  missing: number; // reagents with no price
  /** Copper per crafted unit at the auction house. */
  salePrice: number | null;
  /** What you get back after the cut, for the whole craft (qty units). */
  revenue: number | null;
  profit: number | null;
  margin: number | null; // profit / cost
  vol24: number | null; // estimated units of the result sold in the last 24h
  gear: boolean;
  sellable: boolean; // false when the recipe makes no tradeable item (e.g. enchant spells)
}

export function priceOf(row: MarketRow | undefined, basis: PriceBasis): number | null {
  if (!row) return null;
  const p = basis === 'median' ? (row.median ?? row.ask) : row.ask;
  return p && p > 0 ? p : null;
}

/** Cheaper of buying at the auction house or from a vendor. */
export function reagentUnitCost(ah: number | null, vendor: number | null): { unit: number | null; source: ReagentSource } {
  if (ah != null && vendor != null) return ah <= vendor ? { unit: ah, source: 'ah' } : { unit: vendor, source: 'vendor' };
  if (vendor != null) return { unit: vendor, source: 'vendor' };
  if (ah != null) return { unit: ah, source: 'ah' };
  return { unit: null, source: 'none' };
}

export function recipeProfit(recipe: Recipe, data: RecipeData, market: Map<number, MarketRow>, opts: ProfitOptions): RecipeProfit {
  let cost = 0;
  let missing = 0;
  const reagents: ReagentCost[] = recipe.r.map(([id, qty]) => {
    const row = market.get(id);
    const ah = priceOf(row, opts.basis);
    const vendorRaw = data.vendor[String(id)];
    const vendor = vendorRaw != null && vendorRaw > 0 ? vendorRaw : null;
    const { unit, source } = reagentUnitCost(ah, vendor);
    const total = unit != null ? unit * qty : null;
    if (total == null) missing++;
    else cost += total;
    const name = row?.name ?? data.items[String(id)]?.name ?? `Item ${id}`;
    return { id, name, qty, unit, source, ah, vendor, total };
  });

  const outRow = recipe.item != null ? market.get(recipe.item) : undefined;
  const sellable = recipe.item != null;
  const salePrice = priceOf(outRow, opts.basis);
  const qty = recipe.qty > 0 ? recipe.qty : 1;
  const revenue = salePrice != null ? Math.floor(salePrice * qty * (1 - opts.cut)) : null;
  const totalCost = missing ? null : cost;
  const profit = revenue != null && totalCost != null ? revenue - totalCost : null;
  const margin = profit != null && totalCost ? profit / totalCost : null;
  const name =
    (recipe.item != null ? (outRow?.name ?? data.items[String(recipe.item)]?.name) : undefined) ?? recipe.name;

  return {
    recipe,
    name,
    reagents,
    cost: totalCost,
    missing,
    salePrice,
    revenue,
    profit,
    margin,
    vol24: outRow?.vol24 ?? null,
    gear: outRow?.gear ?? false,
    sellable,
  };
}

export function allProfits(data: RecipeData, market: Map<number, MarketRow>, opts: ProfitOptions): RecipeProfit[] {
  return data.recipes.map((r) => recipeProfit(r, data, market, opts));
}

/** Blizzard's cut: 5% at faction houses, 15% at the neutral (Blackwater) house. */
export function defaultCut(faction: string): number {
  return faction === 'neutral' ? 0.15 : 0.05;
}
