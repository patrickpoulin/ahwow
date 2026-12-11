// Hover card listing a recipe's reagents and their current prices.
// Any element with data-recipe="<recipe id>" shows it on hover.

import type { Ctx } from './app';
import { esc, money, qualityClass } from './format';
import { recipeProfit } from './profit';

let ctx: Ctx | null = null;
let card: HTMLElement | null = null;
let current: HTMLElement | null = null;

export function setReagentCtx(c: Ctx | null) {
  ctx = c;
}

export function reagentCardHtml(c: Ctx, recipeId: number): string {
  const recipe = c.recipes.recipes.find((r) => r.id === recipeId);
  if (!recipe) return '';
  const p = recipeProfit(recipe, c.recipes, c.market.rows, c.opts);
  const rows = p.reagents
    .map((r) => {
      const q = c.market.rows.get(r.id)?.q ?? c.recipes.items[String(r.id)]?.q ?? 'COMMON';
      const src = r.source === 'vendor' ? ' <span class="muted">vendor</span>' : r.source === 'none' ? ' <span class="muted">no price</span>' : '';
      return `<tr><td class="num">${r.qty}×</td><td class="${qualityClass(q)}">${esc(r.name)}</td><td class="num">${money(r.total)}${src}</td></tr>`;
    })
    .join('');
  return `<div class="rc-title">${esc(recipe.name)} <span class="muted">· ${esc(recipe.prof)}${recipe.qty > 1 ? ` · makes ${recipe.qty}` : ''}</span></div>
    <table>${rows}<tr class="rc-total"><td></td><td>Total</td><td class="num">${p.missing ? '<span class="muted">incomplete</span>' : money(p.cost)}</td></tr></table>`;
}

function place(e: MouseEvent) {
  if (!card) return;
  const pad = 14;
  const { innerWidth: w, innerHeight: h } = window;
  const r = card.getBoundingClientRect();
  let x = e.clientX + pad;
  let y = e.clientY + pad;
  if (x + r.width > w - 8) x = e.clientX - r.width - pad;
  if (y + r.height > h - 8) y = Math.max(8, h - r.height - 8);
  card.style.transform = `translate(${x}px, ${y}px)`;
}

export function initReagentCards() {
  document.addEventListener('mouseover', (e) => {
    const el = (e.target as HTMLElement).closest<HTMLElement>('[data-recipe]');
    if (!el || !ctx || el === current) return;
    const html = reagentCardHtml(ctx, Number(el.dataset.recipe));
    if (!html) return;
    card ??= Object.assign(document.createElement('div'), { className: 'reagent-card' });
    current = el;
    card.innerHTML = html;
    document.body.appendChild(card);
    place(e);
    const move = (ev: MouseEvent) => place(ev);
    const leave = () => {
      card?.remove();
      current = null;
      el.removeEventListener('mousemove', move);
      el.removeEventListener('mouseleave', leave);
    };
    el.addEventListener('mousemove', move);
    el.addEventListener('mouseleave', leave);
  });
}
