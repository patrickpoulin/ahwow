// Item page: price and volume history, order book, other houses, related recipes.

import uPlot from 'uplot';
import 'uplot/dist/uPlot.min.css';
import { csvUrl, fetchItemHistory, type ItemHistory } from '../api';
import { houseLabel, type Ctx } from '../app';
import { ago, esc, itemLink, money, moneyText, num, pct, qualityClass, WOWHEAD } from '../format';
import { recipeProfit } from '../profit';
import { fetchSellPrice } from '../wowhead';

const RANGES = [
  { hours: 24, label: '24h' },
  { hours: 168, label: '7 days' },
  { hours: 720, label: '30 days' },
];
let hours = 168;
const charts: uPlot[] = [];

function css(name: string) {
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim() || '#888';
}

export async function renderItem(el: HTMLElement, ctx: Ctx, id: number) {
  charts.splice(0).forEach((c) => c.destroy());
  const row = ctx.market.rows.get(id);
  const info = row ?? ctx.recipes.items[String(id)];
  const name = info?.name ?? `Item ${id}`;

  el.innerHTML = `
    <section class="intro item-head">
      ${info?.icon ? `<img class="icon big" src="${esc(info.icon)}" alt="">` : ''}
      <div>
        <h2 class="${info ? qualityClass(info.q) : ''}">${esc(name)}</h2>
        <p class="muted">${info ? `${esc(info.cls)} · ${esc(info.sub)} · vendor pays <span id="vsell">${money(info.sell)}</span> · ` : ''}<a href="${WOWHEAD}/item=${id}" target="_blank" rel="noopener">What it does (Wowhead)</a></p>
      </div>
    </section>
    <section class="stats">
      ${stat('Cheapest', money(row?.ask))}
      ${stat('Median listed', money(row?.median))}
      ${stat('24h change', pct(row?.ask != null && row.open24 ? (row.ask - row.open24) / row.open24 : null))}
      ${stat('Listed', num(row?.listed))}
      ${stat('Sold/24h (est.)', num(row?.vol24))}
      ${stat('Last sale', row?.lastSoldT ? `${money(row.lastSoldP)} <span class="muted">${ago(row.lastSoldT)}</span>` : '<span class="muted">–</span>')}
    </section>
    <section>
      <div class="row between">
        <h3>Hourly price and sales</h3>
        <div class="seg">${RANGES.map((r) => `<button data-h="${r.hours}" class="${r.hours === hours ? 'on' : ''}">${r.label}</button>`).join('')}</div>
      </div>
      <div id="hourly" class="chart"><p class="muted">Loading history…</p></div>
      <h3>Daily price (all time)</h3>
      <div id="daily" class="chart"></div>
      <p class="muted small">Download: <a href="${csvUrl(ctx.house.key, id, 'hourly')}">hourly CSV</a> · <a href="${csvUrl(ctx.house.key, id, 'daily')}">daily CSV</a></p>
    </section>
    <div class="cols">
      <section id="book"></section>
      <section id="siblings"></section>
    </div>
    <section id="recipes"></section>`;

  el.querySelectorAll<HTMLElement>('[data-h]').forEach((b) =>
    b.addEventListener('click', () => {
      hours = Number(b.dataset.h);
      renderItem(el, ctx, id);
    }),
  );

  renderRecipes(el.querySelector('#recipes')!, ctx, id);
  fetchSellPrice(id).then((sell) => {
    const span = el.querySelector('#vsell');
    if (span && sell != null) span.innerHTML = sell ? money(sell) : 'nothing (can’t be sold)';
  });

  let hist: ItemHistory;
  try {
    hist = await fetchItemHistory(ctx.house.key, id, hours);
  } catch (e) {
    el.querySelector('#hourly')!.innerHTML = `<p class="muted">No history for this item at this house yet (${esc((e as Error).message)}).</p>`;
    return;
  }
  if (!el.isConnected) return;
  drawHourly(el.querySelector('#hourly')!, hist);
  drawDaily(el.querySelector('#daily')!, hist);
  renderBook(el.querySelector('#book')!, hist);
  renderSiblings(el.querySelector('#siblings')!, hist, ctx);
}

function stat(label: string, value: string) {
  return `<div class="stat"><div class="label">${label}</div><div class="value">${value}</div></div>`;
}

const moneyAxis = (_u: uPlot, vals: number[]) => vals.map((v) => moneyText(v));
const width = (host: HTMLElement) => Math.max(320, host.clientWidth || 800);

function drawHourly(host: HTMLElement, h: ItemHistory) {
  const t = h.series.t.map((x) => x / 1000);
  if (!t.length) {
    host.innerHTML = '<p class="muted">No hourly data in this range.</p>';
    return;
  }
  host.innerHTML = '';
  const s = h.series;
  const opts: uPlot.Options = {
    width: width(host),
    height: 280,
    cursor: { drag: { x: true, y: false } },
    scales: { sold: { range: (_u, _min, max) => [0, Math.max(1, max) * 3] } },
    axes: [
      { stroke: css('--muted'), grid: { stroke: css('--grid') } },
      { stroke: css('--muted'), grid: { stroke: css('--grid') }, values: moneyAxis, size: 70 },
      { scale: 'sold', side: 1, stroke: css('--muted'), grid: { show: false }, size: 60 },
    ],
    series: [
      {},
      { label: 'Cheapest', stroke: css('--accent'), width: 2, value: (_u, v) => moneyText(v) },
      { label: 'Median', stroke: css('--accent2'), width: 1.5, dash: [4, 4], value: (_u, v) => moneyText(v) },
      { label: 'Sold', scale: 'sold', stroke: css('--bars'), fill: css('--bars'), paths: uPlot.paths.bars!({ size: [0.8, 12] }), points: { show: false } },
    ],
  };
  charts.push(new uPlot(opts, [t, s.ask as number[], s.median as number[], s.sold as number[]], host));
}

