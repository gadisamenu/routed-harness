#!/usr/bin/env python3
"""Check the switch/stay estimates in traces/ against the usage the provider reported. Writes traces/RECONCILE.md.
Usage: reconcile.py --traces traces"""
import argparse, json, statistics
from pathlib import Path
ap = argparse.ArgumentParser(); ap.add_argument("--traces", default="traces"); ap.add_argument("--out", default=None); a = ap.parse_args()
rows = []
for f in sorted(Path(a.traces).glob("*.jsonl")):
    for l in f.read_text().splitlines():
        r = json.loads(l); e, u = r.get("estimate"), r.get("usage")
        if not e or not u or e.get("chosen_usd") is None: continue
        est, act = e["chosen_usd"], u["cost_usd"]
        rows.append(dict(task=f.stem, id=r["decision_id"], kind="switch" if r["switched"] else "stay", warm=e["cache_warm"], est=est, act=act,
                         err=(est - act) / act if act else None, rule=r["policy"]["rule"], other=(e["stay_usd"] if r["switched"] else e["switch_usd"])))
out = ["# RECONCILE: estimated vs reported cost of the call that followed a priced decision", "",
       "Estimate = the cost the plugin logged for the option it chose. Reported = cost from the provider's usage for that call.", "",
       "| Task | Decision | Kind | Cache warm | Rule | Estimate | Reported | Error | Other option |", "|---|---|---|---|---|---|---|---|---|"]
for r in rows:
    out.append(f"| {r['task']} | {r['id'][-14:]} | {r['kind']} | {r['warm']} | {r['rule']} | ${r['est']:.4f} | ${r['act']:.4f} | {r['err']*100:+.0f}% | ${r['other']:.4f} |" if r["err"] is not None else f"| {r['task']} | {r['id'][-14:]} | {r['kind']} | {r['warm']} | {r['rule']} | ${r['est']:.4f} | ${r['act']:.4f} | n/a | |")
errs = [abs(r["err"]) for r in rows if r["err"] is not None]
out += ["", "## Summary", ""]
if errs:
    for kind in ("switch", "stay"):
        k = [abs(r["err"]) for r in rows if r["kind"] == kind and r["err"] is not None]
        if k: out.append(f"- {kind}: {len(k)} decisions, median absolute error {statistics.median(k)*100:.0f}%, worst {max(k)*100:.0f}%.")
    sw = [r for r in rows if r["kind"] == "switch"]
    wrong = [r for r in sw if r["other"] < r["act"]]
    out.append(f"- Of {len(sw)} switches, {len(wrong)} cost more than the logged cost of staying would have been in the same call (a switch for quality, a forced floor, or a bad estimate; the rule column says which).")
else:
    out.append("- No priced decisions with usage were found.")
text = "\n".join(out) + "\n"; Path(a.out or Path(a.traces) / "RECONCILE.md").write_text(text); print(text)
