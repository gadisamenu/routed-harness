# Failures

## Seen in the held-out runs

One row per failure of the plugin seen in `runs/`. The Scenario column holds the scenario id from PREDICTIONS.md (`s1-warm-cache`, `s2-sensitive-floor`, `s3-double-trouble`) when one fits, otherwise `none`. `scripts/brier.py` reads this column.

| ID | Scenario | What happened | Evidence |
|---|---|---|---|
| | | | |

If nothing failed, write that here and say which runs you read. Explain each prediction that did not happen (the rubric asks).

## Misses explained

[For each scenario in PREDICTIONS.md that did not happen: why not, with the trace or run that shows it.]

## Found in testing before the held-out runs, fixed

These were plugin defects found by the integration tests in `docs/evidence/`. They are not held-out failures and match no scenario.

| ID | Scenario | What happened | Evidence |
|---|---|---|---|
| T1 | none | Repeated-edit signal was never windowed, so a settled run could never step back down | `test/core.test.ts` (windowed edits test) |
| T2 | none | Effort "off" reported by Pi for non-reasoning models was read as an effort change, logging a false "effort held" on every call | `src/index.ts` (route state now stores our own effort) |
| T3 | none | Estimator treated every switch as a cold write; a switch back to a model with a live cache was over-estimated by 284% | `docs/evidence/itest-stepup/decisions.jsonl`, `test/core.test.ts` |
| T4 | none | The sub-task child hung forever because its stdin was an open pipe | `src/index.ts` (`runChild`), `docs/evidence/itest-subtask/` |
| T5 | none | Sub-task cost estimate used a guessed 2,500-token overhead (82% too high) | `src/index.ts` (now measured from the parent's first call) |
