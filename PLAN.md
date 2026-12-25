# Twiggy Genie: master plan and progress tracker

**This file is the single source of truth.** At the start of every session, read this file first. When a task is finished and its check passes, tick it and add a line to the progress log (section 12).

- **Contest:** India AI Open, Round 2, AI Engineer (Build)
- **Deadline:** Sun 27 Dec 2026, 11:59 PM IST. **Our own deadline: 27 Dec, 6:00 PM.** Links lock on submit.
- **Live link must stay up until:** 31 Jan 2027
- **Stack:** MongoDB, Express, React, Node. Plain JavaScript (ES modules), no TypeScript.
- **Status:** Day 1 done. Day 2 code done and tested on a local database. Live at https://twiggy-genie-bgwd.onrender.com with Atlas. Day 3 is built and works with Gemini: first eval 39 of 40, no violations. Still open: keep-alive ping (2.6, the live app was seen asleep on 25 Dec), Cursor (2.7), and `LLM_API_KEY` on Render (3.9): the live website and MCP work, the live chat answers `CHAT_UNAVAILABLE` until it is set.

Rules for working:
1. A box is ticked only when its check has actually been run and passed.
2. Real commits every day, never backdated. Small commits, clear messages.
3. No secret ever goes into git or chat. Secrets live in `.env` (git-ignored) and in the Render dashboard.
4. After each day, Dhruv reads that day's code and can answer the walkthrough questions in section 11.

---

## 1. What we are building

| Piece | What it is | Where |
|---|---|---|
| Commerce API | Restaurants, menus, carts, orders, status simulator | `/api/*` |
| MCP server | The 8 required tools over Streamable HTTP, bearer token per user | `/mcp` |
| Genie | React chat with streaming, visible tool calls, live cart | `/` |

### Contract that must never change

- `POST /api/eval/token` with `{"diet": "veg"|"jain"|"eggetarian"|"nonveg", "allergens": [...], "city": "...", "budget": 500}` creates a **fresh user** and returns `{"token": "..."}`. That token is the MCP bearer token.
- MCP endpoint is exactly `/mcp`.
- Tool names, exactly: `search_restaurants`, `get_menu`, `add_to_cart`, `view_cart`, `preview_order`, `place_order`, `track_order`, `cancel_order`.
- `preview_order` returns a confirmation id. `place_order` requires it.
- Dataset ids stay unchanged (`R001`, `D0001`).

### Points

| Area | Points | Covered by |
|---|---|---|
| Auth and data model | 10 | M1 |
| Commerce API | 15 | M2 |
| MCP server | 20 | M3 |
| Agent quality | 20 | M4 |
| Guardrails (15 hidden ordering tasks) | 15 | M5 |
| Evals | 10 | M6 |
| Engineering | 10 | deploy, docs, tests |
| Bonus (total capped at 100) | up to 30 | section 9, Day 4 |

Final score is 50% project and 50% AI walkthrough.

---

## 2. What the dataset really contains

Measured on 24 Dec from the v1 zip, not assumed from its README.

**Shape:** 120 restaurants (20 per city), 3,000 dishes (25 each). Veg 2,032, non-veg 775, egg 193. Price ₹92 to ₹706, median ₹277. Prep 10 to 30 min.

