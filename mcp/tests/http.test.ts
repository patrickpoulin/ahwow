import { describe, expect, it } from 'vitest';
import { handle } from '../src/index';
import { FakeSource } from './fake';

const src = new FakeSource();
const get = (path: string) => handle(new Request(`https://example.test${path}`), src);

const mcp = (body: unknown, accept = 'application/json, text/event-stream') =>
  handle(
    new Request('https://example.test/mcp', {
      method: 'POST',
      headers: { 'content-type': 'application/json', accept },
      body: JSON.stringify(body),
    }),
    src,
  );

describe('JSON API', () => {
  it('answers price questions', async () => {
    const res = await get('/v1/price?house=us%20alliance&item=Mild%20Spices');
    expect(res.status).toBe(200);
    expect(res.headers.get('access-control-allow-origin')).toBe('*');
    const body = (await res.json()) as { item: { cheapest: { text: string } } };
    expect(body.item.cheapest.text).toBe('3s');
  });
  it('returns 400 with a helpful message for bad input', async () => {
    const res = await get('/v1/price?house=us%20alliance');
    expect(res.status).toBe(400);
    expect(((await res.json()) as { error: string }).error).toMatch(/item/);
  });
  it('serves an OpenAPI spec pointing at itself', async () => {
    const spec = (await (await get('/openapi.json')).json()) as { servers: { url: string }[]; paths: Record<string, { get: { operationId: string } }> };
    expect(spec.servers[0].url).toBe('https://example.test');
    expect(Object.values(spec.paths).map((p) => p.get.operationId)).toEqual(['listHouses', 'findItems', 'getPrice', 'getPriceHistory', 'topCrafts', 'vendorFlips']);
  });
  it('serves a privacy page and 404s unknown paths', async () => {
    expect(await (await get('/privacy')).text()).toMatch(/does not ask for, store or share/);
    expect((await get('/nope')).status).toBe(404);
  });
});

describe('MCP', () => {
  it('initializes, lists tools and calls one', async () => {
    const init = await mcp({
      jsonrpc: '2.0',
      id: 1,
      method: 'initialize',
      params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'test', version: '0' } },
    });
    expect(init.status).toBe(200);
    const initBody = (await init.json()) as { result: { serverInfo: { name: string }; instructions: string } };
    expect(initBody.result.serverInfo.name).toBe('ahwow');
    expect(initBody.result.instructions).toMatch(/Blackwater/);

    const list = (await (await mcp({ jsonrpc: '2.0', id: 2, method: 'tools/list' })).json()) as { result: { tools: { name: string }[] } };
    expect(list.result.tools.map((t) => t.name)).toEqual(['list_houses', 'find_items', 'get_price', 'get_price_history', 'top_crafts', 'vendor_flips', 'search', 'fetch']);

    const call = (await (
      await mcp({ jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'top_crafts', arguments: { house: 'us horde' } } })
    ).json()) as { result: { content: { text: string }[]; isError?: boolean } };
    expect(call.result.isError).toBeFalsy();
    expect(JSON.parse(call.result.content[0].text).crafts[0].profit.text).toBe('1s 76c');
  });
  it('reports user mistakes as tool errors, not crashes', async () => {
    const call = (await (
      await mcp({ jsonrpc: '2.0', id: 4, method: 'tools/call', params: { name: 'get_price', arguments: { house: 'narnia', item: 'x' } } })
    ).json()) as { result: { content: { text: string }[]; isError?: boolean } };
    expect(call.result.isError).toBe(true);
    expect(call.result.content[0].text).toMatch(/No auction house/);
  });

  it('accepts clients that send a narrower Accept header', async () => {
    for (const accept of ['application/json', 'text/event-stream', '*/*', '']) {
      const res = await mcp({ jsonrpc: '2.0', id: 5, method: 'tools/list' }, accept);
      expect(res.status, `Accept: ${accept}`).toBe(200);
      expect(((await res.json()) as { result: { tools: unknown[] } }).result.tools).toHaveLength(8);
    }
  });
  it('answers GET and DELETE with 405 instead of holding a stream open', async () => {
    expect((await handle(new Request('https://example.test/mcp'), src)).status).toBe(405);
    expect((await handle(new Request('https://example.test/mcp', { method: 'DELETE' }), src)).status).toBe(405);
  });
  it('offers the search and fetch pair ChatGPT looks for', async () => {
    const call = async (name: string, args: unknown) =>
      JSON.parse(
        ((await (await mcp({ jsonrpc: '2.0', id: 6, method: 'tools/call', params: { name, arguments: args } })).json()) as { result: { content: { text: string }[] } })
          .result.content[0].text,
      );
    const found = await call('search', { query: 'healing potion us horde' });
    expect(found.results[0]).toEqual({ id: 'us-2-6:8', title: 'Healing Potion: 5s (US · Normal · Horde)', url: 'https://patrickpoulin.github.io/ahwow/#/item/8' });
    const doc = await call('fetch', { id: found.results[0].id });
    expect(doc.title).toBe('Healing Potion at US · Normal · Horde');
    expect(JSON.parse(doc.text).item.cheapest.text).toBe('5s');
  });
  it('still accepts numeric item ids from clients with an older tool list', async () => {
    const res = (await (
      await mcp({ jsonrpc: '2.0', id: 7, method: 'tools/call', params: { name: 'get_price', arguments: { house: 'us alliance', item: 7 } } })
    ).json()) as { result: { content: { text: string }[]; isError?: boolean } };
    expect(res.result.isError).toBeFalsy();
    expect(JSON.parse(res.result.content[0].text).item.name).toBe('Mild Spices');
  });
  it('advertises item as a plain string', async () => {
    const list = (await (await mcp({ jsonrpc: '2.0', id: 8, method: 'tools/list' })).json()) as {
      result: { tools: { name: string; inputSchema: { properties: Record<string, { type: unknown }> } }[] };
    };
    expect(list.result.tools.find((t) => t.name === 'get_price')!.inputSchema.properties.item.type).toBe('string');
  });
});
