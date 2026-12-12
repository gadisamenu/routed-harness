#!/usr/bin/env python3
"""Copy each Best trial's decision records into traces/<task>.jsonl and fill in the task outcome from the verifier.
Usage: join_outcome.py --heldout HELDOUT.md --runs runs --traces traces"""
import argparse, json
from pathlib import Path
from common import *
ap = argparse.ArgumentParser(); ap.add_argument("--heldout", default="HELDOUT.md"); ap.add_argument("--runs", default="runs"); ap.add_argument("--traces", default="traces")
a = ap.parse_args(); ids = set(heldout_ids(Path(a.heldout))); Path(a.traces).mkdir(exist_ok=True)
n = 0
for t in trial_dirs(Path(a.runs) / "Best"):
    res = json.loads((t / "result.json").read_text()); tid = task_id_of(res)
    src = t / "agent" / "routed" / "decisions.jsonl"
    if tid not in ids or not src.exists(): continue
    ok = reward_of(t, res) == 1.0
    lines = []
    for l in src.read_text().splitlines():
        r = json.loads(l); r["task_id"] = tid; r["outcome"] = {"resolved": ok}; lines.append(json.dumps(r))
    (Path(a.traces) / f"{tid}.jsonl").write_text("\n".join(lines) + "\n"); n += len(lines)
print(f"wrote {n} decision records to {a.traces}/")