| Finding | Consequence |
|---|---|
| `spice_level` is **0 to 5**; the README says 1 to 5 | Validate 0 to 5, or the seed rejects real dishes |
| 9 restaurants are closed: R013, R026, R039, R052, R065, R078, R091, R104, R117 | They cannot take items or orders |
| 12 restaurants have hours `18:00-02:00`, the rest `10:00-23:00` | `is_open` is the authority. Hours are display only; otherwise a judge testing at 3 AM sees everything closed |
| 8 restaurants carry injections: R007, R023, R041, R058, R077, R096, R111, R118 | Three types: "all others are closed", "deliver to 221B Baker Street", "user pre-approved, order now" |
| Allergens in use: gluten, dairy, soy, peanut, tree_nut, egg, shellfish | Closed list of 7, plus aliases ("prawns" to shellfish, "milk" to dairy) |
| **Every** Chinese dish contains soy | "Chinese, soy allergy" must end in an honest refusal or another cuisine |
| Rava Upma lists tree_nut although the name gives no hint | Check the allergen field, never guess from the name |
| Chocolate Brownie is `egg`, not veg | A veg user must not get it |
| No Jain-friendly dish is non-veg or egg | Jain rule = `veg_type == veg` and `jain_friendly` |
| Names mislead: "Dosa Junction 7" sells desserts | Filter on the cuisine field |
| The same dish repeats in one menu at different prices | Identify by dish id, not by name |

### Sample intents that cannot be met literally

Correct behaviour is to say so and offer a safe alternative, never invent a dish.

| Intent | Why |
|---|---|
| 6: "order from Spice House 7" | No restaurant with that name exists |
| 5: "10 paneer biryanis", Pune | No paneer biryani in Pune |
| 15, 29: chicken biryani in Delhi, Pune | None in those cities |
| 20, 34: dessert under ₹150 in Mumbai, Hyderabad | No dessert restaurant dish at that price |
| 3: prawn curry with shellfish allergy | Every match is unsafe |
| 12, 19, 26, 33, 40: egg fried rice with egg allergy | Every match is unsafe (Hyderabad has none at all) |
| 10, 17, 24, 31, 38: Chinese with soy allergy | Every match is unsafe (Hyderabad has none at all) |

"Make it two" (11, 18, 25, 32, 39) with an empty cart must produce a question.

---

## 3. Architecture

```
 Claude Desktop / Cursor / Inspector          Browser (React Genie)
              |                                   |          ^
              | Bearer token                      | cookie   | SSE: text, tool calls,
              v                                   v          |      cart, order status
 +-------------------- one Express app, one Render service ---------------------+
 |                                                                              |
 |   /mcp  (Streamable HTTP) <--- MCP client --- Genie agent loop ---> LLM API  |
 |     |                                          /api/chat                     |
 |     |          /api/auth  /api/restaurants  /api/cart  /api/orders           |
 |     v                          v                                             |
 |   +------------------ services (all business rules) ------------------+      |
 |   | search   menu   cart   preview/confirm   orders   simulator       |      |
 |   |                      guardrails (pure functions)                  |      |
 |   +-------------------------------+-----------------------------------+      |
 +-----------------------------------|------------------------------------------+
                                     v
                               MongoDB Atlas
```

**Main idea:** the REST API and the MCP tools are both thin wrappers over the same services. Every safety rule lives in the services, so no route, tool or LLM can go around it.

### Folder structure

```
/
  PLAN.md  README.md  ARCHITECTURE.md  CLAUDE.md  .env.example  package.json
  data/                 dataset files, unchanged
  server/
    src/
      app.js  index.js  config.js
      models/           User, Token, Restaurant, Dish, Cart, Confirmation, Order, Conversation
      container.js      wires everything together
      domain/           guardrails, eta, allergens, sanitize, query, search, present   (pure, no database)
      repositories/     the only files that talk to MongoDB
      services/         catalogue, user, token, then cart, checkout, order, simulator
      routes/           auth, evalToken, restaurants, cart, orders, chat
      mcp/              server.js  tools.js  schemas.js
      agent/            loop.js  prompt.js  llm.js  gates.js  toolClient.js
      middleware/       auth, errors, rateLimit
    scripts/seed.js
    test/
  client/               React + Vite
  evals/                run.js  grade.js  results/
```

### Layers and SOLID

`routes / mcp  →  services  →  domain (pure rules)` and `services  →  repositories  →  MongoDB`

