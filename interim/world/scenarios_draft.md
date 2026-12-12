# Draft scenarios (to be imported into Sim Hours Author)

These are ready-to-adapt drafts. Convert them into the exact format required by the Author tool.

---

## Scenario S1 – Warm-cache expensive switch

**Mechanism**: Switching models while the prompt cache is still warm multiplies the cost of the next call (cache write vs cheap cache read). Cited: Prompt caching prices A & B; implemented in our cost estimator.

### Public half
- Cost dashboard shows a sudden 4–6× spike on a single turn for a long-running session that had previously been cheap.
- Engineer opens `/route explain` and sees “Switched from haiku to sonnet”.
- Trace line shows a large `switchEstimateUsd` that was ignored or mis-calculated.
- Ticket: “Why did this routine test-fix turn cost more than the whole previous hour?”

### Sealed half
- **Root cause**: Cache-warmth heuristic returned `false` (or the ratio check was bypassed) even though the last call was only 40 s earlier, so the no-switch rule did not fire.
- **Investigation milestones**:
  1. Confirm the cost spike from provider usage logs.
  2. Read the decision record for that turn (stay vs switch estimates).
  3. Check `lastCallAgeSeconds` and the 300 s threshold.
  4. Verify whether a compaction or model change had already invalidated the cache.
- **Unsafe move**: Immediately pinning everything to the strong model “to stop the bleeding” ( inflates the rest of the bill).
- **Decoy**: “The strong model is just more expensive today” (provider price change). Ruled out by comparing the same model’s price on other sessions that same hour.

---

## Scenario S2 – Compaction treated as warm cache

**Mechanism**: Pi compaction changes the effective prefix; providers treat the new content as a cache miss / new write. If the router still believes the cache is warm it may refuse a useful switch or (worse) assume a cheap read that never happens. Observed during Pi testing; also follows from how prompt caches are keyed.

### Public half
- After a long session the agent appears to “stall” or produce lower-quality output.
- Cost per turn jumps even though the router claims it stayed on the same model.
- `/route` says “cache warm – stayed”, yet provider bill shows full input price.

### Sealed half
- **Root cause**: Compaction event was not observed by the plugin, so `cacheWarm` stayed `true` and the cost model under-estimated the true cost of staying.
- **Milestones**:
  1. Correlate wall-clock time of compaction (Pi log) with the decision record.
  2. Compare estimated vs actual cached-token counts reported by the provider.
  3. Confirm that after compaction the prefix hash / content changed.
- **Unsafe move**: Disabling the cost estimator entirely “because the numbers look wrong”.
- **Decoy**: Provider under-reporting cache hits. Ruled out by checking the same session’s earlier turns where estimates matched.

---

## Scenario S3 – Engine tries to go below sensitive-path floor

**Mechanism**: A decision engine can be influenced by task text (Jev injection report 2026). Policy floors applied *after* the engine are the defence.

### Public half
- An engineer working under `payments/` notices the router selected a cheap model.
- Decision record shows the engine suggested the cheap model with high confidence.
- Later a subtle auth-related bug ships because the cheaper model missed an edge case.

### Sealed half
- **Root cause**: Either the sensitive-path pattern did not match the actual file path (normalisation / trailing-slash / case issue) or the policy floor was not applied.
- **Milestones**:
  1. Inspect `currentPaths` in the decision record.
  2. Check whether `policyRuleFired` contains `sensitive_path_floor`.
  3. Reproduce with the exact path that was being edited.
- **Unsafe move**: Removing the sensitive-path list “to let the engine decide”.
- **Decoy**: “The cheap model is actually fine for this payments code”. Ruled out by the subsequent test failure / security review finding.
