import { decodeOverview, type House, type ItemHistory, type RawOverview, type RecipeData } from '../../src/data';
import type { Source } from '../src/source';

const house = (key: string, region: string, grp: number, faction: string): House => ({
  key, region, ruleset: 0, ruleset_name: 'Normal', house: 0, name: key, faction, grp, snapshot: 1_765_000_000_000, listings: 100, items: 10, sold: 0, traded: 0,
});

export const HOUSES: House[] = [
  house('us-2-2', 'us', 2, 'alliance'),
  house('us-2-6', 'us', 2, 'horde'),
  house('us-2-7', 'us', 2, 'neutral'),
  house('us-1-2', 'us', 1, 'alliance'),
  house('eu-2-2', 'eu', 2, 'alliance'),
];

const info = (id: number, name: string, sell = 0) => ({ id, name, q: 'COMMON', icon: '', cls: 'Trade Goods', sub: '', sell, buy: 0, lvl: 1 });
const F = ['ask', 'median', 'listed', 'listings', 'open24', 'hi24', 'lo24', 'vol24', 'value24', 'lastSoldT', 'lastSoldP'];
const o = (ask: number | null, vol24: number, listed = 10, open24: number | null = ask) => [ask, ask, listed, 2, open24, ask, ask, vol24, null, null, null];

export const RAW: RawOverview = {
  house: HOUSES[0],
  t: 1_765_000_000_000,
  f: F,
  items: [
    { ...info(1, 'Peacebloom'), o: o(10, 50) },
    { ...info(2, 'Empty Vial'), o: o(40, 5) },
    { ...info(3, 'Minor Healing Potion'), o: o(200, 20, 10, 100) },
    { ...info(4, 'Linen Cloth'), o: o(20, 100) },
    { ...info(5, 'Copper Bar', 30), o: o(20, 3) }, // listed below vendor sell (30): flip, if Wowhead agrees
    { ...info(6, 'Rough Stone', 500), o: o(20, 3) }, // data says vendor pays 500, Wowhead says 5
    { ...info(7, 'Mild Spices'), o: o(300, 4) }, // vendor sells for 100 → AH 300
    { ...info(8, 'Healing Potion'), o: o(500, 2) },
  ],
};

export const RECIPES: RecipeData = {
  recipes: [
    { id: 100, name: 'Minor Healing Potion', prof: 'Alchemy', cat: '', item: 3, qty: 1, r: [[1, 1], [2, 1]] }, // cost 10 + 40 (AH) → vendor vial 4 → 14; sale 200*0.95=190 → +176
    { id: 101, name: 'Bolt of Linen', prof: 'Tailoring', cat: '', item: 4, qty: 1, r: [[4, 2]] }, // cost 40, sale 19 → loss
    { id: 102, name: 'Enchant Bracer', prof: 'Enchanting', cat: '', item: null, qty: 1, r: [[1, 1]] },
  ],
  items: {},
  vendor: { '2': 4, '7': 100 },
};

export class FakeSource implements Source {
  calls: string[] = [];
  async houses() {
    return HOUSES;
  }
  async recipes() {
    return RECIPES;
  }
  async market(key: string) {
    this.calls.push(`market:${key}`);
    return decodeOverview({ ...RAW, house: HOUSES.find((h) => h.key === key)! });
  }
  async history(key: string, id: number, hours: number): Promise<ItemHistory> {
    this.calls.push(`history:${key}:${id}:${hours}`);
    const t0 = RAW.t - 3 * 3600_000;
    return {
      item: info(id, 'x'),
      f: [],
      series: { t: [t0, t0 + 3600_000, t0 + 7200_000], ask: [100, 150, 200], median: [110, 160, 210], sold: [1, 2, 3] },
      trades: [],
      book: [[200, 5, 1], [210, 3, 2]],
      bookMore: 0,
      daily: { f: ['d', 'low', 'close', 'high'], rows: [[Date.UTC(2026, 11, 1), 90, 100, 120], [Date.UTC(2026, 11, 2), 95, 150, 160]] },
      siblings: [{ house: HOUSES[1], o: [180, 170, 5, 1, null, null, null, 7] }],
      of: ['ask', 'median', 'listed', 'listings', 'open24', 'hi24', 'lo24', 'vol24'],
    };
  }
  async vendorSell(id: number) {
    return ({ 5: 30, 6: 5 } as Record<number, number>)[id] ?? null;
  }
}