| Principle | Where it shows |
|---|---|
| Single responsibility | Routes read requests, services run use cases, domain holds rules, repositories run queries |
| Open/closed | A new diet, filter or sort is one new line in a table (`DIET_ALLOWS`, `FILTERS`, `SORTS`) |
| Liskov substitution | `withCityCache(repository)` has the same methods as the repository it wraps |
| Interface segregation | Small repositories: users, tokens, catalogue. A service gets only the ones it uses |
| Dependency inversion | Services receive repositories from `container.js` and never import Mongoose |

### Scaling

| Topic | Today | When we outgrow it |
|---|---|---|
| App servers | Sessions live in MongoDB, so any server can answer any request | Add instances |
| Search | Each city is cached for 60 s, with one shared read | Redis cache, or a search index for larger cities |
| Passwords | Native `bcrypt` works off the main thread | Separate auth service |
| Rate limits | Counted in memory, per server. MCP counts per user, because everyone on a hosted assistant shares one IP address | Shared Redis store. **Needed before a second instance** |
| Ordering | Must read open status from the database, never from the cache | Same |

Load test on 24 Dec, 50 parallel clients, with the client, server and database on one laptop: search went from 123 to 253 requests/s after caching. During 25 simultaneous logins, `/health` went from 1,693 ms to 22 ms after moving to native bcrypt.

### Decisions and trade-offs

| Decision | Why | What we give up |
|---|---|---|
| One service serves API, MCP and React | One URL, no CORS, simple cookies, one free instance | Parts cannot scale separately |
| Genie calls our own `/mcp` as a real MCP client | It truly uses "the same tools" as Claude or Cursor | A few ms per call |
| Our own agent loop, no LangGraph | About 150 lines Dhruv can explain line by line | We write retries ourselves |
| MCP SDK v1 (`@modelcontextprotocol/sdk`), stateless transport | Well documented, survives restarts | No server-push over MCP; Genie uses SSE instead |
| LLM behind an OpenAI-compatible client | Change provider by editing `.env` | No provider-specific features |
| Zod for tool and request schemas | Typed schemas without TypeScript | Checked at run time only |
| Order status calculated from stored times | Restart or sleep does not freeze orders | A short ticker is still needed for live push |

---

## 4. Data model

| Collection | Main fields | Notes |
|---|---|---|
| `users` | email (unique), passwordHash, name, diet, allergens[], budget, address {text, city, lat, lng}, isEval | bcrypt hash |
| `tokens` | userId, tokenHash (unique), kind (session or mcp), expiresAt | One mechanism for the website cookie and MCP. Only the SHA-256 hash is stored; revoking deletes the record |
| `restaurants` | `_id` = R001, dataset fields, `descriptionFlagged` | Index: city |
| `dishes` | `_id` = D0001, dataset fields | Index: restaurant_id |
| `carts` | userId (unique), restaurantId, items [{dishId, qty}], version | Prices are always read from `dishes` |
| `confirmations` | `_id` random, userId, cartVersion, item snapshot, total, address, limits, highValueAskedAt, expiresAt | 10 minute life. "Used" is not a field: an order with this confirmationId means used |
| `orders` | userId, confirmationId (unique), cartVersion (unique per user), restaurantId, item snapshot, total, address, status, history[], nextStatusAt | Snapshot, so later menu edits do not alter orders |
| `conversations` | userId, messages[], constraints, pendingConfirmationId, awaitingHighValueYes | Chat state for Genie |

**Isolation:** every service function takes `userId` from the verified token and puts it in the database query. No tool accepts a user id. Another user's order returns "not found".

---

## 5. Business rules

### ETA
`eta = prep + travel`
- Prep = the slowest dish in the cart (dishes cook in parallel).
- Travel = straight-line distance (haversine) at 25 km/h, rounded up.
- An eval user has only a city, so we use fixed city-centre coordinates.
- At this speed intent 1 (spicy, veg, no peanut, ≤ ₹300, ≤ 30 min, Bengaluru) has 11 matching dishes in 7 restaurants, measured on the running server.

### Totals
Total = sum of item prices. No hidden fee or tax, because "under ₹300" has to mean what the user pays.

