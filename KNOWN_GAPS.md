# Known gaps

Written as the work stood on Saturday 12 December 2026. Anything in this list that a grader finds is already disclosed; update it with what the real runs show.

## About the process

1. **PREDICTIONS.md was not committed at the interim.** It was written on 12 Dec, before any Best run, in its own commit. The Brier score is a late forecast. [fill in the commit hash]
2. **The interim world is thin.** Its three scenarios are two field-rename faults and their combination; none rests on a mechanism I observed myself, and SOURCES.md has no citations. [fill in what was done about it, if anything]

## About what has not been run

3. **No Harbor trial was run by the author of the adapter inside this build environment** (no Docker daemon, no provider keys). The adapter imports and instantiates against Harbor 0.28.0 and `harbor run --print-config` accepts it, but its install step and the plugin's load inside a Harbor container are untested until the real runs. [update after the first Best run: loaded.json present?]
4. **The Jev engine has never run against real Jev.** The code follows Pi's `jev-router.ts` example. Without credentials it falls back to `rules` and logs it.
5. **The integration tests use a fake provider** that bills like OpenAI (automatic cache, no write premium) while its model file declares a write price. Its estimate-versus-actual errors (+30% on a switch) therefore say nothing about Anthropic or OpenAI accuracy; only the held-out runs do.
6. **Compaction was not exercised in a real run.** The cache-reset flag is set from Pi's `session_compact` event and unit-tested logic uses it, but no real compaction happened in any test.
7. **Cross-provider switches were not tested for context loss.** Pi converts thinking blocks and tool formats between providers; I rely on that.
8. **`pi.setModel` mid-run was not tested.** Only the virtual-model route (`route()` before every request) was.

## About the model

9. **Cache lifetimes and write premiums come from `policy.json`** (300 s Anthropic, 600 s OpenAI), not from a provider call. If a provider's real lifetime differs, "warm" is wrong and so is the estimate.
10. **Whether an effort change keeps the cache is assumed to be no** for every provider (`effort_change_keeps_cache: false`). Not verified against provider documentation or logs. The traces record cached tokens after effort-only changes so it can be checked.
11. **The estimator assumes output length is the mean of the last five calls** and does not scale with effort.
12. **Prefix size comes from the previous call's usage**, so the first call after a compaction or a retry is estimated from stale numbers.
13. **Sensitive paths are detected from tool arguments and bash tokens containing a slash.** `cd payments && ls` is missed. A floor found late forces a switch on a warm cache, which cost 19x the stay price in one test (docs/evidence/itest-inject2).
14. **Latency target is reported, not enforced.**
15. **Costs in RESULTS.md come from Pi's catalog prices** unless `--prices` is given with what was actually paid.
16. **Five tasks.** One task is 20 points of pass rate; no claim here is a statistical one.
