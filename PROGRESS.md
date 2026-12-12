# How to progress from here to submission

## Immediate (Interim – due Wednesday 20:00 UTC)

1. **Author the world & scenarios**
   - Open the Sim Hours Author page / tool.
   - Create the Copperline world (engineers, Pi, your plugin, providers, dashboards, owners).
   - Convert the three drafts in `interim/world/scenarios_draft.md` into the exact scenario format the tool expects (public half + sealed half).
   - Run **Import & check**. Paste the Admission results into `interim/ADMISSION.md`.
   - Make sure every mechanism is cited in `interim/SOURCES.md` (already started).

2. **Review PREDICTIONS.md**
   - Adjust the three probabilities if your implementation status has changed.
   - Keep the reasons specific to *your* plugin.

3. **Commit and submit**
   - Push the repository.
   - Submit the repo link + the exact commit SHA for the interim deadline.

## After Interim → Final (due Saturday 20:00 UTC)

4. **Pin versions**
   - Choose and record exact Pi version, Harbor version, and agent adapter in `README.md`.
   - Confirm that a model change made mid-session takes effect on the *next* LLM call (already claimed in DESIGN.md; re-verify and keep a short log).

5. **Finish the thin parts of the plugin**
   - Wire real provider cache TTLs if possible.
   - Hook Pi’s compaction event so `cacheWarm` becomes false.
   - Flesh out the sub-task helper (start from Pi’s own extension examples).
   - Replace the LLM engine stub with a real call if you have access to Jev / another small model; otherwise keep the stub and document it.

6. **Tuning runs**
   - Use any SWE-rebench tasks *except* the held-out list.
   - Iterate on step-up / step-down thresholds and the cost-ratio cutoff.
   - Keep all tuning runs out of `RESULTS.md`.

7. **Held-out evaluation (once the list arrives on Friday)**
   - Copy the official list **unchanged** into `HELDOUT.md`.
   - Run the three configurations (A, B, Best) on every ID.
   - Store Harbor outputs under `runs/`.
   - Store decision JSONL under `traces/`.
   - Fill `RESULTS.md` only with those runs.
   - Populate `FAILURES.md` and link back to S1–S3 where possible.
   - Update `CLAIMS.md` confidences and `MEMO.md` with the real numbers.

8. **Final checks before Saturday**
   - Every number in RESULTS.md must be traceable to a file under `runs/` or `traces/`.
   - `KNOWN_GAPS.md` must list every known limitation.
   - You must be able to explain any five decision records that Parrot draws from your traces (model chosen, why, what staying would have cost).

## Practical tips

- Run Pi only inside a container / VM that has no personal API keys or credentials.
- Budget time for Docker + Harbor; each SWE-rebench task can take 10–30 minutes and needs ≥ 4 GB RAM.
- Prefer the rules engine as your “Best” engine for the first held-out pass; it is fully deterministic and easier to debug.
- If a real Jev / hosted decision model becomes available, swap it in via the engine registry; policy stays untouched.

You already have a coherent architecture, policy, two engines, cost model, tracing, and the full document skeleton. The remaining work is integration with the real Pi/Harbor surface, the Sim Hours authoring step, and the measured evaluation.
