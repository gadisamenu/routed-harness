# RESULTS

Held-out tasks reported: 1 of 5 (HELDOUT.md). The other 4 are listed under NOT RUN and have no figures.
Every figure below is computed by `scripts/results.py` from `runs/`.
Cost source: the per-call cost Pi recorded from its model catalog prices.

| Figure | A (strongest, pinned) | B (cheapest, pinned) | Best (plugin) |
|---|---|---|---|
| Tasks passed | 1 / 1 | 0 / 1 | 0 / 1 |
| Cost per passed task, total | $0.5915 | n/a | n/a |
|   cached input | $0.1614 | n/a | n/a |
|   uncached input | $0.1681 | n/a | n/a |
|   output | $0.2621 | n/a | n/a |
| Total cost, all tasks | $0.5915 | $0.0283 | $0.6416 |
| Cache hit rate | 96.0% | 74.0% | 89.2% |
| Median latency per LLM call (s) | 3.53 | 1.97 | 3.12 |
| Median wall-clock per task (s) | 2876 | 121 | 3000 |
| Switches (model changes between calls) | 0 | 0 | 0 |
| LLM calls | 32 | 16 | 28 |

## Per task

| Task | A | B | Best | A cost | B cost | Best cost |
|---|---|---|---|---|---|---|
| copier-org__copier-2646 | pass | FAIL | FAIL | $0.5915 | $0.0283 | $0.6416 |

## NOT RUN

These held-out runs do not exist. No figure in this file includes them. See KNOWN_GAPS.md for the reason.

| Config | Task |
|---|---|
| A | nesquena__hermes-webui-330_interface |
| A | pyinfra-dev__pyinfra-1679_interface |
| A | olofk__fusesoc-776_interface |
| A | sigma67__ytmusicapi-909_interface |
| B | nesquena__hermes-webui-330_interface |
| B | pyinfra-dev__pyinfra-1679_interface |
| B | olofk__fusesoc-776_interface |
| B | sigma67__ytmusicapi-909_interface |
| Best | nesquena__hermes-webui-330_interface |
| Best | pyinfra-dev__pyinfra-1679_interface |
| Best | olofk__fusesoc-776_interface |
| Best | sigma67__ytmusicapi-909_interface |

## Where Best did worse than A

- Best passed 0 of 1 against 1 for A.
- `copier-org__copier-2646`: A passed, Best did not.

## Checks

- Plugin loaded marker (`agent/routed/loaded.json`) present in 1 of 1 Best trials.
- Trials with a recorded exception: A 0, B 0, Best 1.
- Switch count from decision traces (Best): 0; from session model changes: 0.
- With 1 task(s) and one run each, one task is 100 percentage points of pass rate. Differences of one task cannot be told apart from run-to-run noise.

## Cost difference, Best against A (arithmetic on the rows above)

On the one task run, Best cost $0.6416 against $0.5915 for A, $0.0501 more. Neither run is a repeat of the other, so this difference cannot be attributed to the router.

## Run notes (what each trial was)

- **A** (`runs/A/`): Opus 5.5 pinned, reward 1.0, no exception. Agent execution 17:21:40 to 18:09:37 UTC (2,877 s).
- **B** (`runs/B/`): Gemini 3.5 Flash-Lite pinned, reward 0.0. This is the **third** attempt and it was cut off: the agent made 15 tool calls in about 2 minutes, then Google returned HTTP 429 (free-tier quota `GenerateContentInputTokensPerModelPerMinute-FreeTier`, limit 250,000) and the agent stopped. The 0.0 means the run was cut off. It is not a measure of what the cheap model can do. Attempts 1 and 2 are in `runs/_excluded/` (see FAILURES.md and KNOWN_GAPS.md).
- **Best** (`runs/Best/`): plugin with the rules engine, reward 0.0. The agent hit Harbor's 3,000 s agent timeout (`exception_info` in `result.json`). The last model response was at 18:12:34 UTC and it issued a command (the agent's own full test-suite run) did not return before the timeout at 18:38:32 UTC. **All 28 calls went to Opus** and no switch happened (`traces/copier-org__copier-2646.jsonl`).
- **Not run:** the four other held-out tasks, for all three configurations (table above). Reasons in KNOWN_GAPS.md.

