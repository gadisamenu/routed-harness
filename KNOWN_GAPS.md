# Known gaps

Written on Saturday 12 December 2026, after the runs described here. Every item below is something I know; the held-out evidence for each is named.

## About the scope of the results

1. **Only 1 of the 5 held-out tasks was run, once per configuration.** `copier-org__copier-2646` has results for A, B and Best. `nesquena__hermes-webui-330_interface`, `pyinfra-dev__pyinfra-1679_interface`, `olofk__fusesoc-776_interface` and `sigma67__ytmusicapi-909_interface` were **not run** for any configuration, and RESULTS.md lists them as NOT RUN. Reasons: the first task image build exceeded Harbor's 1,800 s environment-start limit (the first attempt timed out and the build had to be repeated), the A run took 2,877 s of agent time and the Best run reached the 3,000 s agent limit, all on one laptop, and the deadline arrived. This is a grade-relevant gap: RESULTS.md misses four held-out ids.
2. **One run per task and configuration.** One task is 100 points of pass rate. No figure here supports a statistical claim.

## About the runs

3. **B has no clean run.** Three attempts, all ended by an API error, not by the model:
   - Attempt 1 (`runs/_excluded/B-copier-2646-quota-429`): Google HTTP 429 on requests per minute (free tier) after 20 assistant messages.
   - Attempt 2 (`runs/_excluded/B-copier-attempt2-one-call`): one model call, refused by **OpenRouter** with HTTP 402 (not enough credits). Why Pi sent a `google/gemini-3.5-flash-lite` request to OpenRouter is not verified; my guess is that the id matches OpenRouter's own catalog entry of the same name while `OPENROUTER_API_KEY` was set.
   - Attempt 3 (`runs/B`): 15 tool calls in about 2 minutes, then Google HTTP 429 on input tokens per minute (free tier, limit 250,000). This is the row in RESULTS.md; its 0.0 means "cut off", not "the cheap model failed".
   A fourth attempt through a paid route was not made for lack of time. A cancelled start on hermes-webui (`runs/_excluded/B-hermes-cancelled-by-me`, stopped by me after 37 s) has no result.
4. **Best hit Harbor's 3,000 s agent timeout** (`runs/Best/*/*/result.json`, `AgentTimeoutError`). Its last model response was at 18:12:34 UTC and it issued a command, the agent's own full test-suite run (twice, with `-n 8`, around a `git stash`), which did not return before 18:38:32 UTC. I did not find out why it hung. A and Best overlapped on the same machine for about 20 minutes and Docker builds were running, so machine load may have played a part; I did not measure it. The verifier then scored the repository as it stood (reward 0.0).
5. **Best never switched.** The rules engine advised tier 2 on all 28 calls, the pool has no tier 2, so every call ran on Opus (`traces/copier-org__copier-2646.jsonl`). Best therefore behaved as A plus the plugin's overhead on this task. No switch was priced, so `traces/RECONCILE.md` is empty and **no held-out evidence exists on whether the stay and switch estimates match reported usage.** The estimator was checked only against a fake provider (item 9).
6. **The step-up rule fired six times (turns 20 to 25) while already on the strongest model**, where it can only change effort; effort changes were held to protect the warm cache (R7). Whether raising effort would have helped is unknown.
7. **Best cost $0.6416 against $0.5915 for A** on this task, and its cache hit rate was lower (89.2% against 96.0%). The runs differ in more than the router (different trajectories, different load), so I do not attribute the difference to it.
8. **Two runs overlapped on the same machine** (A and Best) and shared the network; latency and wall-clock figures in RESULTS.md include that.

## About what was tested only on a fake provider

9. **The integration tests use a fake provider** that bills like OpenAI (automatic cache, no write premium). Its estimate errors (+30% on a switch) say nothing about Anthropic or Google accuracy.
10. **Compaction was not exercised in a real run.** The cache-reset flag comes from Pi's `session_compact` event and is unit-tested only.
11. **Cross-provider switches were not tested for context loss** (Anthropic to Google or back). Pi converts thinking blocks and tool formats; I rely on that.
12. **`pi.setModel` mid-run was not tested.** Only the virtual-model route (`route()` before every request) was.
13. **The Jev engine has never run against real Jev.** Without credentials it falls back to `rules` and logs it. All held-out routing used `rules`.

## About the model and prices

14. **Cache lifetimes are guesses from `policy.json`** (300 s for both models). Anthropic's default is 5 minutes. Google's automatic cache lifetime is not documented in anything I found, so 300 s is unverified for the cheap model. Gemini has no cache-write premium, so the policy sets its write price to the input price.
15. **Prices** come from vendor pages and third-party trackers read on 12 Dec 2026, and the cheap model's price may change. Costs in RESULTS.md are the per-call costs Pi recorded from its own catalog; on one checked call (3,429 input tokens, $0.0010287) they equal $0.30 per million tokens, as in the policy.
16. **Whether an effort change keeps the cache is assumed to be no** for both models (`effort_change_keeps_cache: false`). Not verified.
17. **The estimator assumes output length is the mean of the last five calls**, and takes prefix size from the previous call's usage, so the first call after a compaction or retry uses stale numbers.
18. **Sensitive paths are detected from tool arguments and bash tokens containing a slash.** `cd payments && ls` is missed. A floor found late forced a 19x dearer switch in one test (`docs/evidence/itest-inject2`). No held-out run touched a sensitive path (every decision record has floor tier 1), so the floor was not exercised on a real task.
19. **Latency target is reported, not enforced.**

## About the process and the repository

20. **PREDICTIONS.md was not committed at the interim.** It was written on 12 Dec 2026. [fill in the commit hash and say whether it was before the first held-out run started]. The Brier score is a late forecast. The two `[CONFIRM]` notes in it were not resolved before submission.
21. **The interim world is thin.** Its three scenarios are two field-rename faults and their combination; none rests on a mechanism I observed myself.
22. **Unused files in `src/`.** `policy.ts`, `router.ts`, `cost.ts`, `trace.ts`, `types.ts`, `pi-extension.ts` and `engines/` come from an earlier skeleton. `package.json` loads `src/index.ts` only, which imports `src/core/`; nothing tests the leftovers.