function drawDaily(host: HTMLElement, h: ItemHistory) {
  const f = h.daily?.f ?? [];
  const rows = h.daily?.rows ?? [];
  if (rows.length < 2) {
    host.innerHTML = '<p class="muted">Not enough daily data yet.</p>';
    return;
  }
  const col = (n: string) => rows.map((r) => r[f.indexOf(n)] as number);
  const opts: uPlot.Options = {
    width: width(host),
    height: 220,
    axes: [
      { stroke: css('--muted'), grid: { stroke: css('--grid') } },
      { stroke: css('--muted'), grid: { stroke: css('--grid') }, values: moneyAxis, size: 70 },
    ],
    series: [
      {},
      { label: 'Low', stroke: css('--muted'), width: 1, dash: [2, 3], value: (_u, v) => moneyText(v) },
      { label: 'Close', stroke: css('--accent'), width: 2, value: (_u, v) => moneyText(v) },
      { label: 'High', stroke: css('--muted'), width: 1, dash: [2, 3], value: (_u, v) => moneyText(v) },
    ],
    bands: [{ series: [3, 1], fill: css('--band') }],
  };
  host.innerHTML = '';
  charts.push(new uPlot(opts, [col('d').map((d) => d / 1000), col('low'), col('close'), col('high')], host));
}

function renderBook(host: HTMLElement, h: ItemHistory) {
  const rows = h.book.slice(0, 15);
  host.innerHTML = `<h3>Order book</h3>${
    rows.length
      ? `<table class="sub"><thead><tr><th class="num">Price</th><th class="num">Units</th><th class="num">Auctions</th></tr></thead><tbody>${rows
          .map(([p, u, a]) => `<tr><td class="num">${money(p)}</td><td class="num">${num(u)}</td><td class="num">${num(a)}</td></tr>`)
          .join('')}</tbody></table>${h.book.length > 15 || h.bookMore ? `<p class="muted small">More price levels not shown.</p>` : ''}`
      : '<p class="muted">Nothing listed right now.</p>'
  }`;
}

function renderSiblings(host: HTMLElement, h: ItemHistory, ctx: Ctx) {
  const ask = h.of?.indexOf('ask') ?? -1;
  const vol = h.of?.indexOf('vol24') ?? -1;
  const mine = ctx.market.rows.get(h.item.id)?.ask ?? null;
  const rows = (h.siblings ?? []).map((s) => ({ house: s.house, ask: s.o && ask >= 0 ? s.o[ask] : null, vol: s.o && vol >= 0 ? s.o[vol] : null }));
  host.innerHTML = `<h3>Same item, other houses</h3>${
    rows.length
      ? `<table class="sub"><thead><tr><th>House</th><th class="num">Cheapest</th><th class="num">vs here</th><th class="num">Sold/24h</th></tr></thead><tbody>${rows
          .map(
            (r) =>
              `<tr><td>${esc(houseLabel(r.house))}</td><td class="num">${money(r.ask)}</td><td class="num">${pct(
                r.ask != null && mine ? (r.ask - mine) / mine : null,
              )}</td><td class="num">${num(r.vol)}</td></tr>`,
          )
          .join('')}</tbody></table>`
      : '<p class="muted">No other houses to compare.</p>'
  }`;
}

function renderRecipes(host: HTMLElement, ctx: Ctx, id: number) {
  const byId = new Map(ctx.recipes.recipes.map((r) => [r.id, r]));
  const list = (ids: number[] | undefined) =>
    (ids ?? [])
      .map((rid) => byId.get(rid)!)
      .map((r) => recipeProfit(r, ctx.recipes, ctx.market.rows, ctx.opts))
      .sort((a, b) => (b.profit ?? -Infinity) - (a.profit ?? -Infinity));
  const makes = list(ctx.makes.get(id));
  const uses = list(ctx.usedIn.get(id)).slice(0, 25);
  if (!makes.length && !uses.length) {
    host.innerHTML = '';
    return;
  }
  const table = (rows: ReturnType<typeof list>) =>
    `<table class="sub"><thead><tr><th>Recipe</th><th>Profession</th><th class="num">Cost</th><th class="num">Profit</th></tr></thead><tbody>${rows
      .map(
        (p) =>
          `<tr><td>${p.recipe.item != null ? itemLink(p.recipe.item, p.name) : esc(p.name)}</td><td>${esc(p.recipe.prof)}</td><td class="num">${
            p.missing ? `<span class="has-reagents muted" data-recipe="${p.recipe.id}">unpriced</span>` : `<span class="has-reagents" data-recipe="${p.recipe.id}">${money(p.cost)}</span>`
          }</td><td class="num">${money(p.profit)}</td></tr>`,
      )
      .join('')}</tbody></table>`;
  host.innerHTML = `${makes.length ? `<h3>Crafted by</h3>${table(makes)}` : ''}${uses.length ? `<h3>Used in</h3>${table(uses)}` : ''}`;
}