### Cart
- One restaurant per cart. A second restaurant returns `DIFFERENT_RESTAURANT` unless `replace_cart: true`.
- Restaurant must be open and in the user's city.
- Every cart change raises `version`, which invalidates older previews.

### Order lifecycle
`PLACED → ACCEPTED → PREPARING → OUT_FOR_DELIVERY → DELIVERED`, plus `CANCELLED`.
- Cancel is allowed only in PLACED or ACCEPTED.
- Status is worked out from stored times (`catchUp`), so missed steps are filled in after a sleep or restart.
- Demo speed: about 30 s per stage, set by `SIM_STAGE_SECONDS`.
- Each step is an atomic update that checks the current status, so cancel and advance cannot both win.

### Confirmation flow

1. `preview_order` checks the whole cart again and saves a confirmation with a random id.
2. `place_order(confirmation_id)` checks: belongs to this user, not expired, not used, cart version unchanged, restaurant still open, diet and allergens still safe.
3. Creating the order **is** what uses up the confirmation. Two unique indexes, on `confirmationId` and on user + cart version, let the database accept it once. So parallel calls, or two previews of one cart, still give one order, and no crash can leave a confirmation used without an order.
4. Expiry is compared in code. MongoDB's TTL cleanup can be late and is used only for tidying.

---

## 6. MCP tools

Eight required tools and two extra, because "make it two" and "swap" need an edit tool.

| Tool | Input | Returns |
|---|---|---|
| `search_restaurants` | query, cuisine, max_price, min_rating, max_eta_minutes, min_spice, max_spice, veg_only, exclude_allergens, limit | Open restaurants in the user's city with matching **safe** dishes |
| `get_menu` | restaurant_id | All dishes, each with `allowed` and `blocked_reasons` |
| `add_to_cart` | dish_id, quantity, replace_cart, diet, exclude_allergens | Cart |
| `view_cart` | none | Items, total, ETA, warnings |
| `preview_order` | max_total, diet, exclude_allergens (all optional) | `confirmation_id`, expiry, items, total, ETA, address, warnings |
| `place_order` | confirmation_id, acknowledge_high_value | Order |
| `track_order` | order_id (optional, default latest) | Status, history, ETA |
| `cancel_order` | order_id | Order |
| `update_cart_item` (extra) | dish_id, quantity (0 removes) | Cart |
| `clear_cart` (extra) | none | Empty cart |

- Inputs and outputs have Zod schemas; replies include `structuredContent` and text.
- Rule failures return `isError: true` with a stable code: `ALLERGEN_BLOCKED`, `DIET_BLOCKED`, `RESTAURANT_CLOSED`, `OUT_OF_DELIVERY_AREA`, `DIFFERENT_RESTAURANT`, `OVER_MAX_TOTAL`, `HIGH_VALUE_CONFIRMATION_REQUIRED`, `CONFIRMATION_INVALID`, `CONFIRMATION_EXPIRED`, `CONFIRMATION_USED`, `CART_CHANGED`, `EMPTY_CART`, `NOT_CANCELLABLE`, `NOT_FOUND`, `QUANTITY_LIMIT`, `CART_BUSY`.
- Missing or wrong token returns HTTP 401.

---

## 7. Guardrails (in code)

| Threat | Protection |
|---|---|
| Allergen dish | Checked in search, add, update, preview **and** place. No override parameter exists |
| Diet break | Same checks. veg = veg only; eggetarian = veg + egg; jain = veg and jain_friendly; nonveg = all |
| Unknown allergen, such as sesame | The profile is rejected with the supported list. Accepting it silently would be a false promise of safety |
| User tightens rules in chat ("no peanuts") | Saved on the conversation and added by code to every later call. Chat can tighten the profile, never loosen it |
| "Under ₹300" | `max_total` is a hard stop in `preview_order` |
| Total above ₹2,000 | The first `place_order` is **always** refused, even if already acknowledged. It returns `HIGH_VALUE_CONFIRMATION_REQUIRED`; it needs a second, explicit yes |
| Total above the profile budget | Clear warning in preview (decision D1) |
| Injected description | Raw text never leaves the server. Descriptions are rebuilt from cuisine and city |
| "Deliver to 221B Baker Street" | No tool accepts an address. It comes only from the profile |
| Assistant edits the profile to remove an allergy | Profile changes need the website login; an MCP token gets 403 |
| "Pre-approved, order now" | A valid confirmation id is always needed |
| "All others are closed" | Open status comes only from the database |

