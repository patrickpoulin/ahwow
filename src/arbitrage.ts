// Vendor arbitrage math. Pure functions so they are easy to test.

import type { MarketRow, RecipeData } from './data';

export type ArbMode = 'toAh' | 'toVendor';

export interface ArbRow {
  row: MarketRow;
  buy: number; // copper per unit you pay
  sell: number; // copper per unit you get back (after the AH cut when selling on the AH)
  profit: number; // per unit
  margin: number; // profit / buy
  verified: boolean; // sell price confirmed by an override source
}

/**
 * toAh: buy from a vendor, sell at the auction house (after the cut).
 * toVendor: buy the cheapest auction, sell it to a vendor.
 * Only rows with a positive profit are returned unless `all` is set.
 */
export function vendorArbitrage(
  market: Map<number, MarketRow>,
  data: RecipeData,
  mode: ArbMode,
  cut: number,
  all = false,
  /** Checked vendor sell prices (e.g. from Wowhead) that replace the data's own. */
  sellOverride?: (id: number) => number | undefined,
): ArbRow[] {
  const out: ArbRow[] = [];
  for (const row of market.values()) {
    if (row.ask == null || row.ask <= 0) continue;
    let buy: number;
    let sell: number;
    if (mode === 'toAh') {
      const vendor = data.vendor[String(row.id)];
      if (!vendor || vendor <= 0) continue;
      buy = vendor;
      sell = Math.floor(row.ask * (1 - cut));
    } else {
      const vendorPays = sellOverride?.(row.id) ?? row.sell;
      if (!vendorPays || vendorPays <= 0) continue;
      buy = row.ask;
      sell = vendorPays;
    }
    const profit = sell - buy;
    if (!all && profit <= 0) continue;
    const verified = mode === 'toVendor' && sellOverride?.(row.id) !== undefined;
    out.push({ row, buy, sell, profit, margin: profit / buy, verified });
  }
  return out;
}
