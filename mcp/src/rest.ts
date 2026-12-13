// Plain JSON API for ChatGPT custom GPT Actions (and anything else that speaks HTTP).

import { findItems, getHistory, getPrice, listHouses, topCrafts, UserError, vendorFlips } from './service';
import type { Source } from './source';

const num = (v: string | null) => (v == null || v === '' ? undefined : Number(v));

export function json(body: unknown, status = 200, extra: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'access-control-allow-origin': '*', ...extra },
  });
}

function need(p: URLSearchParams, name: string): string {
  const v = p.get(name);
  if (!v) throw new UserError(`Missing query parameter "${name}".`);
  return v;
}

/** Returns null when the path is not part of the API. */
export async function handleRest(url: URL, src: Source): Promise<Response | null> {
  const p = url.searchParams;
  const routes: Record<string, () => Promise<unknown>> = {
    '/v1/houses': () => listHouses(src, p.get('region') ?? undefined),
    '/v1/items': () => findItems(src, need(p, 'house'), need(p, 'q'), num(p.get('limit'))),
    '/v1/price': () => getPrice(src, need(p, 'house'), need(p, 'item')),
    '/v1/history': () => getHistory(src, need(p, 'house'), need(p, 'item'), p.get('range') ?? '7d'),
    '/v1/crafts': () =>
      topCrafts(src, {
        house: need(p, 'house'),
        profession: p.get('profession') ?? undefined,
        search: p.get('search') ?? undefined,
        minSold24h: num(p.get('minSold24h')),
        basis: p.get('basis') === 'median' ? 'median' : 'ask',
        cutPercent: num(p.get('cutPercent')),
        sort: p.get('sort') === 'margin' ? 'margin' : 'profit',
        limit: num(p.get('limit')),
      }),
    '/v1/flips': () =>
      vendorFlips(src, {
        house: need(p, 'house'),
        mode: p.get('mode') === 'toVendor' ? 'toVendor' : 'toAh',
        minSold24h: num(p.get('minSold24h')),
        cutPercent: num(p.get('cutPercent')),
        limit: num(p.get('limit')),
      }),
  };
  const route = routes[url.pathname];
  if (!route) return null;
  try {
    return json(await route(), 200, { 'cache-control': 'public, max-age=120' });
  } catch (e) {
    if (e instanceof UserError) return json({ error: e.message }, 400);
    return json({ error: `Could not get auction data right now: ${(e as Error).message}` }, 502);
  }
}
