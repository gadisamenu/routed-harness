# Claims

Each claim has a confidence and the file behind it. Confidence is about what the evidence in this repository supports, not about how the router would do in general.

## Claims about the code (supported before the held-out runs)

| # | Claim | Confidence | File behind it |
|---|---|---|---|
| 1 | No engine answer, task text or signal combination can put a decision below a floor | High for the code paths tested (every combination of 4 path sets, 3 tiers, 3 current models, 2 signal sets, 2 spend levels) | `test/core.test.ts` ("FLOOR holds for every ..."), `docs/evidence/itest-floor/decisions.jsonl` |
| 2 | The estimator reproduces the brief's example (stay 3,000, switch 15,000 token-equivalents) | High | `test/core.test.ts` (first test) |
| 3 | In Pi 1.10.0 a model chosen by `route()` is the model of the very next request | High with an OpenAI-compatible fake provider; not shown with Anthropic or Google themselves | `docs/evidence/itest-stepup/requests.jsonl` (request 6 follows the decision at turn 5) |
| 4 | Switching back to a model whose own cache is still alive costs much less than a cold switch, and the estimator now models it | Medium: shown on a fake provider; real cache behaviour may differ | `test/core.test.ts` (last test), `docs/evidence/itest-stepup/decisions.jsonl` (turn 10) |
| 5 | A sub-task child sees only its spec and the parent's cache is untouched while it runs | Medium: one test, fake provider | `docs/evidence/itest-subtask/requests.jsonl` (child request has 1,466 prompt tokens; parent's next call read 1,483 cached) |
| 6 | With `ROUTED_OFF=1` every request goes to the pinned model | Medium: the `/route-off` command itself was not exercised | `docs/evidence/itest-off/requests.jsonl` |
| 7 | Policy and engines are separate: the policy module imports no engine | High | `src/core/policy.ts` (imports), `src/core/engines.ts` |

## Claims about the held-out runs

Fill these in from RESULTS.md, traces/RECONCILE.md and BRIER.md once the runs are in. Rules for this section:
- State a claim about pass rate only as "N of 5", and say that one task is 20 points.
- A cost claim names the configuration it is against (A, the model the client runs today) and the figure's file.
- Say where Best did worse than A, with the row of RESULTS.md that shows it.
- Do not claim routing "saves" money unless cost per passed task is lower **and** passes are not lower; otherwise say what you saw.

| # | Claim | Confidence | File behind it |
|---|---|---|---|
| 8 | On the one task run, Best cost $0.6416 and A cost $0.5915. Best has no passed task, so there is no cost per passed task for Best. | High for the figures; no inference about routing in general | RESULTS.md, `runs/` |
| 9 | A passed (1 of 1); B scored 0 (1 of 1) because its run was cut off by an API quota error; Best scored 0 (1 of 1) after an agent timeout. | High for what happened. No claim about how good any model or the router is: one task, one run each | RESULTS.md, `runs/_excluded/`, `runs/Best/*/*/result.json` |
| 10 | There is no held-out evidence on whether the stay and switch estimates match reported usage: no priced switch occurred. | High | `traces/RECONCILE.md` (empty), `traces/copier-org__copier-2646.jsonl` (`estimate` is null in all 28 records) |
| 11 | No switch happened, so no switch "paid" or failed to pay on held-out runs. | High | same file |
| 12 | The plugin loaded inside a Harbor container and wrote one decision record per call (28). | High | `runs/Best/*/*/agent/routed/loaded.json`, `decisions.jsonl` |
| 13 | In this two-model pool, tier-2 advice resolves to Opus, so the router stays on Opus unless the engine advises tier 1. | High | engine tier 2 in 28 of 28 records; `src/core/policy.ts` (`modelForTier`) |

## Weakest claim

Claims 3 and 4 (a switch takes effect on the next call; a live cache makes a switch back cheap) rest on a fake provider and one test each, not on Anthropic or Google. Every held-out claim rests on one task and one run per configuration, and B's row is a cut-off run, so it says nothing about the cheap model's ability.
