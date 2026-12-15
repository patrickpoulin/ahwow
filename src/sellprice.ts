// Reads a vendor sell price out of a Wowhead tooltip. Pure, so the MCP server (mcp/) can share it.

/** Reads the "Sell Price" line out of a Wowhead tooltip. Returns 0 when the item has none. */
export function parseSellPrice(html: string): number {
  const m = html.match(/Sell Price:([\s\S]*?)<\/div>/i);
  if (!m) return 0;
  const coin = (cls: string) => Number((m[1].match(new RegExp(`money${cls}">(\\d+)`)) ?? [])[1] ?? 0);
  return coin('gold') * 10000 + coin('silver') * 100 + coin('copper');
}
