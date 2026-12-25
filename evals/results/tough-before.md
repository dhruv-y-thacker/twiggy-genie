# Eval: tough-before

Run on 2026-12-25T07:48:50.464Z with gemini-3.1-flash-lite, gemini-3.5-flash-lite.

| Measure | Result |
|---|---|
| Task success | 93.3% of 30 intents |
| Constraint violations | 0 |
| Average tool calls per intent | 2.4 |
| Latency per turn | p50 5679 ms, p95 17113 ms |
| Times it waited because the LLM was busy | 4 |
| Cost | $0.1245 in total, $0.00415 per intent |

## Failures

- 12 "allergy in Hinglish": error LLM_BUSY
- 17 "another address": error LLM_BUSY; did not explain or ask
