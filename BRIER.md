# BRIER

| Scenario | Predicted | Happened | (p - o)^2 |
|---|---|---|---|
| s1-warm-cache | 0.25 | no | 0.0625 |
| s2-sensitive-floor | 0.10 | no | 0.0100 |
| s3-double-trouble | 0.03 | no | 0.0009 |

**Brier score: 0.0245** (lower is better).
- Always predicting 0.5 scores 0.2500.
- Always predicting the observed rate (0/3) scores 0.0000, which needs hindsight.
- The predictions file was committed late (see PREDICTIONS.md header); this score is a late forecast, not an interim one.
