#!/usr/bin/env python3
"""Build RESULTS.md from HELDOUT.md and runs/. Every figure is computed here from the committed run files.
Usage: results.py --heldout HELDOUT.md --runs runs --out RESULTS.md [--prices prices.json]"""
from __future__ import annotations
import argparse, json, sys
from pathlib import Path
from common import *

CONFIGS = ["A", "B", "Best"]

def load(runs: Path, ids, prices):
    data = {c: {} for c in CONFIGS}; extra = []
    for cfg in CONFIGS:
        for t in trial_dirs(runs / cfg):
            res = json.loads((t / "result.json").read_text()); tid = task_id_of(res)
            if tid not in ids: extra.append((cfg, tid)); continue
            fin = parse_dt(res.get("finished_at")) or datetime.min
            if tid in data[cfg] and data[cfg][tid]["finished"] >= fin: continue     # keep the latest attempt
            calls = pi_calls(t)
            if prices: reprice(calls, prices)
            ae = res.get("agent_execution") or {}
            wall = (parse_dt(ae.get("finished_at")) - parse_dt(ae.get("started_at"))).total_seconds() if ae.get("started_at") and ae.get("finished_at") else None
            tr = t / "agent" / "routed" / "decisions.jsonl"
            decisions = [json.loads(l) for l in tr.read_text().splitlines()] if tr.exists() else []
            data[cfg][tid] = dict(trial=str(t), finished=fin, reward=reward_of(t, res), calls=calls, wall=wall, decisions=decisions,
                                  loaded=(t / "agent" / "routed" / "loaded.json").exists(), exception=bool(res.get("exception_info")))
    return data, extra

def agg(rows):
    calls = [c for r in rows for c in r["calls"]]
    passed = sum(1 for r in rows if r["reward"] == 1.0)
    prompt = sum(c["input"] + c["cache_read"] + c["cache_write"] for c in calls)
    cost = sum(c["cost"] for c in calls)
    pp = (lambda x: x / passed) if passed else (lambda x: None)
    return dict(n=len(rows), passed=passed, cost=cost, cost_per_passed=pp(cost),
                cached=pp(sum(c["cost_cr"] for c in calls)), uncached=pp(sum(c["cost_in"] + c["cost_cw"] for c in calls)), output=pp(sum(c["cost_out"] for c in calls)),
                hit=(sum(c["cache_read"] for c in calls) / prompt) if prompt else None,
                lat=median([c["latency_s"] for c in calls]), wall=median([r["wall"] for r in rows]),
                switches=sum(model_switches(r["calls"]) for r in rows),
                ncalls=len([c for c in calls if c["kind"] == "call"]))

f = lambda x, d=4, p="$": "n/a" if x is None else f"{p}{x:.{d}f}"

