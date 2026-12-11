// Vendor Arbitrage: vendor prices vs what items go for in the Auction Hall.

import type { Ctx } from '../app';
import { vendorArbitrage, type ArbMode, type ArbRow } from '../arbitrage';
import { download, esc, itemLink, money, num, pct, toCsv } from '../format';
import { newState, renderTable, tableCsv, type Column } from '../table';
import { fetchSellPrice, verifiedSell } from '../wowhead';

const VERIFY_TOP = 60;

const f = { mode: 'toAh' as ArbMode, q: '', minProfit: 0, minVol: 0, all: false };
const t = newState('profit');

export function renderVendor(el: HTMLElement, ctx: Ctx) {
  const cutPct = +(ctx.opts.cut * 100).toFixed(1);
  const toAh = f.mode === 'toAh';

  el.innerHTML = `
    <section class="intro">
      <h2>Vendor Arbitrage</h2>
      <p>${
        toAh
          ? `Items a vendor sells that go for more in the Auction Hall at <b>${esc(ctx.market.house.name)}</b>. Profit is the cheapest listing minus the ${cutPct}% auction house cut, minus the vendor price. Listing deposits aren't included, and some vendor items have limited stock.`
          : `Auctions listed below what a vendor pays for the item. Buy the cheapest auction and sell it to any vendor. The auction data's vendor prices are wrong for some items, so the top ${VERIFY_TOP} are checked against Wowhead (✓) and corrected. Unchecked prices are marked “?”. Only the cheapest listing is compared: open an item to see its order book.`
      }</p>
    </section>
    <section class="filters">
      <div class="seg">
        <button data-mode="toAh" class="${toAh ? 'on' : ''}">Vendor → Auction Hall</button>
        <button data-mode="toVendor" class="${toAh ? '' : 'on'}">Auction Hall → Vendor</button>
      </div>
      <label>Search <input id="v-q" type="search" value="${esc(f.q)}" placeholder="Item name"></label>
      <label>Min profit (g) <input id="v-minp" type="number" step="0.01" min="0" value="${f.minProfit || ''}" placeholder="any"></label>
      <label title="Estimated units sold in the last 24 hours">Min sold/24h <input id="v-minv" type="number" min="0" value="${f.minVol || ''}" placeholder="any"></label>
      <label class="check"><input id="v-all" type="checkbox" ${f.all ? 'checked' : ''}> Include unprofitable</label>
      <button id="v-csv">Download CSV</button>
    </section>
    <div id="tbl"></div>`;

  const cols: Column<ArbRow>[] = [
    {
      key: 'name',
      label: 'Item',
      sort: (a) => a.row.name,
      csv: (a) => a.row.name,
      cell: (a) =>
        `${a.row.icon ? `<img class="icon" src="${esc(a.row.icon)}" alt="" loading="lazy">` : ''}${itemLink(a.row.id, a.row.name, a.row.q)}${
          a.row.gear ? ' <span class="tag">gear</span>' : ''
        }`,
    },
    { key: 'type', label: 'Type', sort: (a) => `${a.row.cls} ${a.row.sub}`, csv: (a) => a.row.cls, cell: (a) => `${esc(a.row.cls)} <span class="muted">${esc(a.row.sub)}</span>` },
    toAh
      ? { key: 'buy', label: 'Vendor sells for', num: true, sort: (a) => a.buy, csv: (a) => a.buy, cell: (a) => money(a.buy) }
      : { key: 'buy', label: 'Cheapest auction', num: true, sort: (a) => a.buy, csv: (a) => a.buy, cell: (a) => money(a.buy) },
    toAh
      ? { key: 'ask', label: 'Cheapest auction', num: true, sort: (a) => a.row.ask, csv: (a) => a.row.ask, cell: (a) => money(a.row.ask) }
      : {
          key: 'sell',
          label: 'Vendor pays',
          num: true,
          sort: (a) => a.sell,
          csv: (a) => a.sell,
          cell: (a) =>
            `${money(a.sell)} ${
              a.verified ? '<span class="pos" title="Checked against Wowhead">✓</span>' : '<span class="muted" title="Not yet checked against Wowhead">?</span>'
            }`,
        },
    ...(toAh
      ? [{ key: 'sell', label: `After ${cutPct}% cut`, num: true, sort: (a: ArbRow) => a.sell, csv: (a: ArbRow) => a.sell, cell: (a: ArbRow) => money(a.sell) }]
      : []),
    { key: 'profit', label: 'Profit/unit', num: true, sort: (a) => a.profit, csv: (a) => a.profit, cell: (a) => money(a.profit) },
    { key: 'margin', label: 'Margin', num: true, sort: (a) => a.margin, csv: (a) => +(a.margin * 100).toFixed(1), cell: (a) => pct(a.margin) },
    { key: 'listed', label: 'Listed', num: true, sort: (a) => a.row.listed, csv: (a) => a.row.listed, cell: (a) => num(a.row.listed) },
    { key: 'vol', label: 'Sold/24h', num: true, title: 'Estimated units sold in the last 24 hours (a floor)', sort: (a) => a.row.vol24, csv: (a) => a.row.vol24, cell: (a) => num(a.row.vol24) },
  ];

  const filtered = () => {
    const q = f.q.toLowerCase();
    return vendorArbitrage(ctx.market.rows, ctx.recipes, f.mode, ctx.opts.cut, f.all, verifiedSell).filter(
      (a) =>
        (!q || a.row.name.toLowerCase().includes(q)) &&
        (!f.minProfit || a.profit >= f.minProfit * 10000) &&
        (!f.minVol || (a.row.vol24 ?? 0) >= f.minVol),
    );
  };

  const tbl = el.querySelector<HTMLElement>('#tbl')!;
  const draw = (): void => {
    renderTable(tbl, filtered(), cols, t, {
      onChange: draw,
      empty: toAh ? 'No vendor items are selling above their vendor price right now.' : 'No auctions are listed below their vendor price right now.',
    });
  };
  draw();
  if (!toAh) verify(el, filtered, draw);

  el.querySelectorAll<HTMLElement>('[data-mode]').forEach((b) =>
    b.addEventListener('click', () => {
      f.mode = b.dataset.mode as ArbMode;
      t.sort = 'profit';
      t.desc = true;
      renderVendor(el, ctx);
    }),
  );
  const bind = (id: string, ev: string, fn: (v: HTMLInputElement) => void) =>
    el.querySelector<HTMLInputElement>(id)?.addEventListener(ev, (e) => {
      fn(e.target as HTMLInputElement);
      t.limit = 200;
      draw();
    });
  bind('#v-q', 'input', (v) => (f.q = v.value.trim()));
  bind('#v-minp', 'input', (v) => (f.minProfit = Number(v.value) || 0));
  bind('#v-minv', 'input', (v) => (f.minVol = Number(v.value) || 0));
  bind('#v-all', 'change', (v) => (f.all = v.checked));
  el.querySelector('#v-csv')?.addEventListener('click', () =>
    download(`vendor-arbitrage-${f.mode}-${ctx.house.key}.csv`, toCsv(tableCsv(filtered(), cols)), 'text/csv'),
  );
}

/** Check the most profitable flips' vendor prices against Wowhead, redrawing as answers arrive. */
function verify(el: HTMLElement, filtered: () => ArbRow[], draw: () => void, round = 0) {
  const todo = filtered()
    .filter((a) => !a.verified)
    .sort((a, b) => b.profit - a.profit)
    .slice(0, VERIFY_TOP);
  if (!todo.length || round > 5) return;
  let timer = 0;
  const live = () => el.isConnected && f.mode === 'toVendor';
  const redraw = () => {
    clearTimeout(timer);
    timer = window.setTimeout(() => live() && draw(), 150);
  };
  let done = 0;
  for (const a of todo)
    fetchSellPrice(a.row.id).then(() => {
      redraw();
      // Corrections can move unchecked rows into the top: keep going until the top is all checked.
      if (++done === todo.length && live()) verify(el, filtered, draw, round + 1);
    });
}
