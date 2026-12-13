// OpenAPI spec for the JSON API, for ChatGPT custom GPT Actions.

type Param = { name: string; required?: boolean; description: string; schema: Record<string, unknown> };

const house: Param = {
  name: 'house',
  required: true,
  description: 'Auction house: a key like "us-2-110", or words like "us normal horde", "eu pvp alliance", "us hardcore blackwater".',
  schema: { type: 'string' },
};
const item: Param = { name: 'item', required: true, description: 'Item name (exact, or enough to pick out one item) or numeric item id.', schema: { type: 'string' } };
const limit: Param = { name: 'limit', description: 'Max rows (1-50).', schema: { type: 'integer', minimum: 1, maximum: 50 } };
const minSold: Param = { name: 'minSold24h', description: 'Skip items that sold fewer units in the last 24h.', schema: { type: 'number', minimum: 0 } };
const cut: Param = { name: 'cutPercent', description: 'Override the AH cut in percent (default 5, or 15 at Blackwater).', schema: { type: 'number', minimum: 0, maximum: 99 } };

function op(operationId: string, summary: string, description: string, parameters: Param[]) {
  return {
    get: {
      operationId,
      summary,
      description,
      parameters: parameters.map((p) => ({ in: 'query', required: !!p.required, ...p })),
      responses: {
        '200': { description: 'OK', content: { 'application/json': { schema: { type: 'object', additionalProperties: true } } } },
        '400': { description: 'Bad request; the error message says what to change.', content: { 'application/json': { schema: { $ref: '#/components/schemas/Error' } } } },
      },
    },
  };
}

export function openApi(origin: string) {
  return {
    openapi: '3.1.0',
    info: {
      title: 'ahwow auction prices',
      version: '0.1.0',
      description:
        'Live auction house prices for World of Warcraft: Forever (data from auctionhouse.tk.gg, updated hourly). Prices are returned as {copper, text}; 10000 copper = 1 gold.',
    },
    servers: [{ url: origin }],
    paths: {
      '/v1/houses': op('listHouses', 'List auction houses', 'Every auction house (region, ruleset, faction) with its key, AH cut and latest snapshot.', [
        { name: 'region', description: 'Only this region, e.g. "us" or "eu".', schema: { type: 'string' } },
      ]),
      '/v1/items': op('findItems', 'Find items by name', 'Search items at a house; returns current price, units listed and sales.', [
        house,
        { name: 'q', required: true, description: 'Part of the item name.', schema: { type: 'string' } },
        limit,
      ]),
      '/v1/price': op('getPrice', 'Current price of one item', 'Cheapest and median listing, 24h high/low/change, units listed, sales and last sale.', [house, item]),
      '/v1/history': op('getPriceHistory', 'Price history of one item', 'Hourly points, daily low/close/high, order book, and the same item at other houses.', [
        house,
        item,
        { name: 'range', description: 'Hourly range.', schema: { type: 'string', enum: ['24h', '7d', '30d'], default: '7d' } },
      ]),
      '/v1/crafts': op('topCrafts', 'Most profitable crafts', 'Reagent cost (cheaper of AH or vendor) vs. sale price after the AH cut, best first.', [
        house,
        { name: 'profession', description: 'e.g. "Alchemy".', schema: { type: 'string' } },
        { name: 'search', description: 'Only recipes or products whose name contains this.', schema: { type: 'string' } },
        minSold,
        { name: 'basis', description: 'Price with the cheapest (ask) or median listing.', schema: { type: 'string', enum: ['ask', 'median'], default: 'ask' } },
        cut,
        { name: 'sort', description: 'Sort order.', schema: { type: 'string', enum: ['profit', 'margin'], default: 'profit' } },
        limit,
      ]),
      '/v1/flips': op(
        'vendorFlips',
        'Vendor arbitrage',
        'toAh: vendor items that sell for more on the AH after the cut. toVendor: auctions listed below what a vendor pays.',
        [house, { name: 'mode', description: 'Direction.', schema: { type: 'string', enum: ['toAh', 'toVendor'], default: 'toAh' } }, minSold, cut, limit],
      ),
    },
    components: {
      schemas: { Error: { type: 'object', properties: { error: { type: 'string' } }, required: ['error'] } },
    },
  };
}
