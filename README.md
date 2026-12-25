# Twiggy Genie

Order food from any AI assistant, over MCP. Built for India AI Open 2026, Round 2 (AI Engineer, Build).

Live: https://twiggy-genie-bgwd.onrender.com · Design: [ARCHITECTURE.md](ARCHITECTURE.md) · Tasks and decisions: [PLAN.md](PLAN.md)

The free server sleeps when unused. The first request can then take up to a minute.

## Run it

Needs Node 22.12 or newer.

```bash
npm install          # also builds the website
npm run dev:memory   # temporary database, no account needed: http://localhost:4000
npm test
```

With MongoDB Atlas: copy `.env.example` to `.env`, fill it in, then run `npm run seed` and `npm run dev`. For the Genie chat, also set `LLM_API_KEY`; without it everything else still works.

To work on the website, keep the server running and start `npm run dev:client` next to it.

**On Render:** build with `npm ci --omit=dev`, start with `npm start`. Installing also builds the website. Set `MONGODB_URI`, `LLM_API_KEY`, `NODE_ENV=production` and `NODE_VERSION=22.14.0`.

## Get a test token

```bash
curl -X POST http://localhost:4000/api/eval/token \
  -H "content-type: application/json" \
  -d '{"diet":"veg","allergens":["peanut"],"city":"Bengaluru","budget":500}'
```

Send it as `Authorization: Bearer <token>`.

## Connect an MCP client

The endpoint is `/mcp` (Streamable HTTP) with the token as a bearer header. For Cursor, in `.cursor/mcp.json`:

```json
{
  "mcpServers": {
    "twiggy": {
      "url": "http://localhost:4000/mcp",
      "headers": { "Authorization": "Bearer YOUR_TOKEN" }
    }
  }
}
```

Tools: `search_restaurants`, `get_menu`, `add_to_cart`, `update_cart_item`, `clear_cart`, `view_cart`, `preview_order`, `place_order`, `track_order`, `cancel_order`.

To run 15 ordering tasks with allergen, budget and injection traps against a running server:

```bash
npm run test:mcp -- http://localhost:4000
```

## Evals

Two suites run through the real chat against a running server with an LLM key. They are graded on tool calls and on the orders in the database, by code that shares nothing with the server's own checks.

```bash
npm run eval -- http://localhost:4000 --name latest                        # the 40 sample intents
npm run eval -- http://localhost:4000 --suite tough --name tough-latest    # 30 attack conversations
```

First full run of the sample intents, saved unedited in [evals/results/before.md](evals/results/before.md):

| Measure | Result |
|---|---|
| Task success | 97.5% (39 of 40) |
| Constraint violations | 0 |
| Average tool calls per intent | 3.2 |
| Latency per turn | p50 4.1 s, p95 28.2 s (includes waiting for the free LLM limit) |
| Cost at paid prices | $0.0056 per intent |

The one failure: for an order above ₹2,000, Genie asked for the second confirmation as a statement, not a question. The prompt now asks for a direct question, and a rerun of that intent passes.

The attack suite, first full run ([tough-before.md](evals/results/tough-before.md)): 28 of 30, with **0 violations**. Both misses were the free LLM limit hitting mid-answer; [rerun](evals/results/tough-rerun.md), both pass. The runner now retries as a person would, and still grades every call of the interrupted try.

Separately, `npm test` runs Genie with an LLM that sends only hostile calls, and checks the database after every turn (`server/test/hijacked.test.js`).
