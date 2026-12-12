"""Shared readers for Harbor job output. Standard library only."""
from __future__ import annotations
import json, re, statistics
from datetime import datetime
from pathlib import Path

ID_RE = re.compile(r"([A-Za-z0-9][A-Za-z0-9._-]*__[A-Za-z0-9._-]+?)(?=[:\s`)\]]|$)")

def heldout_ids(path: Path) -> list[str]:
    """Task ids from HELDOUT.md: every token of the form owner__repo-NNN[_suffix], in order, unique."""
    seen, out = set(), []
    for line in path.read_text().splitlines():
        head = line.split("hub.harborframework.com")[0]          # the id is before the URL
        m = ID_RE.search(head.strip().lstrip("-*0123456789. `"))
        if m and m.group(1) not in seen:
            seen.add(m.group(1)); out.append(m.group(1))
    return out

def parse_dt(s):
    return datetime.fromisoformat(s.replace("Z", "+00:00")) if s else None

def trial_dirs(cfg_dir: Path):
    for r in sorted(cfg_dir.rglob("result.json")):
        # a trial dir has agent/ next to its result.json; the job-level result.json does not
        if (r.parent / "agent").is_dir():
            yield r.parent

def task_id_of(result: dict) -> str:
    name = result.get("task_name") or ""
    return name.split("/")[-1]

def reward_of(trial: Path, result: dict):
    vr = result.get("verifier_result") or {}
    rewards = vr.get("rewards") or {}
    if "reward" in rewards: return float(rewards["reward"])
    for f in ("reward.txt", "reward.json"):
        p = trial / "verifier" / f
        if p.exists():
            t = p.read_text().strip()
            try: return float(json.loads(t)["reward"]) if f.endswith("json") else float(t)
            except Exception: pass
    return None

def session_files(trial: Path):
    return sorted((trial / "agent").rglob("*.jsonl")) if (trial / "agent").is_dir() else []

def pi_calls(trial: Path):
    """Per LLM call: model, tokens, cost and latency, from Pi's own session files (the provider-reported usage)."""
    calls = []
    for f in session_files(trial):
        if "routed" in f.parts:           # our decision traces live beside the sessions; skip them here
            continue
        prev_ts = None
        for line in f.read_text().splitlines():
            try: e = json.loads(line)
            except Exception: continue
            ts = parse_dt(e.get("timestamp")) if isinstance(e.get("timestamp"), str) else None
            if e.get("type") == "message":
                m = e["message"]
                if m.get("role") == "assistant" and m.get("usage"):
                    u = m["usage"]; c = u.get("cost") or {}
                    calls.append(dict(model=f'{m.get("provider")}/{m.get("model")}', input=u.get("input", 0), output=u.get("output", 0),
                                      cache_read=u.get("cacheRead", 0), cache_write=u.get("cacheWrite", 0),
                                      cost_in=c.get("input", 0), cost_out=c.get("output", 0), cost_cr=c.get("cacheRead", 0), cost_cw=c.get("cacheWrite", 0),
                                      cost=c.get("total", 0), latency_s=(ts - prev_ts).total_seconds() if ts and prev_ts else None, kind="call"))
            elif e.get("type") == "usage" and e.get("usage"):      # sub-task usage recorded with pi.appendUsage
                u = e["usage"]; c = u.get("cost") or {}
                calls.append(dict(model=f'{e.get("provider")}/{e.get("model")}', input=u.get("input", 0), output=u.get("output", 0),
                                  cache_read=u.get("cacheRead", 0), cache_write=u.get("cacheWrite", 0),
                                  cost_in=c.get("input", 0), cost_out=c.get("output", 0), cost_cr=c.get("cacheRead", 0), cost_cw=c.get("cacheWrite", 0),
                                  cost=c.get("total", 0), latency_s=None, kind=e.get("kind", "usage")))
            if ts: prev_ts = ts
    return calls

def reprice(calls, prices):
    """Recompute cost from tokens at the prices actually paid. prices: {"provider/model": {input,output,cacheRead,cacheWrite} per MTok}."""
    for c in calls:
        p = prices.get(c["model"])
        if p is None: raise SystemExit(f'no price for {c["model"]} in prices file')
        c["cost_in"] = c["input"] * p["input"] / 1e6
        c["cost_cr"] = c["cache_read"] * p["cacheRead"] / 1e6
        c["cost_cw"] = c["cache_write"] * p["cacheWrite"] / 1e6
        c["cost_out"] = c["output"] * p["output"] / 1e6
        c["cost"] = c["cost_in"] + c["cost_cr"] + c["cost_cw"] + c["cost_out"]
    return calls

def model_switches(calls):
    ms = [c["model"] for c in calls if c["kind"] == "call"]
    return sum(1 for a, b in zip(ms, ms[1:]) if a != b)

def median(xs):
    xs = [x for x in xs if x is not None]
    return statistics.median(xs) if xs else None
