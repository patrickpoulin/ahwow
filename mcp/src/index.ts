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

export default {
  fetch: (request: Request) => handle(request, live),
} satisfies ExportedHandler;
