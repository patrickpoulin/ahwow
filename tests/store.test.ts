import { describe, expect, it } from 'vitest';
import { normalize } from '../src/store';
import { sortRows, newState, type Column } from '../src/table';

describe('normalize (import of saved data)', () => {
  it('keeps valid fields and drops junk', () => {
    const d = normalize({ settings: { house: 'us-2-110', cutPct: 7, basis: 'median' }, myRecipes: [1, 2, 2, 'x', 3.5] });
    expect(d.settings).toEqual({ house: 'us-2-110', cutPct: 7, basis: 'median' });
    expect(d.myRecipes).toEqual([1, 2]);
  });
  it('fills defaults for missing fields', () => {
    expect(normalize({})).toEqual({ version: 1, settings: { house: null, cutPct: null, basis: 'ask' }, myRecipes: [] });
  });
  it('rejects non-objects', () => {
    expect(() => normalize('nope')).toThrow();
    expect(() => normalize(null)).toThrow();
  });
});

describe('sortRows', () => {
  const cols: Column<{ v: number | null }>[] = [{ key: 'v', label: 'V', num: true, sort: (r) => r.v, cell: () => '' }];
  it('sorts and keeps empty values last in both directions', () => {
    const rows = [{ v: 2 }, { v: null }, { v: 5 }, { v: 1 }];
    expect(sortRows(rows, cols, newState('v', true)).map((r) => r.v)).toEqual([5, 2, 1, null]);
    expect(sortRows(rows, cols, newState('v', false)).map((r) => r.v)).toEqual([1, 2, 5, null]);
  });
});
