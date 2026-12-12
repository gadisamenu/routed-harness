# Failures

## Seen in the held-out runs

One row per failure of the plugin seen in `runs/`. The Scenario column holds the scenario id from PREDICTIONS.md when one fits, otherwise `none`. `scripts/brier.py` reads this column. I read: `runs/Best/*/*/agent/routed/decisions.jsonl` (28 records), the Best, A and B session files, and each `result.json`.

| ID | Scenario | What happened | Evidence |
|---|---|---|---|
| H1 | none | Best never used the cheap model. The rules engine advised tier 2 on 28 of 28 calls, and with no tier-2 model in the pool tier 2 resolves to Opus. On this task Best was Opus plus overhead and could save nothing. | `traces/copier-org__copier-2646.jsonl` (engine tier 2 in every record, rule R8-initial then R4-hold) |
| H2 | none | The step-up rule fired six times (turns 20 to 25) while already on the strongest model; only an effort change was possible and R7 held it. The record says "R3-step-up" although nothing changed. | same file, turns 20 to 25 |

**Not plugin failures, but failures of the runs** (so they match no scenario):

| ID | What happened | Evidence |
|---|---|---|
| R1 | B attempt 1: Google 429 on requests per minute after 20 messages | `runs/_excluded/B-copier-2646-quota-429` |
| R2 | B attempt 2: one call, OpenRouter 402 (credits) | `runs/_excluded/B-copier-attempt2-one-call` |
| R3 | B attempt 3: Google 429 on input tokens per minute after 15 tool calls | `runs/B/` |
| R4 | Best: agent timeout at 3,000 s; its last command, a full test-suite run, never returned | `runs/Best/*/*/result.json` |

R4 may or may not involve the plugin: the plugin only chooses the model and does not run commands, and A ran the same kind of work to completion in 2,877 s. I did not establish the cause.

## Misses explained

- **s1-warm-cache (0.25): did not happen.** The provider's cached-token counts were read correctly in every configuration: cache hit rates were 96.0% (A), 89.2% (Best) and 74.0% (B) in `RESULTS.md`, and `usage.cache_read` is non-zero in the Best records after the first call except at turn(s) 27 (a full re-write of the cache). No cached-token field was missed.
- **s2-sensitive-floor (0.10): not exercised.** No held-out call touched `payments/`, `auth/` or `billing/`; every Best decision record has `floor_tier` 1. The floor code could not fail on this task. This is a "no" because there was no chance to happen, not evidence that the floor works on real tasks (see KNOWN_GAPS item 18).
- **s3-double-trouble (0.03): did not happen**, since neither s1 nor s2 did.

## Found in testing before the held-out runs, fixed

These were plugin defects found by the integration tests in `docs/evidence/`. They are not held-out failures and match no scenario.

| ID | Scenario | What happened | Evidence |
|---|---|---|---|
| T1 | none | Repeated-edit signal was never windowed, so a settled run could never step back down | `test/core.test.ts` (windowed edits test) |
| T2 | none | Effort "off" reported by Pi for non-reasoning models was read as an effort change, logging a false "effort held" on every call | `src/index.ts` (route state now stores our own effort) |
| T3 | none | Estimator treated every switch as a cold write; a switch back to a model with a live cache was over-estimated by 284% | `docs/evidence/itest-stepup/decisions.jsonl`, `test/core.test.ts` |
| T4 | none | The sub-task child hung forever because its stdin was an open pipe | `src/index.ts` (`runChild`), `docs/evidence/itest-subtask/` |
| T5 | none | Sub-task cost estimate used a guessed 2,500-token overhead (82% too high) | `src/index.ts` (now measured from the parent's first call) |
