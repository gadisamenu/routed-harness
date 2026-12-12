# Routing policy, version 1.0.0

Plain-words description of `policy/policy.json`. Every rule below is enforced in `src/core/policy.ts`; every number is read from the JSON file. A router may only *advise*; this file decides.

## The three models (the "pool")

| Tier | Name | Model | Use |
|---|---|---|---|
| 1 | cheap | anthropic/claude-haiku-5-5 | Simple, well-understood work |
| 2 | mid | openai/gpt-5.6-terra | Ordinary fixes and features |
| 3 | strong | anthropic/claude-sonnet-5-5 | Hard debugging and anything sensitive |

The strong model is also configuration A, the model every engineer uses today. Routing off means Pi runs on it alone.
**Edit this table to the pool you actually have keys for** (see `scripts/check_pool.py`).

## Hard limits (no engine can change these)

- **Floors.** Work that touches `payments/` or `auth/` runs on tier 3 or higher. Work that touches `billing/` runs on tier 2 or higher. "Touches" means a file path or command in the session names it, or the task text mentions it. The task text can only *raise* a floor, never lower it. The floor is applied last, in code, after the engine and every other rule (rule R1).
- **Cost ceiling:** $3.00 per task. Past it, the router stops stepping up beyond the floor (R2).
- **Latency target:** 20 seconds per call. Recorded in the policy and shown in `/route`; it is reported, not enforced.
- **Kill switch.** `/route-off` returns Pi to the single pinned (strong) model (R0). `ROUTED_OFF=1` does the same at start.

## When it steps up, steps down, or stays

| Rule | What it does | Why |
|---|---|---|
| R3 step-up | When at least 2 of these 4 signals show in the last 8 turns, go up one tier: 2 failed commands; a failing test run; the same file edited 3 times; 5 turns with no edit and no passing test | A cheap model that is stuck costs more than a strong one that is not |
| R4 step-down | Go down only if the last switch was at least 2 turns ago, no step-up signal is showing, and the last test run passed | Never drop a model in the middle of a struggle |
| R4 hold | Otherwise, a step-down is refused | Same |
| R5 cooldown | After any switch, no downgrade for 4 turns | Stops ping-pong |
| R6 low confidence | An engine answer below 0.60 confidence is ignored | Weak advice should not move the model |
| R7 price check | A downgrade happens only if it pays back within 8 calls, using the cost estimate (below) | A switch on a warm cache can cost several times more than staying |
| R7 effort held | A change of effort alone is skipped while the cache is warm, unless the provider is known to keep the cache | Effort changes may reset the cache (not yet verified, see KNOWN_GAPS) |
| R9 max switches | At most 6 switches per task | Bounded cost of switching |
| R10 direct | Requests outside the agent loop (compaction summaries) go to tier 1, never below the floor | Summaries are cheap work |
| R8 engine / initial | Otherwise, follow the engine; the first request starts on the engine's tier | The engine is advice |

Upgrades are never blocked by price: a better model is allowed even when it makes the next call dearer. Floors are never blocked by anything.

## Switch price check

Before any model change the router prices the next call both ways, from the prefix size, whether the cache is still alive (time since the last call against the provider's cache lifetime: 300 s for Anthropic, 600 s for OpenAI in this file) and the model prices including the cache-write premium. Both numbers go in the decision record. After the call, the provider's reported usage is written next to them.

## What changes the policy

Version number in `policy.json`. A change is made only when held-out evidence says the new version is better. Run `scripts/reconcile.py` on past traces before changing the numbers above.