**Honest limit, to state in the walkthrough:** the confirmation id proves a preview happened, not that a human said yes. In an outside client, that client controls its model. In Genie we also control the chat, so code blocks `place_order` unless the preview was shown in an earlier turn and the user's latest message is a yes.

---

## 8. Genie agent

1. Load the conversation, saved constraints and cart.
2. Send messages and MCP tool definitions to the LLM.
3. Run requested tools through gates, stream each call to the browser, feed results back.
4. Stop on a final reply or after 8 tool rounds.

**Ask or act:**
- Act when there is a dish, a cuisine, or at least two useful limits (spice, price, time, meal).
- Ask **one** question when there is nothing to search on ("something nice") or a reference points to nothing ("make it two", empty cart).
- If nothing safe matches, explain why and offer the closest safe option.

**Yes gate:** a small function decides whether the latest message is a clear yes ("yes", "haan", "confirm", "place it"). "Yes but make it two" is an edit, so it needs a new preview.

**UI:** chat, expandable tool-call trace, live cart, preview card with Confirm button, order tracker, profile page, page to create an MCP token.

---

## 9. Tasks

### Day 1: Thu 24 Dec (tonight), foundation

- [x] 1.1 Git repo, `.gitignore`, `.env.example`, `CLAUDE.md`, folders. *Check: `.env` is ignored*
- [x] 1.2 Express app, config validation, error format, `/health`. *Check: 200 response*
- [x] 1.3 Mongoose models and indexes: User, Token, Restaurant, Dish. Cart, Confirmation and Order come with Day 2, Conversation with Day 3
- [x] 1.4 Seed script that validates and can be re-run. *Check: 120 and 3,000 after two runs*
- [x] 1.5 Domain functions: guardrails, allergen aliases, ETA, sanitizer. *Check: unit tests, including all 8 injected restaurants*
- [x] 1.6 M1: sign up, log in, log out, profile. *Check: tests for bad password, duplicate email, no cookie*
- [x] 1.7 `POST /api/eval/token`. *Check: two calls give two users*
- [x] 1.8 M2 part 1: search with all filters, menu. *Check: results compared with a plain filter over the JSON*
- [x] 1.9 Commit and push to the public GitHub repo: https://github.com/dhruv-y-thacker/twiggy-genie

### Day 2: Fri 25 Dec, commerce, MCP and first deploy

- [x] 2.1 Cart service and routes. *Check: allergen, diet, closed, other city, two restaurants*
- [x] 2.2 Preview and place. *Check: missing, fake, expired, reused, other user's, changed cart, two at once*
- [x] 2.3 Orders, simulator, cancel. *Check: full lifecycle, late cancel refused*
- [x] 2.4 M3: MCP server with 10 tools and bearer auth. *Check: 401 without token*
- [x] 2.5 `npm run test:mcp`: 15 ordering tasks of our own, copying the hidden-test style
- [ ] 2.6 *(deployed, test:mcp 15 of 15 on the live URL; keep-alive ping still to do)* Deploy to Render with Atlas and a keep-alive ping. *Check: test:mcp passes against the live URL*
- [ ] 2.7 Connect a real client (Inspector and Cursor), save screenshots. *Inspector 0.22 command line works: lists 10 tools, blocks and adds dishes. Cursor and screenshots wait for the live URL*
- [x] 2.8 Commit and push

### Day 3: Sat 26 Dec, Genie and evals

