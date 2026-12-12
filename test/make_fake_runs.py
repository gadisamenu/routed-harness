#!/usr/bin/env python3
"""SYNTHETIC Harbor job directories, for testing scripts/ only. Never copy the output into runs/.
Shapes follow Harbor 0.28.0 (result.json, verifier/reward.txt) and Pi's session format (docs/session-format.md)."""
import json, sys, random
from datetime import datetime, timedelta, timezone
from pathlib import Path
out = Path(sys.argv[1]); random.seed(1)
IDS = [l.split(":")[0].strip() for l in Path(__file__).resolve().parent.parent.joinpath("HELDOUT.md").read_text().splitlines() if "__" in l and ":" in l]
PRICES = {"anthropic/claude-sonnet-5-5": (3, 15, .3, 3.75), "anthropic/claude-haiku-5-5": (1, 5, .1, 1.25), "openai/gpt-5.6-terra": (1.5, 7.5, .15, 1.5)}
real = [json.loads(l) for l in Path(__file__).resolve().parent.parent.joinpath("docs/evidence/itest-stepup/decisions.jsonl").read_text().splitlines()]
def session(models, t0):
    ts, lines, cache = t0, [], 0
    for i, m in enumerate(models):
        ts += timedelta(seconds=1 + random.random() * 3)
        p = PRICES[m]; inp, cr, cw, o = 400, 3000 + 800 * i, 0, 300
        cost = dict(input=inp * p[0] / 1e6, output=o * p[1] / 1e6, cacheRead=cr * p[2] / 1e6, cacheWrite=cw * p[3] / 1e6)
        cost["total"] = sum(cost.values())
        prov, mid = m.split("/")
        lines.append(json.dumps(dict(type="message", id=f"a{i}", parentId=None, timestamp=ts.isoformat(), message=dict(role="assistant", provider=prov, model=mid, usage=dict(input=inp, output=o, cacheRead=cr, cacheWrite=cw, totalTokens=inp + cr + o, cost=cost)))))
        ts += timedelta(seconds=2); lines.append(json.dumps(dict(type="message", id=f"t{i}", parentId=None, timestamp=ts.isoformat(), message=dict(role="toolResult", content="ok"))))
    return "\n".join(lines) + "\n", ts
cfgs = {"A": ["anthropic/claude-sonnet-5-5"] * 12, "B": ["anthropic/claude-haiku-5-5"] * 14,
        "Best": ["anthropic/claude-haiku-5-5"] * 5 + ["openai/gpt-5.6-terra"] * 5 + ["anthropic/claude-haiku-5-5"] * 4}
passes = {"A": [1, 1, 1, 0, 1], "B": [0, 1, 0, 0, 1], "Best": [1, 1, 0, 0, 1]}
for cfg, models in cfgs.items():
    for k, tid in enumerate(IDS):
        t0 = datetime(2026, 12, 12, 9, 0, tzinfo=timezone.utc) + timedelta(minutes=20 * k)
        trial = out / cfg / f"{cfg}-{tid}" / f"{tid}__abc{k}"
        (trial / "agent" / "pi" / "sessions").mkdir(parents=True); (trial / "verifier").mkdir(parents=True)
        text, end = session(models, t0)
        (trial / "agent" / "pi" / "sessions" / "s.jsonl").write_text(text)
        (trial / "verifier" / "reward.txt").write_text(str(float(passes[cfg][k])))
        (trial / "result.json").write_text(json.dumps(dict(task_name=f"swe-rebench/{tid}", trial_name=trial.name, started_at=t0.isoformat(), finished_at=(end + timedelta(seconds=30)).isoformat(),
            agent_execution=dict(started_at=t0.isoformat(), finished_at=end.isoformat()), verifier_result=dict(rewards={"reward": float(passes[cfg][k])}), exception_info=None)))
        if cfg == "Best":
            (trial / "agent" / "routed").mkdir()
            (trial / "agent" / "routed" / "loaded.json").write_text(json.dumps(dict(plugin="routed-harness")))
            (trial / "agent" / "routed" / "decisions.jsonl").write_text("\n".join(json.dumps(r) for r in real) + "\n")
print("synthetic runs in", out)
