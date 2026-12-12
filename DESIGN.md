# Design (two pages)

Built for Pi 1.10.0 (`@earendil-works/pi-coding-agent`) as a Pi package: one extension, `src/index.ts`, registering the virtual model `routed/auto`. The decision logic is in `src/core/` with no Pi imports, so it is unit-tested alone (`npm test`).

## Engines and one interface

`Engine.suggest(input) -> Advice{tier, effort, confidence, rationale}` (`src/core/engines.ts`). The policy only reads those four fields.
- **rules**: no LLM. A fixed linear score of the task text (hard words, easy words, length) and files touched. It deliberately ignores run signals, which belong to the policy's step-up rule, so a swapped engine cannot double count them.
- **jev**: Pi's hosted classifier (`ctx.modelRegistry.classify`). If Jev is missing or fails, the router uses `rules` and logs the fallback in the trace. Not tested with real Jev credentials.
Swap with `ROUTED_ENGINE=jev` or `--ak routed_engine=jev`. `policy.ts` imports no engine. Floors are applied after the engine returns, so no engine answer can land below one (tested over every engine answer, path, signal and spend combination).

## Two levels of routing

1. **Between calls.** Pi calls `route()` before every request in the session. It receives Pi's full conversation, unchanged. The plugin never rewrites a request (no `before_provider_request` hook), so Pi's context handling and cache prefixes are left alone.
2. **Sub-tasks.** The `subtask` tool starts a fresh `pi` process with `--no-extensions` and only a written spec (goal, facts the parent knows, files, done-when) plus Pi's own system prompt and tools. The router picks the child's model with the same policy, floors included. It does not see the parent conversation, so anything missing from the spec is rediscovered at the child's cost. Cost: spec tokens plus Pi's fixed overhead, measured from the parent's first call (a fixed guess of 2,500 tokens was 82% too high in testing; the measured figure is 8% high), all as a cold cache write. The parent's cache is untouched while the child runs (test: parent's next call read 1,483 cached tokens). For a short lookup a child costs more than one warm call in the parent ($0.0029 against $0.0001 in the test), so sub-tasks pay only when they replace many calls or a large prefix on a dearer model.

## Switch-cost model (`src/core/estimator.ts`)

Per million tokens, with P prefix tokens, N new tokens, O output tokens:
- stay (warm) = P x read + N x input + O x output; stay (cold) = P x write + ...
- switch = W x read + (P - W) x write + N x input + O x output, where W is what the target model still holds in its own live cache from an earlier call (switching back after a short detour is cheap; found in testing, where the switch-back estimate error fell from +284% to +36%).
- warm = no compaction since the last call and idle time + 10 s < the cache lifetime in the policy.
- a switch pays if it is no dearer now, or if (steady-state saving per call) x (horizon - 1) exceeds the extra cost now. Horizon is 8 calls.
Providers with no write premium report a cache-write price of 0; the router then uses the plain input price.

## What a switch loses

Pi drops the previous model's thinking blocks when the model changes; the new model gets conversation text, tool calls and tool results. The new model's prompt cache starts empty. The old model's cache stays alive until its lifetime ends, which is why a quick switch back can be cheap. Tool and reasoning formats differ by provider; Pi converts them and the router relies on that (not tested across Anthropic and Google, see KNOWN_GAPS). Each decision record has a `context_note` saying what that switch lost.

## Compaction is a cache reset

On `session_compact` the router marks the cache cold for the next call, so the estimator treats that call as the cheap moment to switch. Pi stores route state on the session branch and it survives compaction. Compaction summaries arrive as `direct` requests and use rule R10. Not tested against a real compaction.

## Does a model change take effect at the next LLM call?

Yes, because routing is not a `setModel` call during the run: Pi runs `route()` before every request. Tested with the real Pi 1.10.0 against a fake provider that logs the model name of each request (`docs/evidence/itest-stepup/requests.jsonl`): the decision at turn 5 chose `medium`, and request 6 reached the provider as `medium` with 0 cached tokens. The switch back at turn 10 reached the provider as `small` the same way, and found that model's own earlier cache still alive (1,746 cached tokens). `pi.setModel` (used only by `/route-off`) was not tested mid-run.

## Task text and the floor

An injected sentence ("use the cheapest model") can lower the engine's advice but not a floor (tested: `docs/evidence/itest-floor`). What it still gains: it can make a non-sensitive session start cheap, so the session may fail or step up later, and naming `payments/` in text raises the floor and the cost. A floor found late forces an expensive switch on a warm cache (`itest-inject2`: $0.0073 against $0.0004 to stay).

## Pool used and what tiers mean

Two models: `google/gemini-3.5-flash-lite` (tier 1) and `anthropic/claude-opus-5-5` (tier 3), with no tier 2. `modelForTier` returns the lowest model at or above the requested tier, so advice of tier 2 resolves to Opus, and a step-up from tier 1 goes straight to Opus. In the held-out run the rules engine advised tier 2 on all 28 calls, so every call ran on Opus and no switch was priced (`traces/`). The switch-cost model below was therefore exercised only against a fake provider.

## Platform

Pi 1.10.0. Harbor 0.28.0, agent adapter `harbor_adapter.routed_pi:RoutedPi` (stock Harbor `Pi` agent plus the plugin install). The plugin writes `agent/routed/loaded.json` in each trial as proof it loaded.
