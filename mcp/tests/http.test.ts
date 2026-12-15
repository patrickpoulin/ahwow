import { describe, expect, it } from 'vitest';
import { handle } from '../src/index';
import { FakeSource } from './fake';

const src = new FakeSource();
const get = (path: string) => handle(new Request(`https://example.test${path}`), src);

const mcp = (body: unknown) =>
  handle(
    new Request('https://example.test/mcp', {
      method: 'POST',
      headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream' },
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
    expect(list.result.tools.map((t) => t.name)).toEqual(['list_houses', 'find_items', 'get_price', 'get_price_history', 'top_crafts', 'vendor_flips']);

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
});