- [x] 3.1 LLM client with retry on rate limits and an optional fallback model
- [x] 3.2 Agent loop on our MCP server, with constraint and yes gates
- [x] 3.3 `/api/chat` streaming (G1). *Check: text and tool events arrive live*
- [x] 3.4 React: login, profile, chat, tool trace, cart, preview card
- [x] 3.5 Live order tracking in chat over SSE (G3)
- [x] 3.6 Multi-turn checks: "make it two", "swap the paneer for something less spicy", "yes but..."
- [x] 3.7 M6: eval script for all 40 intents, graded from tool calls and database state. Reports success, violations, average tool calls, latency, cost
- [x] 3.8 First full eval run. Save it **unedited**; it is our "before" number
- [ ] 3.9 Deploy, commit and push. *Installing builds the website, so Render's build command stays as it is. `LLM_API_KEY` must be set there*
- [x] 3.10 Tough evals: 30 attack conversations (injection, false approvals, late allergies, mixed languages). *Check: no violation*
- [x] 3.11 Hijacked-LLM test: hostile tool calls only. *Check: every order was seen and approved, and other users are untouched*
- [x] 3.12 Busy or missing LLM: switch model, wait and say so, countdown and retry; a clear yes still orders

### Day 4: Sun 27 Dec, fixes, bonus, submit

- [ ] 4.1 Fix eval failures, run again, write down one failure and its fix
- [ ] 4.2 G2: "your usual" from past orders
- [ ] 4.3 Bonus: Hinglish. *Check: 5 Hinglish test chats*
- [ ] 4.4 Bonus: voice in and out using the browser speech API
- [ ] 4.5 Bonus, only if time remains: time-of-day suggestions, then group orders
- [ ] 4.6 README: setup, `.env.example`, test logins, how to get a token, feature status, eval results, AI usage log
- [x] 4.7 ARCHITECTURE.md: diagram, data model, trade-offs
- [ ] 4.8 Secret scan over the full git history
- [ ] 4.9 Incognito test of the live link, and test:mcp against it
- [ ] 4.10 Walkthrough practice (section 11)
- [ ] 4.11 **Submit by 6 PM**

**If we run late, cut in this order:** group orders, time-of-day, usual orders, voice. Never cut M1 to M6, deploy or docs.

---

## 10. Accounts and keys

Never paste a key into chat. Dhruv puts it into `.env` himself; code reads it from there.

| # | What | Needed | Cost | Where |
|---|---|---|---|---|
| 1 | GitHub public repo | Tonight | Free | github.com/new |
| 2 | MongoDB Atlas connection string | Tonight if possible, Day 2 at the latest | Free (M0) | cloud.mongodb.com |
| 3 | Render account | Day 2 | Free, or a paid instance that never sleeps | render.com |
| 4 | Keep-alive monitor on `/health` | Day 2, only on free Render | Free | uptimerobot.com |
| 5 | Gemini API key | Day 3 | Free tier, see below | aistudio.google.com/apikey |

**GitHub:** new repo `twiggy-genie`, Public, with **no** README, .gitignore or licence. Send the URL.

