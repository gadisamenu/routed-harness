#!/usr/bin/env python3
"""Check the model pool rules from the brief: >=2 models, >=2 providers, priciest >=3x the cheapest per token.
Prices come from policy/policy.json -> prices_usd_per_mtok (fill with the prices you pay). Usage: check_pool.py [policy.json]"""
import json, sys
p = json.load(open(sys.argv[1] if len(sys.argv) > 1 else "policy/policy.json"))
keys = list(p["models"]); ok = True
prov = {p["models"][k]["provider"] for k in keys}
print(f"models: {len(keys)}  providers: {sorted(prov)}")
if len(keys) < 2 or len(prov) < 2: print("FAIL: need at least two models from at least two providers"); ok = False
pr = p.get("prices_usd_per_mtok", {})
missing = [k for k in keys if k not in pr]
if missing:
    print("prices missing for", missing, "-> fill prices_usd_per_mtok (input, output, cacheRead, cacheWrite per million tokens), then rerun"); ok = False
else:
    blend = {k: pr[k]["input"] * 0.9 + pr[k]["output"] * 0.1 for k in keys}   # per-token blend, input-heavy like agent traffic
    hi, lo = max(blend, key=blend.get), min(blend, key=blend.get)
    r = blend[hi] / blend[lo]; print(f"priciest {hi} ${blend[hi]:.2f}/Mtok, cheapest {lo} ${blend[lo]:.2f}/Mtok, ratio {r:.1f}x")
    if r < 3: print("FAIL: ratio below 3x"); ok = False
print("POOL OK" if ok else "POOL NOT READY"); sys.exit(0 if ok else 1)
