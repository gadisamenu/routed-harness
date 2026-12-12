# RESULTS.md

Comparison of configurations A, B and Best on the held-out tasks listed in HELDOUT.md.

**Do not report any other tasks.**

| Config | Tasks passed / total | Cost / passed task (cached + uncached + output) | Cache hit rate | Median latency / LLM call | Wall-clock / task | # switches |
|--------|----------------------|--------------------------------------------------|----------------|---------------------------|-------------------|------------|
| A (strongest pinned) | – / – | – | – | – | – | 0 |
| B (cheapest pinned)  | – / – | – | – | – | – | 0 |
| Best (router)        | – / – | – | – | – | – | – |

Notes:
- All figures must be derived from the files under `runs/` and the decision records under `traces/`.
- Where Best is worse than A on pass rate, say so explicitly.
- Fill this table only after the held-out runs are complete.
