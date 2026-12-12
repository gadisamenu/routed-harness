#!/usr/bin/env bash
# Integration test: real Pi + this plugin + a fake provider. Usage: run_itest.sh <name> "<prompt>" [extra env...]
set -euo pipefail
NAME=$1; PROMPT=$2; shift 2
ROOT=$(cd "$(dirname "$0")/../.." && pwd)
W=/tmp/itest/$NAME; rm -rf "$W"; mkdir -p "$W"/{home,agent,work,traces}
PI=${PI_CLI:-/tmp/pi/node_modules/@earendil-works/pi-coding-agent/dist/bundle/cli.js}
cat > "$W/agent/models.json" <<JSON
{ "providers": {
  "fakea": { "baseUrl": "http://127.0.0.1:8799/v1", "api": "openai-completions", "apiKey": "x", "models": [
    { "id": "small", "name": "small", "contextWindow": 200000, "maxTokens": 8000, "cost": {"input":0.6,"output":3,"cacheRead":0.06,"cacheWrite":0.75} },
    { "id": "big",   "name": "big",   "contextWindow": 200000, "maxTokens": 8000, "cost": {"input":3,"output":15,"cacheRead":0.3,"cacheWrite":3.75} } ] },
  "fakeb": { "baseUrl": "http://127.0.0.1:8799/v1", "api": "openai-completions", "apiKey": "x", "models": [
    { "id": "medium", "name": "medium", "contextWindow": 200000, "maxTokens": 8000, "cost": {"input":1.5,"output":7.5,"cacheRead":0.15,"cacheWrite":1.875} } ] } } }
JSON
cat > "$W/policy.json" <<JSON
$(python3 - <<PY
import json
p=json.load(open("$ROOT/policy/policy.json"))
p["models"]={"cheap":{"provider":"fakea","id":"small","tier":1,"cache_ttl_sec":300,"effort_change_keeps_cache":False},
 "mid":{"provider":"fakeb","id":"medium","tier":2,"cache_ttl_sec":300,"effort_change_keeps_cache":False},
 "strong":{"provider":"fakea","id":"big","tier":3,"cache_ttl_sec":300,"effort_change_keeps_cache":False}}
print(json.dumps(p))
PY
)
JSON
printf 'v0\n' > "$W/work/a.py"; mkdir -p "$W/work/payments"; printf 'x\n' > "$W/work/payments/ledger.py"
export FAKE_LOG="$W/requests.jsonl"
export FAKE_SCRIPT="$(cat "$ROOT/test/integration/scenarios/${SCENARIO:-stepup}.json")"
node "$ROOT/test/integration/fake_provider.mjs" >/dev/null 2>&1 & FP=$!
trap 'kill $FP 2>/dev/null || true' EXIT
sleep 0.7
cd "$W/work"
env HOME="$W/home" PI_CODING_AGENT_DIR="$W/agent" PI_OFFLINE=1 ROUTED_POLICY="$W/policy.json" ROUTED_TRACE_DIR="$W/traces" "$@" \
  timeout 120 node "$PI" --print --mode json --offline --no-session --no-extensions --extension "$ROOT/src/index.ts" --model routed/auto "$PROMPT" < /dev/null > "$W/pi.out" 2> "$W/pi.err" || true
echo "== requests the provider saw"; cat "$W/requests.jsonl"
echo "== decisions"; python3 - "$W" <<'PY'
import json,sys
for l in open(sys.argv[1]+"/traces/decisions.jsonl"):
    r=json.loads(l); e=r["estimate"]
    print(r["turn"], r["request_reason"], (r["from"] or {}).get("model"), "->", r["to"]["model"], "| rule", r["policy"]["rule"], "| switched", r["switched"],
          "| est stay/switch", (round(e["stay_usd"],5), round(e["switch_usd"],5)) if e else None, "| usage", (r["usage"] or {}).get("cache_read"), (r["usage"] or {}).get("cost_usd"))
PY
echo "== stderr (receipt)"; tail -12 "$W/pi.err"