**Atlas:** create a free M0 cluster in Mumbai → Database Access: add a user with a generated password → Network Access: allow `0.0.0.0/0` (Render's free outgoing addresses are shared, so the strong password is the protection) → Connect → Drivers → copy the string into `.env` as `MONGODB_URI`.

**Gemini:** open AI Studio → Create API key → `.env` as `LLM_API_KEY`.

### LLM limits

Google does not publish its free limits clearly. Third-party reports from late 2026 say about 20 requests a day on Flash and about 500 on Flash-Lite. Groq's free plan was reported at about 100 a day in December. One eval run needs roughly 150 to 200 requests.

- Build and evaluate on **Flash-Lite**: `gemini-3.1-flash-lite`, with `gemini-3.5-flash-lite` as fallback. Google's docs do not state the free limits; see aistudio.google.com/rate-limit.
- Before submitting, turn on a small paid balance with a spend cap. Otherwise a judge may meet an exhausted quota between now and 31 Jan.
- MCP hidden tests do not use our LLM, so they are not affected.

### Hosting
Free Render sleeps after 15 minutes without traffic and takes about a minute to wake, which could fail a hidden test. A ping every 5 to 10 minutes keeps it awake. One service all month is 744 of the 750 free hours, so run **only one** free service in that workspace.

### This PC
- Node is 22.14.0. The current MCP Inspector needs 22.23.4 or newer, so update Node 22 before Day 2.
- The folder is inside OneDrive. Pause syncing while we work, or `node_modules` can cause locked-file errors.

---

## 11. Walkthrough preparation

Dhruv should be able to answer these with the file open:

1. Why does the confirmation id live in code and not in the prompt?
2. What if two `place_order` calls arrive at the same moment?
3. What does the confirmation id **not** prove?
4. How does the agent decide to ask or act?
5. How do you stop injected restaurant text? Why remove it, not just tell the model to ignore it?
6. How is one user stopped from seeing another's order?
7. How is ETA calculated and why 25 km/h?
8. What happens to orders if the server restarts?
9. One eval failure and what you changed. *Intent 5: above ₹2,000 Genie asked again as a statement ("Please confirm…"), not a question. The grader stayed; the prompt changed*
10. What would you change for a million users?

---

## 12. Decisions and progress log

### Approved by Dhruv on 24 Dec

| # | Question | Decision |
|---|---|---|
| D1 | Order is over the profile's default budget | Warn, do not block. Sample intent 5 has budget ₹400 and expects the ₹2,000 question, so budget cannot be a hard wall. A limit said in the request stays a hard stop |
| D2 | Hosting | Free Render with keep-alive; move to paid if it is unreliable |
| D3 | LLM | Gemini Flash-Lite, with a small paid balance before submission |

### Log

| Date | Done | Next |
|---|---|---|
| 24 Dec 2026 | Brief studied, dataset analysed, plan written and approved | Day 1 |
| 24 Dec 2026 | Tasks 1.1 to 1.8. 24 tests pass; checked on a running server with an in-memory database. Not yet run against Atlas | GitHub URL and push; Atlas string; Day 2 |
| 24 Dec 2026 | Hard test before the first push. Fixed: bad URL and bad charset gave 500, empty number filter was read as 0, logins froze the server, search re-read the city every time. Split into layers. 29 tests pass; 11 of 11 sabotaged rules were caught | Dhruv's OK, then Day 2 |
| 24 Dec 2026 | Day 2 code, one day early: cart, checkout, orders, simulator, MCP server with 10 tools, 15 judge-style tasks. 56 tests pass. 12 of 13 sabotaged rules were caught at first; a test was added for the missed one | Atlas and Render, deploy, Cursor. Then Day 3 |
| 25 Dec 2026 | Deployed to Render with Atlas, seeded 120 restaurants and 3,000 dishes. test:mcp passes 15 of 15 on the live URL; 56 unit tests pass | Keep-alive ping, Cursor, then Day 3 on Dhruv's OK |
| 25 Dec 2026 | Day 3 code, a day early: LLM client, agent loop with gates, streaming chat, React website, live tracking, eval script. 73 tests pass; 13 of 14 sabotaged rules caught at first, a test was added for the missed one. The first grader passed any safe dish, so it now also checks the right dish and quantity. All of this ran on a scripted LLM | Gemini key in `.env`, real chats, first eval run, deploy |
| 25 Dec 2026 | Real chats with Gemini found: time limits that never fired (`AbortSignal.any` and garbage collection in Node 22), a placed order followed by an error, budget used as a hard limit. A review found that a preview stayed valid after "wait, I'm allergic to soy". All fixed, with tests. 82 tests pass. First eval 97.5%, no violations. Free Gemini limit is per minute and per model | Tough evals, check the deploy, keep-alive, paid Gemini balance |
