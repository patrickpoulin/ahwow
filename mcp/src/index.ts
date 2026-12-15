// Cloudflare Worker entry: MCP at /mcp, JSON API at /v1/*, OpenAPI at /openapi.json.

import { handleMcp } from './mcp';
import { openApi } from './openapi';
import { json, handleRest } from './rest';
import { LiveSource, type Source } from './source';

const live = new LiveSource();

const PRIVACY = `ahwow auction price API: privacy

This service answers questions about public World of Warcraft: Forever auction house prices.
It does not ask for, store or share any personal information. It keeps no accounts and no logs
of what you ask beyond Cloudflare's standard request logs, which hold no personal data from
this service. Prices come from auctionhouse.tk.gg and Wowhead.

Source code: https://github.com/patrickpoulin/ahwow/tree/main/mcp
`;

const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-methods': 'GET, POST, DELETE, OPTIONS',
  'access-control-allow-headers': 'content-type, accept, authorization, mcp-session-id, mcp-protocol-version, last-event-id',
  'access-control-expose-headers': 'mcp-session-id, mcp-protocol-version',
};

function withCors(res: Response): Response {
  const out = new Response(res.body, res);
  for (const [k, v] of Object.entries(CORS)) out.headers.set(k, v);
  return out;
}

export async function handle(request: Request, src: Source): Promise<Response> {
  const url = new URL(request.url);
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });

  if (url.pathname === '/mcp') return withCors(await handleMcp(request, src));

  if (request.method !== 'GET') return json({ error: 'Method not allowed' }, 405);

  const rest = await handleRest(url, src);
  if (rest) return rest;

  switch (url.pathname) {
    case '/':
      return json({
        name: 'ahwow auction prices',
        about: 'Live World of Warcraft: Forever auction house prices for AI assistants.',
        mcp: `${url.origin}/mcp`,
        openapi: `${url.origin}/openapi.json`,
        privacy: `${url.origin}/privacy`,
      });
    case '/openapi.json':
      return json(openApi(url.origin));
    case '/privacy':
      return new Response(PRIVACY, { headers: { 'content-type': 'text/plain; charset=utf-8' } });
    default:
      return json({ error: 'Not found' }, 404);
  }
}

/** JSON-RPC method names in a request body, for the log. */
async function rpcMethods(request: Request): Promise<string[] | undefined> {
  if (request.method !== 'POST') return undefined;
  try {
    const body = (await request.clone().json()) as { method?: string } | { method?: string }[];
    return (Array.isArray(body) ? body : [body]).map((m) => m?.method ?? 'response');
  } catch {
    return ['unparseable'];
  }
}

/** One log line per request, so connection problems with a client can be seen with `wrangler tail`. */
async function logged(request: Request, src: Source): Promise<Response> {
  const started = Date.now();
  const url = new URL(request.url);
  const h = request.headers;
  const entry: Record<string, unknown> = {
    method: request.method,
    path: url.pathname + url.search,
    ua: h.get('user-agent'),
    accept: h.get('accept'),
    contentType: h.get('content-type'),
    protocol: h.get('mcp-protocol-version'),
    session: h.get('mcp-session-id'),
    auth: h.has('authorization') ? 'present' : undefined,
    rpc: await rpcMethods(request),
  };
  try {
    const res = await handle(request, src);
    entry.status = res.status;
    if (res.status >= 400 && url.pathname === '/mcp') entry.error = (await res.clone().text()).slice(0, 500);
    return res;
  } catch (e) {
    entry.status = 500;
    entry.error = String((e as Error)?.stack ?? e).slice(0, 800);
    return json({ error: 'Internal error' }, 500);
  } finally {
    entry.ms = Date.now() - started;
    console.log(JSON.stringify(entry));
  }
}

export default {
  fetch: (request: Request) => logged(request, live),
} satisfies ExportedHandler;
