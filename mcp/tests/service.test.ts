import { describe, expect, it } from 'vitest';
import { fetchDoc, findItems, getHistory, getPrice, listHouses, resolveHouse, searchDocs, topCrafts, UserError, vendorFlips } from '../src/service';
import { gold } from '../src/money';
import { FakeSource } from './fake';

const src = new FakeSource();

describe('gold', () => {
  it('formats copper', () => {
    expect(gold(123456)).toBe('12g 34s 56c');
    expect(gold(5000)).toBe('50s');
    expect(gold(0)).toBe('0c');
    expect(gold(-250)).toBe('-2s 50c');
    expect(gold(null)).toBeNull();
  });
});

describe('houses', () => {
  it('lists and filters by region', async () => {
    expect((await listHouses(src)).count).toBe(5);
    expect((await listHouses(src, 'EU')).houses.map((h) => h.key)).toEqual(['eu-2-2']);
  });
  it('resolves keys and plain words', async () => {
    expect((await resolveHouse(src, 'us-2-6')).key).toBe('us-2-6');
    expect((await resolveHouse(src, 'US PvP Alliance')).key).toBe('us-1-2');
    expect((await resolveHouse(src, 'us blackwater')).key).toBe('us-2-7');
  });
  it('assumes the Normal ruleset when none is given', async () => {
    expect((await resolveHouse(src, 'us alliance')).key).toBe('us-2-2');
  });
  it('explains ambiguous or unknown houses', async () => {
    await expect(resolveHouse(src, 'eu horde')).rejects.toThrow(UserError);
    await expect(resolveHouse(src, 'alliance')).rejects.toThrow(/matches 3/);
    await expect(resolveHouse(src, 'narnia')).rejects.toThrow(/No auction house/);
  });
});

describe('items', () => {
  it('finds items by name, best match first', async () => {
    const r = await findItems(src, 'us alliance', 'healing');
    expect(r.items.map((i) => i.name)).toEqual(['Healing Potion', 'Minor Healing Potion']);
  });
  it('prices one item by name or id', async () => {
    const r = await getPrice(src, 'us alliance', 'minor healing potion');
    expect(r.item.id).toBe(3);
    expect(r.item.cheapest).toEqual({ copper: 200, text: '2s' });
    expect(r.item.change24hPercent).toBe(100);
    expect((await getPrice(src, 'us alliance', 7)).item.name).toBe('Mild Spices');
  });
  it('prefers the exact name and lists options when unsure', async () => {
    expect((await getPrice(src, 'us alliance', 'Healing Potion')).item.id).toBe(8);
    await expect(getPrice(src, 'us alliance', 'potion')).rejects.toThrow(/Healing Potion \[8\]/);
  });
  it('summarises history', async () => {
    const r = await getHistory(src, 'us alliance', 3, '24h');
    expect(src.calls).toContain('history:us-2-2:3:24');
    expect(r.summary.lowest?.copper).toBe(100);
    expect(r.summary.highest?.copper).toBe(200);
    expect(r.summary.unitsSold).toBe(6);
    expect(r.daily[1]).toEqual({ day: '2026-12-02', low: 95, close: 150, high: 160 });
    expect(r.orderBook[0]).toEqual({ price: { copper: 200, text: '2s' }, units: 5, auctions: 1 });
    expect(r.otherHouses[0]).toMatchObject({ key: 'us-2-6', cheapest: { copper: 180 }, soldLast24h: 7 });
    await expect(getHistory(src, 'us alliance', 3, '1y')).rejects.toThrow(/range/);
  });
});

describe('crafts', () => {
  it('ranks profitable crafts using the shared profit math', async () => {
    const r = await topCrafts(src, { house: 'us alliance' });
    expect(r.crafts).toHaveLength(1);
    const c = r.crafts[0];
    expect(c.recipe).toBe('Minor Healing Potion');
    expect(c.cost?.copper).toBe(14); // Peacebloom 10 on the AH + Empty Vial 4 from a vendor
    expect(c.revenueAfterCut?.copper).toBe(190);
    expect(c.profit?.copper).toBe(176);
    expect(c.reagents.find((x) => x.id === 2)?.from).toBe('vendor');
  });
  it('uses the 15% cut at Blackwater and honours overrides', async () => {
    expect((await topCrafts(src, { house: 'us blackwater' })).crafts[0].profit?.copper).toBe(170 - 14);
    expect((await topCrafts(src, { house: 'us alliance', cutPercent: 0 })).crafts[0].profit?.copper).toBe(186);
  });
  it('filters by profession and rejects unknown ones', async () => {
    expect((await topCrafts(src, { house: 'us alliance', profession: 'tailoring' })).crafts).toHaveLength(0);
    await expect(topCrafts(src, { house: 'us alliance', profession: 'Cooking' })).rejects.toThrow(/Alchemy/);
  });
});

describe('vendor flips', () => {
  it('finds vendor items worth more on the AH', async () => {
    const r = await vendorFlips(src, { house: 'us alliance' });
    expect(r.flips.map((f) => [f.name, f.buy?.copper, f.sell?.copper, f.profitPerUnit?.copper])).toEqual([
      ['Mild Spices', 100, 285, 185],
      ['Empty Vial', 4, 38, 34],
    ]);
  });
  it('only suggests selling to a vendor when Wowhead confirms the price', async () => {
    const r = await vendorFlips(src, { house: 'us alliance', mode: 'toVendor' });
    expect(r.flips.map((f) => [f.name, f.profitPerUnit?.copper])).toEqual([['Copper Bar', 10]]);
  });
});

describe('search and fetch', () => {
  it('defaults to US Normal Alliance and reads the house out of the query', async () => {
    expect((await searchDocs(src, 'spices')).results[0].id).toBe('us-2-2:7');
    expect((await searchDocs(src, 'spices eu alliance')).results[0].id).toBe('eu-2-2:7');
    expect((await searchDocs(src, 'Mild Spices us pvp alliance')).results[0].id).toBe('us-1-2:7');
  });
  it('keeps short words in item names', async () => {
    // "a" and "h" are faction shorthands for house keys, but not inside a search
    expect((await searchDocs(src, 'a')).results.length).toBeGreaterThan(0);
  });
  it('returns nothing for a house with no item words', async () => {
    expect((await searchDocs(src, 'us horde')).results).toEqual([]);
  });
  it('rejects malformed ids', async () => {
    await expect(fetchDoc(src, 'linen')).rejects.toThrow(/look like/);
  });
});
