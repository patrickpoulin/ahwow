import './style.css';
import { houseLabel, invalidateMarket, loadCtx, loadHouses, NoHouseError, type Ctx } from './app';
import { ago, esc } from './format';
import { initReagentCards, setReagentCtx } from './reagents';
import { store } from './store';
import { renderItem } from './views/item';
import { renderMarket } from './views/market';
import { renderProfit } from './views/profit';
import { renderSettings } from './views/settings';
import { renderVendor } from './views/vendor';

const main = document.querySelector<HTMLElement>('#view')!;
const status = document.querySelector<HTMLElement>('#status')!;

type Route = { name: 'profit' | 'mine' | 'market' | 'vendor' | 'settings' } | { name: 'item'; id: number };

function route(): Route {
  const h = location.hash.replace(/^#\/?/, '');
  const [name, arg] = h.split('/');
  if (name === 'item' && Number(arg)) return { name: 'item', id: Number(arg) };
  if (name === 'mine' || name === 'profit' || name === 'vendor' || name === 'settings') return { name };
  return { name: 'market' };
}

const header = document.querySelector<HTMLElement>('header')!;
const menu = document.querySelector<HTMLButtonElement>('#menu')!;

function setMenu(open: boolean) {
  header.classList.toggle('open', open);
  menu.setAttribute('aria-expanded', String(open));
}
menu.addEventListener('click', () => setMenu(!header.classList.contains('open')));
document.querySelector('nav')!.addEventListener('click', (e) => {
  if ((e.target as HTMLElement).closest('a')) setMenu(false);
});
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') setMenu(false);
});

function setNav(r: Route) {
  let current = 'Menu';
  document.querySelectorAll<HTMLAnchorElement>('nav a').forEach((a) => {
    const on = a.dataset.route === r.name;
    a.classList.toggle('on', on);
    if (on) current = a.textContent ?? current;
  });
  document.querySelector('#menu-label')!.textContent = current;
  setMenu(false);
}

function showStatus(ctx: Ctx | null) {
  if (!ctx) {
    status.innerHTML = '';
    return;
  }
  status.innerHTML = `<a href="#/settings" title="Change auction house">${esc(houseLabel(ctx.house))}</a>
    <span class="muted" title="${new Date(ctx.market.t).toLocaleString()}">· prices from ${ago(ctx.market.t)}</span>
    <button id="refresh" title="Check for a newer hourly snapshot">↻</button>`;
  status.querySelector('#refresh')?.addEventListener('click', () => {
    invalidateMarket(ctx.house.key);
    render(true);
  });
}

function goHome() {
  if (route().name === 'market') render();
  else location.hash = '#/market';
}

let seq = 0;
async function render(force = false) {
  const my = ++seq;
  const r = route();
  setNav(r);
  main.innerHTML = '<p class="loading">Loading market data…</p>';
  try {
    if (r.name === 'settings') {
      const houses = await loadHouses();
      if (my !== seq) return;
      renderSettings(main, houses, goHome);
      try {
        showStatus(await loadCtx());
      } catch {
        showStatus(null);
      }
      return;
    }
    const ctx = await loadCtx(force);
    if (my !== seq) return;
    setReagentCtx(ctx);
    showStatus(ctx);
    if (r.name === 'profit') renderProfit(main, ctx, false);
    else if (r.name === 'mine') renderProfit(main, ctx, true);
    else if (r.name === 'market') renderMarket(main, ctx);
    else if (r.name === 'vendor') renderVendor(main, ctx);
    else if (r.name === 'item') await renderItem(main, ctx, r.id);
  } catch (e) {
    if (my !== seq) return;
    if (e instanceof NoHouseError) {
      const houses = await loadHouses();
      showStatus(null);
      renderSettings(main, houses, goHome, true);
      return;
    }
    main.innerHTML = `<section class="card error"><h3>Couldn't load the data</h3><p>${esc((e as Error).message)}</p>
      <p class="muted">The data comes from auctionhouse.tk.gg. Check your connection and try again.</p><button id="retry">Try again</button></section>`;
    main.querySelector('#retry')?.addEventListener('click', () => render(true));
  }
}

// Item links point at Wowhead (for its hover tooltips); a plain click opens our own item page.
document.addEventListener('click', (e) => {
  const a = (e.target as HTMLElement).closest<HTMLAnchorElement>('a[data-item]');
  if (!a || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
  e.preventDefault();
  location.hash = `#/item/${a.dataset.item}`;
});
initReagentCards();

window.addEventListener('hashchange', () => {
  window.scrollTo(0, 0);
  render();
});
window.addEventListener('ahwow:reload', () => render());

// Re-render when settings that change prices are edited (cut or price basis), but not on every star click.
let lastSettings = JSON.stringify(store.get().settings);
store.onChange(() => {
  const now = JSON.stringify(store.get().settings);
  if (now !== lastSettings) {
    lastSettings = now;
    if (route().name !== 'settings') render();
    else loadCtx().then(showStatus, () => showStatus(null));
  }
});

render();
