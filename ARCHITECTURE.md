# Twiggy Genie: architecture

One Express app serves the REST API, the MCP server, the Genie chat and the website. MongoDB holds all state.

**The idea behind everything:** the LLM is treated as an untrusted client. It may suggest any tool call, but code decides what runs. If an attacker controlled the LLM completely, the user would still get no unsafe dish and no order without a yes.

## Overview

```mermaid
flowchart LR
  subgraph clients [Clients]
    A[Claude, Cursor, Inspector]
    B[Website, React]
  end
  subgraph app [Express app]
    MCP["/mcp<br/>10 tools"]
    REST["/api<br/>auth, cart, orders, profile"]
    CHAT["/api/chat<br/>SSE stream"]
    AGENT[Agent loop]
    GATES{{Gates}}
    SVC[Services<br/>all business rules]
    DOM[Domain<br/>pure functions]
    REPO[Repositories]
  end
  LLM[(LLM API<br/>main and fallback model)]
  DB[(MongoDB Atlas)]

  A -- bearer token --> MCP
  B -- httpOnly cookie --> REST
  B --> CHAT --> AGENT
  AGENT <--> LLM
  AGENT --> GATES -- MCP client --> MCP
  MCP --> SVC
  REST --> SVC
  SVC --> DOM
  SVC --> REPO --> DB
```

Genie is a normal client of our own `/mcp`. It gets the same tools, checks and errors as Claude or Cursor.

| Layer | Folder | Job |
|---|---|---|
| Edge | `routes/`, `mcp/`, `middleware/` | Read and check requests, authenticate, limit rates |
| Agent | `agent/` | Talk to the LLM, run the loop, gate every call |
| Services | `services/` | Use cases: search, cart, preview, place, track, chat |
| Domain | `domain/` | Rules as pure functions: guardrails, ETA, yes detection, stated limits |
| Data | `repositories/`, `models/` | The only code that touches MongoDB |

Services get their dependencies from `container.js`, so they never import the database.

## One chat turn

```mermaid
sequenceDiagram
  actor U as User
  participant C as chatService
  participant L as LLM
  participant G as Gates
  participant T as MCP tools
  U->>C: "something spicy under 300, no soy"
  C->>C: Code reads the limits: no soy, at most ₹300
  C->>L: Messages and tool list
  L-->>G: search_restaurants(min_spice 3)
  G->>T: Same call plus no soy, at most ₹300
  T-->>L: Safe dishes only
  L-->>G: add_to_cart, preview_order
  G->>T: Checked again
  T-->>U: Preview card, drawn from server data
  L-->>G: place_order (too early)
  G--xL: WAIT_FOR_YES
  U->>C: "yes"
  L-->>G: place_order
  G->>T: Confirmation id from our own record
  T-->>U: Order placed, live status
```

## Defence in depth

| # | Layer | Stops | Code |
|---|---|---|---|
| 1 | Clean data | Injected restaurant text. Raw descriptions never leave the server; a new one is built from cuisine and city | `domain/sanitize.js` |
| 2 | Prompt | Most bad ideas, early. **Not relied on for safety** | `agent/prompt.js` |
| 3 | Limits read by code | An LLM that forgets "no peanuts" or "under 300". Limits only tighten | `domain/statedLimits.js` |
| 4 | Gates | Ordering without a preview from an earlier turn and a clear yes; loosened diet; invented confirmation ids | `agent/gates.js` |
| 5 | Services | Unsafe dish, closed restaurant, changed cart, expired or reused confirmation. Checked at search, add, preview **and** place | `services/` |
| 6 | Database | Double orders, even with parallel requests: unique indexes on the confirmation and on user + cart version | `models/Order.js` |
| 7 | Reply check | "Your order is placed" when it is not: a correction is added | `domain/claims.js` |

Layers 4 to 6 are tested with a **hijacked LLM** that sends only hostile calls (`server/test/hijacked.test.js`).

**Honest limit:** a confirmation id proves that a preview happened, not that a person agreed. In Genie we control the chat, so the yes is checked too. In Claude or Cursor, that assistant controls its own model.

## When the LLM is busy or down

```mermaid
flowchart TD
  R[LLM request] --> O{Answer?}
  O -- ok --> D[Continue]
  O -- limit or server error --> F{Other model free?}
  F -- yes --> R
  F -- no --> W{Free again within 30 s?}
  W -- yes --> S["Tell the user, wait, retry"] --> R
  W -- no --> Y{Clear yes to a preview<br/>or a tool already worked?}
  Y -- yes --> P[Finish without the LLM]
  Y -- no --> E["Clear message with the seconds to wait and a retry button"]
```

- The limit is shared: once a model says "too many requests", no user's request is sent to it until its time is up.
- A daily limit is recognised separately. Nobody is kept waiting for it.
- Cart, orders, tracking and `/mcp` need no LLM and keep working.
- Every error has a stable `code`, a plain message and, where useful, `retry_after_seconds`.

## Data model

```mermaid
erDiagram
  USER ||--o{ TOKEN : "has"
  USER ||--|| CART : "has"
  USER ||--o| CONVERSATION : "has"
  USER ||--o{ CONFIRMATION : "previews"
  USER ||--o{ ORDER : "places"
  CONFIRMATION ||--o| ORDER : "becomes at most one"
  RESTAURANT ||--o{ DISH : "serves"
  USER { string diet  string[] allergens  number budget  object address }
  TOKEN { string tokenHash  string kind  date expiresAt }
  CART { string restaurantId  object[] items  number version }
  CONFIRMATION { number cartVersion  object[] items  number total  date expiresAt }
  ORDER { string confirmationId  number cartVersion  string status  date nextStatusAt }
  CONVERSATION { object[] messages  object state  date lockedUntil }
```

- Tokens: only a SHA-256 hash is stored. Passwords use bcrypt.
- Every query includes the user id from the token. No tool accepts a user id.
- Orders keep a copy of items, prices and address, so later menu changes do not alter them.
- Status is worked out from stored times, so a restart or sleep never freezes an order.

## Trade-offs

| Choice | Why | Price |
|---|---|---|
| One app for everything | One URL, simple cookies, no CORS, one free server | Parts cannot scale separately |
| Genie goes through `/mcp` over HTTP | Truly the same tools as other assistants | A few ms per call |
| Our own agent loop, no framework | Short enough to explain line by line; gates sit exactly where we need them | We maintain retries ourselves |
| Limits read with patterns, and by the LLM | Works even if the LLM misses them; the LLM covers wording we did not expect | Limits stay until "new chat", even if the user changes their mind |
| Only a list of words counts as yes | "Yes but…" can never order | An unusual yes is asked again |
| Live tracking checks the database every 2 s | Correct on any number of servers | More reads than a message queue |
| Total has no extra fees | "Under ₹300" means what the user pays | Simpler than a real delivery app |

## At a larger scale

| Part | Now | Later |
|---|---|---|
| App | Stateless, so more instances can be added | Same |
| Rate limits and LLM cooldown | In memory, per server | Redis, before a second instance |
| Search | Each city cached for 60 s | Search index |
| Tracking | Database checks per viewer | MongoDB change streams or a queue |
| LLM | Two models at one provider | A second provider: only `.env` changes |
