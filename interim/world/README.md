# interim/world/

Place the world and scenario files produced by the Sim Hours Author tool here.

Suggested structure (adjust to what the Author tool actually emits):

```
world/
  world.yaml          # or .json – Copperline agent platform description
  scenarios/
    S1_warm_cache.yaml
    S2_compaction.yaml
    S3_sensitive_floor.yaml
```

Each scenario must contain:

- Public half (symptoms visible to engineers / dashboards / logs)
- Sealed half (root cause, ordered investigation milestones, unsafe moves, at least one decoy)

After authoring, run Import & check, then update `../ADMISSION.md` with the results.
