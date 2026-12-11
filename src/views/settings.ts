// Settings: choose the auction house, the AH cut, and the price basis. Also backup/restore.

import type { House } from '../api';
import { RULESETS, rulesetName } from '../app';
import { download, esc } from '../format';
import { defaultCut } from '../profit';
import { store } from '../store';

const FACTIONS: [string, string][] = [
  ['alliance', 'Alliance'],
  ['horde', 'Horde'],
  ['neutral', 'Blackwater (neutral)'],
];

/** Region / ruleset / faction pickers that resolve to one house key. */
export function housePicker(houses: House[], current: string | null): string {
  const cur = houses.find((h) => h.key === current) ?? houses.find((h) => h.region === 'us' && h.grp === RULESETS[0].grp) ?? houses[0];
  const regions = [...new Set(houses.map((h) => h.region))];
  const inRegion = houses.filter((h) => h.region === cur.region);
  const order = (h: House) => {
    const i = RULESETS.findIndex((r) => r.grp === h.grp);
    return i < 0 ? 99 : i;
  };
  const groups = [...new Map(inRegion.map((h) => [`${h.ruleset}:${h.grp}`, h])).values()].sort((a, b) => order(a) - order(b));
  const launched = (h: House) => inRegion.some((x) => x.grp === h.grp && x.ruleset === h.ruleset && x.listings > 0);
  return `
    <div class="picker">
      <label>Region <select data-pick="region">${regions
        .map((r) => `<option value="${r}" ${r === cur.region ? 'selected' : ''}>${r.toUpperCase()}</option>`)
        .join('')}</select></label>
      <label>Ruleset <select data-pick="grp">${groups
        .map(
          (h) =>
            `<option value="${h.ruleset}:${h.grp}" ${h.ruleset === cur.ruleset && h.grp === cur.grp ? 'selected' : ''}${launched(h) ? '' : ' disabled'}>${esc(rulesetName(h))}${launched(h) ? '' : ' (not launched)'}</option>`,
        )
        .join('')}</select></label>
      <label>Faction <select data-pick="faction">${FACTIONS.map(
        ([v, l]) => `<option value="${v}" ${v === cur.faction ? 'selected' : ''}>${l}</option>`,
      ).join('')}</select></label>
    </div>`;
}

/** Keeps the server-group list in step with the chosen region. */
export function bindPicker(root: HTMLElement, houses: House[]) {
  root.querySelector('[data-pick="region"]')?.addEventListener('change', () => {
    const key = pickedHouse(root, houses);
    root.querySelector('.picker')!.outerHTML = housePicker(houses, key);
    bindPicker(root, houses);
  });
}

/** Reads the picker's current selection and returns the matching house key. */
export function pickedHouse(root: HTMLElement, houses: House[]): string | null {
  const v = (n: string) => root.querySelector<HTMLSelectElement>(`[data-pick="${n}"]`)?.value ?? '';
  const region = v('region');
  const [ruleset, grp] = v('grp').split(':').map(Number);
  const faction = v('faction');
  const inRegion = houses.filter((h) => h.region === region);
  return (
    inRegion.find((h) => h.ruleset === ruleset && h.grp === grp && h.faction === faction)?.key ??
    inRegion.find((h) => h.faction === faction)?.key ??
    inRegion[0]?.key ??
    null
  );
}

export function renderSettings(el: HTMLElement, houses: House[], onHouse: () => void, firstRun = false) {
  const s = store.get().settings;
  const house = houses.find((h) => h.key === s.house);
  const def = house ? defaultCut(house.faction) * 100 : 5;

  el.innerHTML = `
    <section class="intro">
      <h2>${firstRun ? 'Welcome! Pick your auction house' : 'Settings'}</h2>
      <p>${
        firstRun
          ? 'Prices come from the open data at auctionhouse.tk.gg, refreshed every hour. Choose the house you trade on to get started.'
          : 'Everything here is saved in this browser only.'
      }</p>
    </section>
    <section class="card">
      <h3>Auction house</h3>
      ${housePicker(houses, s.house)}
      <button id="save-house" class="primary">${firstRun ? 'Start' : 'Use this house'}</button>
    </section>
    ${
      firstRun
        ? ''
        : `<section class="card">
      <h3>Profit settings</h3>
      <label>Auction house cut (%) <input id="cut" type="number" min="0" max="50" step="0.5" value="${s.cutPct ?? ''}" placeholder="${def} (default)"></label>
      <p class="muted small">Blizzard keeps 5% of each sale at the Alliance and Horde houses and 15% at Blackwater. Leave blank to use the default for your house. Listing deposits are not included.</p>
      <label>Price to use <select id="basis">
        <option value="ask" ${s.basis === 'ask' ? 'selected' : ''}>Cheapest listing (what you’d pay now)</option>
        <option value="median" ${s.basis === 'median' ? 'selected' : ''}>Median listing (steadier, less spiky)</option>
      </select></label>
    </section>
    <section class="card">
      <h3>Backup</h3>
      <p>Your saved recipes and settings. Export to keep a copy or move them to another computer or browser.</p>
      <div class="row"><button id="export">Export</button><label class="button">Import<input id="import" type="file" accept="application/json,.json" hidden></label></div>
      <p id="msg" class="muted small"></p>
    </section>`
    }`;

  el.querySelector('#save-house')?.addEventListener('click', () => {
    const key = pickedHouse(el, houses);
    if (key) {
      store.setSettings({ house: key });
      onHouse();
    }
  });
  bindPicker(el, houses);
  el.querySelector<HTMLInputElement>('#cut')?.addEventListener('change', (e) => {
    const v = (e.target as HTMLInputElement).value;
    store.setSettings({ cutPct: v === '' ? null : Math.min(50, Math.max(0, Number(v))) });
  });
  el.querySelector<HTMLSelectElement>('#basis')?.addEventListener('change', (e) =>
    store.setSettings({ basis: (e.target as HTMLSelectElement).value === 'median' ? 'median' : 'ask' }),
  );
  el.querySelector('#export')?.addEventListener('click', () => {
    download('ahwow-my-recipes.json', store.exportJson(), 'application/json');
  });
  el.querySelector<HTMLInputElement>('#import')?.addEventListener('change', async (e) => {
    const file = (e.target as HTMLInputElement).files?.[0];
    const msg = el.querySelector('#msg')!;
    if (!file) return;
    try {
      store.importJson(await file.text());
      msg.textContent = `Imported ${store.get().myRecipes.length} saved recipes.`;
    } catch (err) {
      msg.textContent = `Couldn't import that file: ${(err as Error).message}`;
    }
  });
}
