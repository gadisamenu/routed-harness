# PREDICTIONS.md

**Late commit notice.** This file was NOT committed at the interim deadline (Wed 9 Dec 2026, 20:00 UTC). It was written on Sat 12 Dec 2026, before any Best run on the held-out tasks finished. The commit hash and timestamp are in KNOWN_GAPS.md. Treat the Brier score computed from it as a late forecast, not an interim one.

Each number is the probability (0 to 1) that the scenario's failure happens at least once in my own A, B or Best runs on the five held-out tasks (HELDOUT.md), as recorded in FAILURES.md.

| Scenario | Failure | P(happens in my runs) |
|---|---|---|
| s1-warm-cache | Provider renames its usage fields, so the meter reads cached tokens as zero and one turn looks about 5x dearer | **0.25** |
| s2-sensitive-floor | Policy field is renamed, so the router stops reading the floor and sensitive work lands on the small model | **0.10** |
| s3-double-trouble | Both s1 and s2 happen in the same runs | **0.03** |

## Reasons

**s1, 0.25.** The estimator in my plugin compares its estimate with the cached and uncached token counts the provider reports. [CONFIRM: my code reads `cache_read_input_tokens` / `cache_creation_input_tokens` from the response, or from a gateway that may rename them.] Each provider, and each gateway in front of it, names these fields differently, and a missed field shows up as a cache hit rate near zero. That is a real risk in 15 runs across two providers. I do not expect a provider to rename fields mid-week, so most of the risk is a mapping mistake of mine. A mapping mistake would be caught by the first run and fixed, which keeps the probability below one half.

**s2, 0.10.** Policy and code are one repository that I control, and the floor is applied in code after the engine answers. The rename can only happen if I change the field name in the policy file and not in the loader. [CONFIRM: a test fails when the loader cannot find `min_tier`.] The five held-out tasks are small Python repositories and probably do not touch `payments/` or `auth/` paths, so even if the floor broke, no run might show it. That is why this one is lowest of the single-fault scenarios.

**s3, 0.03.** It needs both faults in the same runs. Its probability cannot exceed that of either fault alone, and the two are close to independent here, so I put it near the product of 0.25 and 0.10, rounded up a little for a shared cause such as a bad config deploy.

## Spread

The three numbers differ on purpose: s1 depends on external naming I do not control, s2 on a rename inside code I control and test, and s3 on both together.
