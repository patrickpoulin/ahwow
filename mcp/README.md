# ahwow MCP server and price API

Live World of Warcraft: Forever auction house prices for AI assistants. One Cloudflare Worker serves:

| Path | For |
| --- | --- |
| `/mcp` | MCP (Streamable HTTP): Claude, ChatGPT connectors, the OpenAI API, any MCP client |
| `/v1/*` | Plain JSON API, used by the ChatGPT custom GPT |
| `/openapi.json` | OpenAPI spec for the GPT's Actions |
| `/privacy` | Privacy policy (the GPT Store asks for one) |

It uses the same code as the website (`../src/data.ts`, `profit.ts`, `arbitrage.ts`, `sellprice.ts`), so its numbers match ahwow's.

## Tools

| MCP tool | JSON API | What it answers |
| --- | --- | --- |
| `list_houses` | `GET /v1/houses` | Which auction houses exist, their keys and AH cut |
| `find_items` | `GET /v1/items?house=&q=` | Items matching a name, with current prices |
| `get_price` | `GET /v1/price?house=&item=` | Current market for one item |
| `get_price_history` | `GET /v1/history?house=&item=&range=` | Hourly and daily history, order book, other houses |
| `top_crafts` | `GET /v1/crafts?house=` | Most profitable crafts right now |
| `vendor_flips` | `GET /v1/flips?house=&mode=` | Vendor ↔ auction house arbitrage |
| `search`, `fetch` | | The pair ChatGPT connectors and deep research require: search items (put the house in the query, e.g. `linen cloth us horde`; default US Normal Alliance), then fetch full details by id |

A house can be a key (`us-2-110`) or plain words (`us pvp horde`, `eu hardcore blackwater`). With no ruleset given, Normal is assumed. Items can be a name or an id. Prices come back as `{ "copper": 12345, "text": "1g 23s 45c" }`.

## How it stays fast

Upstream snapshots change once an hour, so the Worker caches each one in memory until the next is due and in Cloudflare's edge cache in between. However many questions come in, it makes a few upstream requests an hour per house. When suggesting items to sell to a vendor, it checks the vendor price on Wowhead first (the auction data has some wrong), the same as the website does.

## Develop

```sh
cd mcp
npm install
npm test           # unit + HTTP/MCP tests against a fake data source
npm run typecheck
npm run dev        # http://localhost:8787 (needs internet for live prices)
```

## Deploy (once)

1. Create a free Cloudflare account.
2. Create an API token with the **Edit Cloudflare Workers** template (My Profile → API Tokens).
3. In this GitHub repo, under **Settings → Secrets and variables → Actions**, add `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` (shown on the Workers & Pages overview page).
4. Merge to `main`, or run the **MCP server** workflow by hand. It deploys to `https://ahwow-mcp.<your-subdomain>.workers.dev`.

Or from your own computer: `cd mcp && npx wrangler login && npm run deploy`.

## Connect it

Below, `https://YOUR-WORKER` is the URL from the deploy step.

**Claude (claude.ai or the desktop app):** Settings → Connectors → Add custom connector → URL `https://YOUR-WORKER/mcp`. No sign-in needed.

**Claude Code:** `claude mcp add --transport http ahwow https://YOUR-WORKER/mcp`

**ChatGPT connector:** with developer mode on (Settings → Apps & Connectors → Advanced), create a connector with URL `https://YOUR-WORKER/mcp` and no authentication.

**OpenAI API:** add a tool `{ "type": "mcp", "server_label": "ahwow", "server_url": "https://YOUR-WORKER/mcp", "require_approval": "never" }` to a Responses API request.

### ChatGPT custom GPT

In ChatGPT → Explore GPTs → Create → Configure:

- **Name:** Auction Hall Advisor
- **Description:** Live auction house prices, crafting profits and vendor flips for World of Warcraft: Forever.
- **Instructions:**

  > You help World of Warcraft: Forever players make gold on the auction house, using live prices from your actions.
  > Each auction house is a region + realm ruleset + faction (e.g. "us normal alliance"). If you don't know the user's, ask for their region, realm type (Normal, PvP, Roleplay, Roleplay PvP, Hardcore) and faction, then remember it for the conversation.
  > Always fetch prices before answering; never guess them. Show prices as gold/silver/copper text. Mention the snapshot time when it matters.
  > Alliance and Horde houses take 5% of each sale; Blackwater (neutral) takes 15%. Sales counts are estimated from snapshot changes, so call them estimates, especially for gear.
  > If an action returns an error, read it: it says what to change (e.g. a more exact item name), then try again.

- **Conversation starters:** "What's the most profitable craft on my server right now?" · "Is Arcanite Bar going up or down this week?" · "What can I buy from a vendor and resell?" · "Price check: Black Lotus"
- **Actions:** Create new action → Import from URL → `https://YOUR-WORKER/openapi.json`. Authentication: None. Privacy policy: `https://YOUR-WORKER/privacy`.

## Data

Prices from [auctionhouse.tk.gg](https://auctionhouse.tk.gg/), derived from Blizzard's Battle.net API; vendor prices checked on [Wowhead](https://www.wowhead.com/forever). Not affiliated with Blizzard Entertainment.
