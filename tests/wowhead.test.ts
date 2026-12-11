import { describe, expect, it } from 'vitest';
import { parseSellPrice } from '../src/wowhead';

describe('parseSellPrice', () => {
  it('reads gold, silver and copper from a Wowhead tooltip', () => {
    const html = '<div class="whtt-sellprice">Sell Price: <span class="moneygold">2</span> <span class="moneysilver">50</span> <span class="moneycopper">7</span></div>';
    expect(parseSellPrice(html)).toBe(25007);
  });
  it('handles silver only', () => {
    expect(parseSellPrice('<div>Sell Price: <span class="moneysilver">50</span></div>')).toBe(5000);
  });
  it('returns 0 when there is no sell price', () => {
    expect(parseSellPrice('<table><tr><td>Quest Item</td></tr></table>')).toBe(0);
  });
});
