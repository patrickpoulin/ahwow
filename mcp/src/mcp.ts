// The MCP server: the same service functions, exposed as tools for Claude, ChatGPT and other MCP clients.

import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { WebStandardStreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js';
import { z } from 'zod';
import { fetchDoc, findItems, getHistory, getPrice, listHouses, searchDocs, topCrafts, UserError, vendorFlips } from './service';
import type { Source } from './source';

export const INSTRUCTIONS = `Live auction house prices for World of Warcraft: Forever, from auctionhouse.tk.gg (updated hourly).
Each auction house is one region + realm ruleset + faction (e.g. "us normal alliance"); realms with the same ruleset share it.
Blackwater is the neutral house (15% cut); Alliance and Horde take 5%.
Prices come as {copper, text}; 10000 copper = 1 gold. Sales counts are estimated from snapshot changes, so treat them as a floor.
If you don't know the user's house, ask for their region, realm type and faction, or call list_houses.`;

const house = z.string().describe('Auction house: a key like "us-2-110", or words like "us normal horde", "eu pvp alliance", "us hardcore blackwater".');
// Coerced: the schema says string, but clients that still have the old string|number schema may send numbers.
const item = z.coerce.string().describe('Item name (exact, or enough to pick out one item) or numeric item id, e.g. "Linen Cloth" or "2589".');
const readOnly = { readOnlyHint: true, openWorldHint: true, idempotentHint: true } as const;

async function run(fn: () => Promise<unknown>) {
  try {
    const out = await fn();
    return { content: [{ type: 'text' as const, text: JSON.stringify(out) }] };
  } catch (e) {
    const msg = e instanceof UserError ? e.message : `Could not get auction data right now: ${(e as Error).message}`;
    return { isError: true, content: [{ type: 'text' as const, text: msg }] };
  }
}

export function buildServer(src: Source): McpServer {
  const server = new McpServer({ name: 'ahwow', version: '0.1.0' }, { instructions: INSTRUCTIONS });

  server.registerTool(
    'list_houses',
    {
      title: 'List auction houses',
      description: 'List every auction house (region, ruleset, faction) with its key, AH cut and latest snapshot time.',
      inputSchema: { region: z.string().optional().describe('Only this region, e.g. "us" or "eu".') },
      annotations: readOnly,
    },
    ({ region }) => run(() => listHouses(src, region)),
  );

  server.registerTool(
    'find_items',
    {
      title: 'Find items',
      description: 'Search items listed at an auction house by name. Returns current cheapest and median price, units listed and recent sales.',
      inputSchema: { house, query: z.string().describe('Part of the item name.'), limit: z.number().int().min(1).max(50).optional() },
      annotations: readOnly,
    },
    ({ house, query, limit }) => run(() => findItems(src, house, query, limit)),
  );

  server.registerTool(
    'get_price',
    {
      title: 'Get current price',
      description: 'Current market for one item at an auction house: cheapest and median listing, 24h high/low/change, units listed, sales, last sale.',
      inputSchema: { house, item },
      annotations: readOnly,
    },
    ({ house, item }) => run(() => getPrice(src, house, item)),
  );

  server.registerTool(
    'get_price_history',
    {
      title: 'Get price history',
      description: 'Price and sales history for one item: hourly points over the range, daily low/close/high, the order book, and the same item at other houses.',
      inputSchema: { house, item, range: z.enum(['24h', '7d', '30d']).optional().describe('Hourly range; default 7d.') },
      annotations: readOnly,
    },
    ({ house, item, range }) => run(() => getHistory(src, house, item, range)),
  );

  server.registerTool(
    'top_crafts',
    {
      title: 'Most profitable crafts',
      description: 'Crafts that make money right now: reagent cost (cheaper of AH or vendor) vs. sale price after the AH cut, best first.',
      inputSchema: {
        house,
        profession: z.string().optional().describe('e.g. "Alchemy". Unknown names return the list of professions.'),
        search: z.string().optional().describe('Only recipes or products whose name contains this.'),
        minSold24h: z.number().min(0).optional().describe('Skip products that sold fewer units in 24h (default 1).'),
        basis: z.enum(['ask', 'median']).optional().describe('Price with the cheapest listing (ask, default) or the median listing.'),
        cutPercent: z.number().min(0).max(99).optional().describe('Override the AH cut (default 5%, 15% at Blackwater).'),
        sort: z.enum(['profit', 'margin']).optional(),
        limit: z.number().int().min(1).max(50).optional(),
      },
      annotations: readOnly,
    },
    (args) => run(() => topCrafts(src, args)),
  );

  server.registerTool(
    'vendor_flips',
    {
      title: 'Vendor arbitrage',
      description:
        'Money to be made between vendors and the auction house. mode "toAh": vendor items that sell for more on the AH after the cut. mode "toVendor": auctions listed below what a vendor pays.',
      inputSchema: {
        house,
        mode: z.enum(['toAh', 'toVendor']).optional().describe('Default toAh.'),
        minSold24h: z.number().min(0).optional(),
        cutPercent: z.number().min(0).max(99).optional(),
        limit: z.number().int().min(1).max(50).optional(),
      },
      annotations: readOnly,
    },
    (args) => run(() => vendorFlips(src, args)),
  );

  // ChatGPT connectors (outside developer mode) and deep research need exactly these two tools.
  server.registerTool(
    'search',
    {
      title: 'Search auction prices',
      description:
        'Search items by name and get current prices. Put the auction house in the query to pick it, e.g. "linen cloth us normal horde"; default is US Normal Alliance. Returns ids for fetch.',
      inputSchema: { query: z.string().describe('Item name, optionally with region, ruleset and faction.') },
      annotations: readOnly,
    },
    ({ query }) => run(() => searchDocs(src, query)),
  );

  server.registerTool(
    'fetch',
    {
      title: 'Fetch item market details',
      description: 'Full market details for an id from search: current price, 7-day history, order book and other houses.',
      inputSchema: { id: z.string().describe('An id from search, e.g. "us-2-111:2589".') },
      annotations: readOnly,
    },
    ({ id }) => run(() => fetchDoc(src, id)),
  );

  return server;
}

/** Stateless Streamable HTTP: a fresh server per request, so it runs on any Worker isolate. */
export async function handleMcp(request: Request, src: Source): Promise<Response> {
  // Stateless: no server-initiated stream to offer, and no session to delete.
  if (request.method !== 'POST') {
    return new Response(JSON.stringify({ jsonrpc: '2.0', error: { code: -32000, message: 'Method not allowed.' }, id: null }), {
      status: 405,
      headers: { allow: 'POST', 'content-type': 'application/json' },
    });
  }
  // The transport insists on "Accept: application/json, text/event-stream". Some clients send
  // only one (or */*); every reply here is plain JSON anyway, so accept them all.
  const accept = request.headers.get('accept') ?? '';
  if (!accept.includes('application/json') || !accept.includes('text/event-stream')) {
    const headers = new Headers(request.headers);
    headers.set('accept', 'application/json, text/event-stream');
    request = new Request(request, { headers });
  }
  const server = buildServer(src);
  const transport = new WebStandardStreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
  await server.connect(transport);
  return transport.handleRequest(request);
}
