// Crafting profit table. Also powers "My recipes" (mineOnly).

import type { Ctx } from '../app';
import { download, esc, itemLink as link, money, num, pct, toCsv } from '../format';
import { allProfits, type RecipeProfit } from '../profit';
import { store } from '../store';
import { newState, renderTable, tableCsv, type Column, type TableState } from '../table';

interface Filters {
  prof: string;
  q: string;
  minProfit: number; // gold
  minVol: number;
  pricedOnly: boolean;
}

// Remembered for the session so switching tabs keeps your filters.
const memory: Record<string, { f: Filters; t: TableState; open: Set<number> }> = {};

function itemLink(id: number | null, name: string, q?: string) {
  return id == null ? esc(name) : link(id, name, q);
}

export function renderProfit(el: HTMLElement, ctx: Ctx, mineOnly: boolean) {
  const memKey = mineOnly ? 'mine' : 'all';
  const mem = (memory[memKey] ??= {
    f: { prof: '', q: '', minProfit: 0, minVol: 0, pricedOnly: !mineOnly },
    t: newState('profit'),
    open: new Set(),
  });
  const { f, t, open } = mem;
  const profits = allProfits(ctx.recipes, ctx.market.rows, ctx.opts);
  const profs = [...new Set(ctx.recipes.recipes.map((r) => r.prof))].sort();
  const cutPct = (ctx.opts.cut * 100).toFixed(ctx.opts.cut * 100 % 1 ? 1 : 0);

  el.innerHTML = `
    <section class="intro">
      ${
        mineOnly
          ? `<h2>My Recipes</h2>
             <p>The recipes you know, priced at <b>${esc(ctx.market.house.name)}</b> right now. Star recipes here or in the Crafting Profit tab. Saved in this browser only: use Export to back them up or move them to another computer.</p>
             <div class="row">
               <div class="add">
                 <input id="add-q" type="search" placeholder="Add a recipe: type its name…" autocomplete="off">
                 <div id="add-results" class="add-results"></div>
               </div>
               <button id="export">Export</button>
               <label class="button">Import<input id="import" type="file" accept="application/json,.json" hidden></label>
             </div>`
          : `<h2>Crafting Profit</h2>
             <p>Every recipe, priced at <b>${esc(ctx.market.house.name)}</b>. Reagents use the cheaper of the auction house or a vendor. Sale price is the ${
               ctx.opts.basis === 'ask' ? 'cheapest listing' : 'median listing'
             } minus the ${cutPct}% auction house cut. Click a row to see its reagents.</p>`
      }
    </section>
    <section class="filters">
      <label>Profession <select id="f-prof"><option value="">All</option>${profs
        .map((p) => `<option ${p === f.prof ? 'selected' : ''}>${esc(p)}</option>`)
        .join('')}</select></label>
      <label>Search <input id="f-q" type="search" value="${esc(f.q)}" placeholder="Recipe or item"></label>
      <label>Min profit (g) <input id="f-minp" type="number" step="0.1" value="${f.minProfit || ''}" placeholder="any"></label>
      <label title="Estimated units of the result sold in the last 24 hours">Min sold/24h <input id="f-minv" type="number" min="0" value="${f.minVol || ''}" placeholder="any"></label>
      <label class="check"><input id="f-priced" type="checkbox" ${f.pricedOnly ? 'checked' : ''}> Fully priced only</label>
      <button id="csv">Download CSV</button>
    </section>
    <div id="tbl"></div>`;

  const cols: Column<RecipeProfit>[] = [
    {
      key: 'star',
      label: '★',
      title: 'Save to My Recipes',
      cell: (p) =>
        `<button class="star ${store.isMine(p.recipe.id) ? 'on' : ''}" data-star="${p.recipe.id}" title="${
          store.isMine(p.recipe.id) ? 'Remove from' : 'Add to'
        } My Recipes">${store.isMine(p.recipe.id) ? '★' : '☆'}</button>`,
    },
    {
      key: 'name',
      label: 'Recipe',
      sort: (p) => p.name,
      csv: (p) => p.name,
      cell: (p) => {
        const row = p.recipe.item != null ? ctx.market.rows.get(p.recipe.item) : undefined;
        const info = p.recipe.item != null ? ctx.recipes.items[String(p.recipe.item)] : undefined;
        const icon = row?.icon ?? info?.icon;
        return `${icon ? `<img class="icon" src="${esc(icon)}" alt="" loading="lazy">` : ''}${itemLink(p.recipe.item, p.name, row?.q ?? info?.q)}${
          p.recipe.qty > 1 ? ` <span class="muted">×${p.recipe.qty}</span>` : ''
        } <span class="craft" data-recipe="${p.recipe.id}" aria-label="Reagents">⚒</span>${p.gear ? ' <span class="tag" title="Gear sells one at a time; sales numbers are rough estimates">gear</span>' : ''}`;
      },
    },
    { key: 'prof', label: 'Profession', sort: (p) => p.recipe.prof, csv: (p) => p.recipe.prof, cell: (p) => esc(p.recipe.prof) },
    {
      key: 'cost',
      label: 'Cost',
      title: 'Reagents for one craft',
      num: true,
      sort: (p) => p.cost,
      csv: (p) => p.cost,
      cell: (p) =>
        `<span class="has-reagents" data-recipe="${p.recipe.id}">${p.missing ? `<span class="muted">${p.missing} unpriced</span>` : money(p.cost)}</span>`,
    },
    {
      key: 'sale',
      label: 'Sells for',
      title: 'Auction price per unit',
      num: true,
      sort: (p) => p.salePrice,
      csv: (p) => p.salePrice,
      cell: (p) => (p.sellable ? money(p.salePrice) : '<span class="muted">not sold</span>'),
    },
    { key: 'profit', label: 'Profit', title: 'Per craft, after the AH cut', num: true, sort: (p) => p.profit, csv: (p) => p.profit, cell: (p) => money(p.profit) },
    { key: 'margin', label: 'Margin', num: true, sort: (p) => p.margin, csv: (p) => (p.margin == null ? null : +(p.margin * 100).toFixed(1)), cell: (p) => pct(p.margin) },
    {
      key: 'vol',
      label: 'Sold/24h',
      title: 'Estimated units sold in the last 24 hours (a floor)',
      num: true,
      sort: (p) => p.vol24,
      csv: (p) => p.vol24,
      cell: (p) => num(p.vol24),
    },
  ];

  const filtered = () =>
    profits.filter((p) => {
      if (mineOnly && !store.isMine(p.recipe.id)) return false;
      if (f.prof && p.recipe.prof !== f.prof) return false;
      if (f.q) {
        const q = f.q.toLowerCase();
        if (!p.name.toLowerCase().includes(q) && !p.recipe.name.toLowerCase().includes(q)) return false;
      }
      if (f.pricedOnly && (p.profit == null || !p.sellable)) return false;
      if (f.minProfit && (p.profit == null || p.profit < f.minProfit * 10000)) return false;
      if (f.minVol && (p.vol24 == null || p.vol24 < f.minVol)) return false;
      return true;
    });

  const drill = (p: RecipeProfit) => {
    if (!open.has(p.recipe.id)) return '';
    const lines = p.reagents
      .map(
        (r) => `<tr>
          <td>${itemLink(r.id, r.name, ctx.market.rows.get(r.id)?.q ?? ctx.recipes.items[String(r.id)]?.q)}</td>
          <td class="num">${r.qty}</td>
          <td class="num">${money(r.ah)}</td>
          <td class="num">${money(r.vendor)}</td>
          <td class="num">${money(r.unit)} <span class="muted">${r.source === 'ah' ? 'AH' : r.source === 'vendor' ? 'vendor' : ''}</span></td>
          <td class="num">${money(r.total)}</td>
        </tr>`,
      )
      .join('');
    const out = p.recipe.item != null ? ctx.market.rows.get(p.recipe.item) : undefined;
    return `<tr class="drill"><td></td><td colspan="${cols.length - 1}">
      <table class="sub">
        <thead><tr><th>Reagent</th><th class="num">Qty</th><th class="num">AH price</th><th class="num">Vendor</th><th class="num">Using</th><th class="num">Total</th></tr></thead>
        <tbody>${lines}</tbody>
        <tfoot>
          <tr><td colspan="5">Reagent cost</td><td class="num">${money(p.cost)}</td></tr>
          <tr><td colspan="5">Sale: ${p.recipe.qty} × ${money(p.salePrice)} minus ${cutPct}% cut</td><td class="num">${money(p.revenue)}</td></tr>
          ${out?.lo24 != null ? `<tr class="muted"><td colspan="6">Result traded between ${money(out.lo24)} and ${money(out.hi24)} in the last 24h · median listing ${money(out.median)}</td></tr>` : ''}
        </tfoot>
      </table></td></tr>`;
  };

  const tbl = el.querySelector<HTMLElement>('#tbl')!;
  const draw = () => {
    const rows = filtered();
    renderTable(tbl, rows, cols, t, {
      rowAttrs: (p) => `data-id="${p.recipe.id}" class="clickable${open.has(p.recipe.id) ? ' open' : ''}"`,
      after: drill,
      empty: mineOnly && !store.get().myRecipes.length ? 'No saved recipes yet. Use the box above or the ☆ in the Crafting Profit tab.' : undefined,
      onChange: draw,
    });
  };
  draw();

  tbl.addEventListener('click', (e) => {
    const target = e.target as HTMLElement;
    const star = target.closest<HTMLElement>('[data-star]');
    if (star) {
      store.toggleMine(Number(star.dataset.star));
      draw();
      return;
    }
    if (target.closest('a, button, .drill')) return;
    const tr = target.closest<HTMLElement>('tr[data-id]');
    if (!tr) return;
    const id = Number(tr.dataset.id);
    open.has(id) ? open.delete(id) : open.add(id);
    draw();
  });

  const bind = (id: string, ev: string, fn: (v: HTMLInputElement) => void) =>
    el.querySelector<HTMLInputElement>(id)?.addEventListener(ev, (e) => {
      fn(e.target as HTMLInputElement);
      t.limit = 200;
      draw();
    });
  bind('#f-prof', 'change', (v) => (f.prof = v.value));
  bind('#f-q', 'input', (v) => (f.q = v.value.trim()));
  bind('#f-minp', 'input', (v) => (f.minProfit = Number(v.value) || 0));
  bind('#f-minv', 'input', (v) => (f.minVol = Number(v.value) || 0));
  bind('#f-priced', 'change', (v) => (f.pricedOnly = v.checked));

  el.querySelector('#csv')?.addEventListener('click', () => {
    const rows = filtered();
    download(`${mineOnly ? 'my-recipes' : 'crafting-profit'}-${ctx.house.key}.csv`, toCsv(tableCsv(rows, cols)), 'text/csv');
  });

  if (mineOnly) {
    const q = el.querySelector<HTMLInputElement>('#add-q')!;
    const results = el.querySelector<HTMLElement>('#add-results')!;
    const showResults = () => {
      const term = q.value.trim().toLowerCase();
      if (term.length < 2) {
        results.innerHTML = '';
        return;
      }
      const hits = profits
        .filter((p) => !store.isMine(p.recipe.id) && (p.name.toLowerCase().includes(term) || p.recipe.name.toLowerCase().includes(term)))
        .slice(0, 12);
      results.innerHTML = hits.length
        ? hits
            .map(
              (p) =>
                `<button data-add="${p.recipe.id}"><span>${esc(p.recipe.name)}</span> <span class="muted">${esc(p.recipe.prof)}</span> ${money(p.profit)}</button>`,
            )
            .join('')
        : '<div class="muted">No matching recipes you haven’t saved.</div>';
    };
    q.addEventListener('input', showResults);
    results.addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest<HTMLElement>('[data-add]');
      if (!b) return;
      store.toggleMine(Number(b.dataset.add));
      showResults();
      draw();
    });
    el.querySelector('#export')?.addEventListener('click', () => download('ahwow-my-recipes.json', store.exportJson(), 'application/json'));
    el.querySelector<HTMLInputElement>('#import')?.addEventListener('change', async (e) => {
      const file = (e.target as HTMLInputElement).files?.[0];
      if (!file) return;
      try {
        const before = JSON.stringify(store.get().settings);
        store.importJson(await file.text());
        if (JSON.stringify(store.get().settings) !== before) {
          // Different house or pricing: reload everything with the imported settings.
          window.dispatchEvent(new Event('ahwow:reload'));
          return;
        }
        renderProfit(el, ctx, true);
        flash(el, `Imported ${store.get().myRecipes.length} recipes.`);
      } catch (err) {
        flash(el, `Couldn't import that file: ${(err as Error).message}`, true);
      }
    });
  }
}

function flash(el: HTMLElement, msg: string, bad = false) {
  const n = document.createElement('div');
  n.className = `flash${bad ? ' bad' : ''}`;
  n.textContent = msg;
  el.prepend(n);
  setTimeout(() => n.remove(), 4000);
}
