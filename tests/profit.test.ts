import { describe, expect, it } from 'vitest';
import { decodeOverview, type MarketRow, type RecipeData } from '../src/api';
import { allProfits, defaultCut, recipeProfit, reagentUnitCost } from '../src/profit';

// Shapes copied from the live API (Dec 2026): overview rows are compact arrays indexed by `f`.
const F = ['ask', 'ask2', 'listed', 'listings', 'depth5', 'median', 'open24', 'open7d', 'hi24', 'lo24', 'vol24', 'value24', 'added24', 'cancelled24', 'expired24', 'avgListed24', 'flowHours', 'sure24', 'lastSoldT', 'lastSoldP'];
const row = (id: number, name: string, ask: number | null, median: number | null, vol24: number | null, extra: Partial<{ nc: number }> = {}) => ({
  id, name, q: 'COMMON', icon: '', cls: 'Trade Goods', sub: 'Cloth', sell: 1, buy: 4, lvl: 5,
  o: [ask, null, 100, 10, 50, median, ask, ask, ask, ask, vol24, null, 0, 0, 0, 0, 24, 0, null, null],
  s: [1, 2, 3], v: [4, 5, 6], ...extra,
});

const market = decodeOverview({
  house: { key: 'us-2-110', faction: 'alliance' } as never,
  t: 1797024591000,
  f: F,
  items: [
    row(2589, 'Linen Cloth', 25, 35, 65956),
    row(2996, 'Bolt of Linen Cloth', 200, 220, 900),
    row(2320, 'Coarse Thread', 30, 30, 10),
    row(2570, 'Linen Shirt', 1000, 1200, 3, { nc: 1 }),
  ],
}).rows;

const data: RecipeData = {
  recipes: [
    { id: 1, name: 'Bolt of Linen Cloth', prof: 'Tailoring', cat: 'Cloth', item: 2996, qty: 1, r: [[2589, 2]] },
    { id: 2, name: 'Linen Shirt', prof: 'Tailoring', cat: 'Shirts', item: 2570, qty: 1, r: [[2996, 1], [2320, 1]] },
    { id: 3, name: 'Two Bolts', prof: 'Tailoring', cat: 'Cloth', item: 2996, qty: 2, r: [[2589, 3]] },
    { id: 4, name: 'Mystery', prof: 'Tailoring', cat: 'X', item: 2996, qty: 1, r: [[99999, 1]] },
    { id: 5, name: 'Enchant Bracer', prof: 'Enchanting', cat: 'Bracer', item: null, qty: 1, r: [[2589, 1]] },
  ],
  items: { '99999': { id: 99999, name: 'Unobtainium', q: 'RARE', icon: '', cls: '', sub: '', sell: 0, buy: 0, lvl: 1 } },
  vendor: { '2320': 10 }, // Coarse Thread is cheaper from a vendor
};

const ask5 = { cut: 0.05, basis: 'ask' as const };

describe('decodeOverview', () => {
  it('maps compact rows to named fields', () => {
    const r = market.get(2589) as MarketRow;
    expect(r.ask).toBe(25);
    expect(r.median).toBe(35);
    expect(r.vol24).toBe(65956);
    expect(r.spark).toEqual([1, 2, 3]);
    expect(r.gear).toBe(false);
    expect(market.get(2570)!.gear).toBe(true);
  });
});

describe('reagentUnitCost', () => {
  it('picks the cheaper source', () => {
    expect(reagentUnitCost(30, 10)).toEqual({ unit: 10, source: 'vendor' });
    expect(reagentUnitCost(5, 10)).toEqual({ unit: 5, source: 'ah' });
    expect(reagentUnitCost(null, 10)).toEqual({ unit: 10, source: 'vendor' });
    expect(reagentUnitCost(null, null)).toEqual({ unit: null, source: 'none' });
  });
});

describe('recipeProfit', () => {
  it('computes cost, revenue after cut, profit and margin', () => {
    const p = recipeProfit(data.recipes[0], data, market, ask5);
    expect(p.cost).toBe(50); // 2 × 25c
    expect(p.revenue).toBe(190); // 200c − 5%
    expect(p.profit).toBe(140);
    expect(p.margin).toBeCloseTo(2.8);
    expect(p.vol24).toBe(900);
  });

  it('uses vendor price when cheaper and flags gear', () => {
    const p = recipeProfit(data.recipes[1], data, market, ask5);
    expect(p.reagents[1]).toMatchObject({ source: 'vendor', unit: 10 });
    expect(p.cost).toBe(210);
    expect(p.profit).toBe(950 - 210);
    expect(p.gear).toBe(true);
  });

  it('multiplies by the number of units made', () => {
    const p = recipeProfit(data.recipes[2], data, market, ask5);
    expect(p.revenue).toBe(380);
    expect(p.profit).toBe(380 - 75);
  });

  it('leaves profit empty when a reagent has no price', () => {
    const p = recipeProfit(data.recipes[3], data, market, ask5);
    expect(p.missing).toBe(1);
    expect(p.cost).toBeNull();
    expect(p.profit).toBeNull();
    expect(p.reagents[0].name).toBe('Unobtainium');
  });

  it('marks recipes that make no item as not sellable', () => {
    const p = recipeProfit(data.recipes[4], data, market, ask5);
    expect(p.sellable).toBe(false);
    expect(p.profit).toBeNull();
  });

  it('can price by median instead of cheapest', () => {
    const p = recipeProfit(data.recipes[0], data, market, { cut: 0.05, basis: 'median' });
    expect(p.cost).toBe(70);
    expect(p.revenue).toBe(209);
  });

  it('prices every recipe', () => {
    expect(allProfits(data, market, ask5)).toHaveLength(5);
  });
});

describe('defaultCut', () => {
  it('is 5% at faction houses and 15% at Blackwater', () => {
    expect(defaultCut('alliance')).toBe(0.05);
    expect(defaultCut('horde')).toBe(0.05);
    expect(defaultCut('neutral')).toBe(0.15);
  });
});
