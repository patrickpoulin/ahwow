// Market browser: every item at the selected house, filterable and sortable.

import type { MarketRow } from '../api';
import type { Ctx } from '../app';
import { download, esc, itemLink, money, num, pct, sparkline, toCsv } from '../format';
import { newState, renderTable, tableCsv, type Column } from '../table';

const QUALITIES = ['POOR', 'COMMON', 'UNCOMMON', 'RARE', 'EPIC', 'LEGENDARY'];

const f = { q: '', cls: '', sub: '', quality: '', minPrice: 0, maxPrice: 0, minVol: 0, craftable: false, reagent: false };
const t = newState('value24');

export function change24(r: MarketRow): number | null {
  return r.ask != null && r.open24 ? (r.ask - r.open24) / r.open24 : null;
}

export function renderMarket(el: HTMLElement, ctx: Ctx) {
  const rows = [...ctx.market.rows.values()];
  const classes = [...new Set(rows.map((r) => r.cls))].sort();
  const subsFor = (cls: string) => [...new Set(rows.filter((r) => r.cls === cls).map((r) => r.sub))].sort();

  el.innerHTML = `
    <section class="intro">
      <h2>Auction Hall</h2>
      <p>Every item listed at <b>${esc(ctx.market.house.name)}</b> in the latest snapshot. “Sold/24h” is estimated from snapshot changes, so treat it as a floor. Click an item for its price history.</p>
    </section>
    <section class="filters">
      <label>Search <input id="m-q" type="search" value="${esc(f.q)}" placeholder="Item name"></label>
      <label>Type <select id="m-cls"><option value="">All</option>${classes
        .map((c) => `<option ${c === f.cls ? 'selected' : ''}>${esc(c)}</option>`)
        .join('')}</select></label>
      <label>Subtype <select id="m-sub"><option value="">All</option>${(f.cls ? subsFor(f.cls) : [])
        .map((s) => `<option ${s === f.sub ? 'selected' : ''}>${esc(s)}</option>`)
        .join('')}</select></label>
      <label>Quality <select id="m-qual"><option value="">All</option>${QUALITIES.map(
        (q) => `<option value="${q}" ${q === f.quality ? 'selected' : ''}>${q[0] + q.slice(1).toLowerCase()}</option>`,
      ).join('')}</select></label>
      <label>Price (g) <span class="pair"><input id="m-minp" type="number" min="0" step="0.01" value="${f.minPrice || ''}" placeholder="min"><input id="m-maxp" type="number" min="0" step="0.01" value="${f.maxPrice || ''}" placeholder="max"></span></label>
      <label>Min sold/24h <input id="m-minv" type="number" min="0" value="${f.minVol || ''}" placeholder="any"></label>
      <label class="check"><input id="m-craft" type="checkbox" ${f.craftable ? 'checked' : ''}> Craftable</label>
      <label class="check"><input id="m-reag" type="checkbox" ${f.reagent ? 'checked' : ''}> Used in recipes</label>
      <button id="m-csv">Download CSV</button>
    </section>
    <div id="tbl"></div>`;

  const cols: Column<MarketRow>[] = [
    {
      key: 'name',
      label: 'Item',
      sort: (r) => r.name,
      csv: (r) => r.name,
      cell: (r) =>
        `${r.icon ? `<img class="icon" src="${esc(r.icon)}" alt="" loading="lazy">` : ''}${itemLink(r.id, r.name, r.q)}${
          ctx.makes.has(r.id) ? ` <span class="craft" data-recipe="${ctx.makes.get(r.id)![0]}" aria-label="Reagents">⚒</span>` : ''
        }${
          r.gear ? ' <span class="tag" title="Sales of gear are rough estimates">gear</span>' : ''
        }`,
    },
    { key: 'type', label: 'Type', sort: (r) => `${r.cls} ${r.sub}`, csv: (r) => `${r.cls} / ${r.sub}`, cell: (r) => `${esc(r.cls)} <span class="muted">${esc(r.sub)}</span>` },
    { key: 'ask', label: 'Cheapest', num: true, sort: (r) => r.ask, csv: (r) => r.ask, cell: (r) => money(r.ask) },
    { key: 'median', label: 'Median', num: true, title: 'Unit-weighted median listed price', sort: (r) => r.median, csv: (r) => r.median, cell: (r) => money(r.median) },
    { key: 'chg', label: '24h', num: true, title: 'Cheapest price now vs 24 hours ago', sort: change24, csv: (r) => change24(r), cell: (r) => pct(change24(r)) },
    { key: 'spark', label: 'Last 24h', cell: (r) => sparkline(r.spark) },
    { key: 'listed', label: 'Listed', num: true, sort: (r) => r.listed, csv: (r) => r.listed, cell: (r) => num(r.listed) },
    { key: 'vol24', label: 'Sold/24h', num: true, sort: (r) => r.vol24, csv: (r) => r.vol24, cell: (r) => num(r.vol24) },
    { key: 'value24', label: 'Traded/24h', num: true, title: 'Gold paid in the last 24 hours (estimated)', sort: (r) => r.value24, csv: (r) => r.value24, cell: (r) => money(r.value24) },
  ];

  const filtered = () => {
    const q = f.q.toLowerCase();
    return rows.filter(
      (r) =>
        (!q || r.name.toLowerCase().includes(q)) &&
        (!f.cls || r.cls === f.cls) &&
        (!f.sub || r.sub === f.sub) &&
        (!f.quality || r.q === f.quality) &&
        (!f.minPrice || (r.ask ?? 0) >= f.minPrice * 10000) &&
        (!f.maxPrice || (r.ask != null && r.ask <= f.maxPrice * 10000)) &&
        (!f.minVol || (r.vol24 ?? 0) >= f.minVol) &&
        (!f.craftable || ctx.makes.has(r.id)) &&
        (!f.reagent || ctx.usedIn.has(r.id)),
    );
  };

  const tbl = el.querySelector<HTMLElement>('#tbl')!;
  const draw = (): void => {
    renderTable(tbl, filtered(), cols, t, { onChange: draw });
  };
  draw();

  const bind = (id: string, ev: string, fn: (v: HTMLInputElement) => void, rerender = false) =>
    el.querySelector<HTMLInputElement>(id)?.addEventListener(ev, (e) => {
      fn(e.target as HTMLInputElement);
      t.limit = 200;
      rerender ? renderMarket(el, ctx) : draw();
    });
  bind('#m-q', 'input', (v) => (f.q = v.value.trim()));
  bind(
    '#m-cls',
    'change',
    (v) => {
      f.cls = v.value;
      f.sub = '';
    },
    true,
  );
  bind('#m-sub', 'change', (v) => (f.sub = v.value));
  bind('#m-qual', 'change', (v) => (f.quality = v.value));
  bind('#m-minp', 'input', (v) => (f.minPrice = Number(v.value) || 0));
  bind('#m-maxp', 'input', (v) => (f.maxPrice = Number(v.value) || 0));
  bind('#m-minv', 'input', (v) => (f.minVol = Number(v.value) || 0));
  bind('#m-craft', 'change', (v) => (f.craftable = v.checked));
  bind('#m-reag', 'change', (v) => (f.reagent = v.checked));
  el.querySelector('#m-csv')?.addEventListener('click', () =>
    download(`market-${ctx.house.key}.csv`, toCsv(tableCsv(filtered(), cols)), 'text/csv'),
  );
}