def main():
    ap = argparse.ArgumentParser(); ap.add_argument("--heldout", default="HELDOUT.md"); ap.add_argument("--runs", default="runs")
    ap.add_argument("--out", default="RESULTS.md"); ap.add_argument("--prices")
    ap.add_argument("--partial", action="store_true", help="report only tasks that have a result for all three configs; list every other held-out task as NOT RUN"); a = ap.parse_args()
    ids = heldout_ids(Path(a.heldout))
    if not ids: sys.exit("no task ids found in HELDOUT.md")
    prices = json.loads(Path(a.prices).read_text()) if a.prices else None
    data, extra = load(Path(a.runs), ids, prices)
    missing = [(c, i) for c in CONFIGS for i in ids if i not in data[c]]
    all_ids = list(ids); not_run = []
    if missing and not a.partial:
        sys.exit("MISSING RUNS (RESULTS.md would score 1 on Results integrity):\n" + "\n".join(f"  {c}: {i}" for c, i in missing) + "\nRe-run with --partial to report only the tasks that have all three configurations, with the rest listed as NOT RUN.")
    if missing:
        ids = [i for i in all_ids if all(i in data[c] for c in CONFIGS)]
        not_run = [(c, i) for c, i in missing]
        if not ids: sys.exit("no held-out task has a result for all three configurations")
    if extra: print("WARNING: ignored runs on tasks that are not in HELDOUT.md:", extra, file=sys.stderr)
    A = {c: agg([data[c][i] for i in ids]) for c in CONFIGS}
    out = ["# RESULTS", "", (f"Held-out tasks reported: {len(ids)} of {len(all_ids)} (HELDOUT.md). The other {len(all_ids) - len(ids)} are listed under NOT RUN and have no figures." if not_run else f"Held-out tasks: {len(ids)} (HELDOUT.md)."), "Every figure below is computed by `scripts/results.py` from `runs/`.",
           f"Cost source: {'recomputed from tokens at the prices in ' + a.prices if prices else 'the per-call cost Pi recorded from its model catalog prices'}.", "",
           "| Figure | A (strongest, pinned) | B (cheapest, pinned) | Best (plugin) |", "|---|---|---|---|"]
    row = lambda name, fn: out.append(f"| {name} | " + " | ".join(fn(A[c]) for c in CONFIGS) + " |")
    row("Tasks passed", lambda x: f"{x['passed']} / {x['n']}")
    row("Cost per passed task, total", lambda x: f(x["cost_per_passed"]))
    row("  cached input", lambda x: f(x["cached"]))
    row("  uncached input", lambda x: f(x["uncached"]))
    row("  output", lambda x: f(x["output"]))
    row("Total cost, all tasks", lambda x: f(x["cost"]))
    row("Cache hit rate", lambda x: f(x["hit"] * 100 if x["hit"] is not None else None, 1, "") + ("%" if x["hit"] is not None else ""))
    row("Median latency per LLM call (s)", lambda x: f(x["lat"], 2, ""))
    row("Median wall-clock per task (s)", lambda x: f(x["wall"], 0, ""))
    row("Switches (model changes between calls)", lambda x: str(x["switches"]))
    row("LLM calls", lambda x: str(x["ncalls"]))
    out += ["", "## Per task", "", "| Task | A | B | Best | A cost | B cost | Best cost |", "|---|---|---|---|---|---|---|"]
    ok = lambda r: "pass" if r["reward"] == 1.0 else ("FAIL" if r["reward"] is not None else "no result")
    tot = lambda r: sum(c["cost"] for c in r["calls"])
    for i in ids:
        r = [data[c][i] for c in CONFIGS]
        out.append(f"| {i} | " + " | ".join(ok(x) for x in r) + " | " + " | ".join(f(tot(x)) for x in r) + " |")
    if not_run:
        out += ["", "## NOT RUN", "", "These held-out runs do not exist. No figure in this file includes them. See KNOWN_GAPS.md for the reason.", "", "| Config | Task |", "|---|---|"]
        out += [f"| {c} | {i} |" for c, i in not_run]
    out += ["", "## Where Best did worse than A", ""]
    worse = []
    for i in ids:
        a_, b_ = data["A"][i], data["Best"][i]
        if a_["reward"] == 1.0 and b_["reward"] != 1.0: worse.append(f"- `{i}`: A passed, Best did not.")
        elif tot(b_) > tot(a_): worse.append(f"- `{i}`: Best cost {f(tot(b_))} against {f(tot(a_))} for A.")
    if A["Best"]["passed"] < A["A"]["passed"]: worse.insert(0, f"- Best passed {A['Best']['passed']} of {A['Best']['n']} against {A['A']['passed']} for A.")
    cp = (A["Best"]["cost_per_passed"], A["A"]["cost_per_passed"])
    if cp[0] is not None and cp[1] is not None and cp[0] > cp[1]: worse.insert(0, f"- Cost per passed task: Best {f(cp[0])} against {f(cp[1])} for A.")
    if A["Best"]["lat"] is not None and A["A"]["lat"] is not None and A["Best"]["lat"] > A["A"]["lat"]: worse.append(f"- Median call latency: Best {A['Best']['lat']:.2f}s against {A['A']['lat']:.2f}s for A.")
    out += worse or ["- On these tasks Best was not worse than A on pass count, cost per task or latency."]
    nl = sum(1 for i in ids if data["Best"][i]["loaded"])
    out += ["", "## Checks", "", f"- Plugin loaded marker (`agent/routed/loaded.json`) present in {nl} of {len(ids)} Best trials.",
            f"- Trials with a recorded exception: " + ", ".join(f"{c} {sum(1 for i in ids if data[c][i]['exception'])}" for c in CONFIGS) + ".",
            f"- Switch count from decision traces (Best): {sum(1 for i in ids for d in data['Best'][i]['decisions'] if d.get('switched'))}; from session model changes: {A['Best']['switches']}.",
            f"- With {len(ids)} task(s) and one run each, one task is {100 // len(ids)} percentage points of pass rate. Differences of one task cannot be told apart from run-to-run noise."]
    Path(a.out).write_text("\n".join(out) + "\n"); print("\n".join(out))
    Path(a.out).with_suffix(".json").write_text(json.dumps({c: {k: v for k, v in A[c].items()} for c in CONFIGS}, indent=2, default=str))

if __name__ == "__main__":
    main()