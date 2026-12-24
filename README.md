# Twiggy Genie

Order food from any AI assistant, over MCP. Built for India AI Open 2026, Round 2 (AI Engineer, Build).

Work in progress. See [PLAN.md](PLAN.md) for the architecture and feature status.

## Run it

Needs Node 22.12 or newer.

```bash
npm install
npm run dev:memory   # temporary database, no account needed
npm test
```

With MongoDB Atlas: copy `.env.example` to `.env`, fill it in, then run `npm run seed` and `npm run dev`.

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
