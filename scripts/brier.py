#!/usr/bin/env python3
"""Brier score of PREDICTIONS.md against FAILURES.md (Brier 1950): mean of (p - o)^2, o = 1 if the scenario happened.
PREDICTIONS.md needs a table whose first cell is the scenario id (s1-..., s2-...) and which has one probability cell 0..1 in bold.
FAILURES.md must mention a scenario id in the 'Scenario' column of its table for every failure that matches one, 'none' otherwise.
Usage: brier.py --predictions PREDICTIONS.md --failures FAILURES.md --out BRIER.md"""
import argparse, re
from pathlib import Path
ap = argparse.ArgumentParser(); ap.add_argument("--predictions", default="PREDICTIONS.md"); ap.add_argument("--failures", default="FAILURES.md"); ap.add_argument("--out", default="BRIER.md"); a = ap.parse_args()
pred = {}
for line in Path(a.predictions).read_text().splitlines():
    m = re.match(r"\|\s*(s\d+[\w-]*)\s*\|.*?\*\*(\d?\.?\d+)\*\*", line)
    if m: pred[m.group(1)] = float(m.group(2))
ftxt = Path(a.failures).read_text()
happened = {s: bool(re.search(r"\|\s*" + re.escape(s) + r"\s*\|", ftxt)) for s in pred}
terms = {s: (p - (1.0 if happened[s] else 0.0)) ** 2 for s, p in pred.items()}
score = sum(terms.values()) / len(terms)
base = sum(((sum(happened.values()) / len(happened)) - (1.0 if happened[s] else 0.0)) ** 2 for s in pred) / len(pred)
out = ["# BRIER", "", "| Scenario | Predicted | Happened | (p - o)^2 |", "|---|---|---|---|"]
out += [f"| {s} | {pred[s]:.2f} | {'yes' if happened[s] else 'no'} | {terms[s]:.4f} |" for s in pred]
out += ["", f"**Brier score: {score:.4f}** (lower is better).", f"- Always predicting 0.5 scores 0.2500.", f"- Always predicting the observed rate ({sum(happened.values())}/{len(happened)}) scores {base:.4f}, which needs hindsight.",
        "- The predictions file was committed late (see PREDICTIONS.md header); this score is a late forecast, not an interim one."]
Path(a.out).write_text("\n".join(out) + "\n"); print("\n".join(out))
