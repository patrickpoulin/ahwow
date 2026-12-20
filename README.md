# ahwow: auction house profit finder

A small web app for **World of Warcraft: Forever** auction houses. It shows which crafts make money right now, lets you save the recipes you know, and charts price history for any item.

It runs entirely in your browser. There is no server and no account: prices come straight from the open data at [auctionhouse.tk.gg](https://auctionhouse.tk.gg/data/), and your saved recipes and settings stay in your own browser.

## What it does

- **Crafting Profit**: every recipe priced at your auction house. Reagent cost uses the cheaper of the auction house or a vendor. Sale price is the cheapest (or median) listing minus the auction house cut (5% at Alliance and Horde, 15% at Blackwater, adjustable). Click a row to see each reagent.
- **My Recipes**: star the recipes you know and see just those, best profit first. Export and import a JSON file to back them up or move them to another computer.
- **Auction Hall** (home page): every listed item, filterable by name, type, quality, price and estimated sales, with a 24h sparkline.
- **Vendor Arbitrage**: items a vendor sells that go for more in the Auction Hall (after the cut), and auctions listed below what a vendor pays for them.
- **Item page**: hourly price and sales for 24h, 7 days or 30 days, daily price history going back to the start, the order book, the same item at other houses, and the recipes that make or use it.
- CSV download on every table.

Prices update hourly upstream. Sales volumes are inferred from snapshot changes, so treat them as a floor, especially for gear.

## Run it locally

Requires Node 20 or newer.

```sh
npm install
npm run dev      # http://localhost:5173
npm test         # unit tests for the profit math and saved data
npm run build    # static site in dist/
```

## Deploying

Pushes to `main` build and publish to GitHub Pages through `.github/workflows/deploy.yml`. In the repository settings, under **Pages**, set the source to **GitHub Actions** once.

## Code map

| File | What it does |
| --- | --- |
| `src/data.ts` | Response types and decoding, shared with the MCP server |
| `src/api.ts` | Browser API client with IndexedDB caching |
| `src/profit.ts` | Crafting cost and profit math (pure, unit tested) |
| `src/store.ts` | Settings and My recipes in localStorage, plus export/import |
| `src/views/*` | The pages: Auction Hall, Crafting Profit / My Recipes, Vendor Arbitrage, item, settings |
| `src/table.ts` | Sortable, paged tables |

## Use it from Claude or ChatGPT

`mcp/` is a small Cloudflare Worker that gives AI assistants the same live prices and profit math: an MCP server for Claude, ChatGPT and the OpenAI API, plus a JSON API for a ChatGPT custom GPT. See [mcp/README.md](mcp/README.md) to deploy and connect it. For players, [patrickpoulin.github.io/ahwow/chatgpt.html](https://patrickpoulin.github.io/ahwow/chatgpt.html) walks through adding it to ChatGPT.

## Credits

Data from [auctionhouse.tk.gg](https://auctionhouse.tk.gg/), derived from Blizzard's Battle.net API. Not affiliated with Blizzard Entertainment.
