import { describe, expect, it } from 'vitest';
import type { MarketRow, RecipeData } from '../src/api';
import { vendorArbitrage } from '../src/arbitrage';

const row = (id: number, ask: number | null, sell: number): MarketRow =>
  ({ id, name: `I${id}`, q: 'COMMON', icon: '', cls: '', sub: '', sell, buy: 0, lvl: 1, ask, median: ask, listed: 10, listings: 1, open24: null, hi24: null, lo24: null, vol24: 5, value24: null, lastSoldT: null, lastSoldP: null, spark: [], vols: [], gear: false }) as MarketRow;

const market = new Map<number, MarketRow>([
  [1, row(1, 100, 5)], // vendor sells for 50 → AH 100: profit 95-50=45
  [2, row(2, 40, 5)], // vendor sells for 50 → AH 40: loss
  [3, row(3, 20, 30)], // AH 20, vendor pays 30: flip +10
  [4, row(4, null, 30)], // nothing listed
]);
const data = { recipes: [], items: {}, vendor: { '1': 50, '2': 50 } } as RecipeData;

describe('vendorArbitrage', () => {
  it('finds vendor items selling above vendor price after the cut', () => {
    const r = vendorArbitrage(market, data, 'toAh', 0.05);
    expect(r.map((a) => [a.row.id, a.buy, a.sell, a.profit])).toEqual([[1, 50, 95, 45]]);
    expect(r[0].margin).toBeCloseTo(0.9);
  });
  it('can include unprofitable rows', () => {
    expect(vendorArbitrage(market, data, 'toAh', 0.05, true).map((a) => a.row.id)).toEqual([1, 2]);
  });
  it('finds auctions listed below vendor sell price', () => {
    const r = vendorArbitrage(market, data, 'toVendor', 0.05);
    expect(r.map((a) => [a.row.id, a.buy, a.sell, a.profit])).toEqual([[3, 20, 30, 10]]);
  });
});

describe('vendor sell price corrections', () => {
  it('uses a checked price over the data and drops flips it disproves', () => {
    const r = vendorArbitrage(market, data, 'toVendor', 0.05, false, (id) => (id === 3 ? 15 : undefined));
    expect(r).toEqual([]);
    const all = vendorArbitrage(market, data, 'toVendor', 0.05, true, (id) => (id === 3 ? 15 : undefined));
    const three = all.find((a) => a.row.id === 3)!;
    expect(three).toMatchObject({ sell: 15, profit: -5, verified: true });
    expect(all.find((a) => a.row.id === 1)!.verified).toBe(false);
  });
});
