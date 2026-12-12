#!/usr/bin/env bash
# One command: run a configuration through Harbor on every id in HELDOUT.md (or in a list file you give).
#   ./scripts/run_config.sh A            Pi pinned to the strongest model, default effort
#   ./scripts/run_config.sh B            Pi pinned to the cheapest model
#   ./scripts/run_config.sh Best [rules|jev]   Pi + the Routed Harness plugin and the named engine
# Env: PAR=2 (parallel trials), IDS_FILE=HELDOUT.md, EXTRA="--ae ANTHROPIC_API_KEY=... --ae OPENAI_API_KEY=..." (or use --env-file via EXTRA).
set -euo pipefail
CFG=${1:?config A, B or Best}; ENGINE=${2:-rules}
HERE=$(cd "$(dirname "$0")/.." && pwd); cd "$HERE"
IDS_FILE=${IDS_FILE:-HELDOUT.md}; PAR=${PAR:-1}; EXTRA=${EXTRA:-}
read -r A_MODEL B_MODEL < <(python3 - <<'PY'
import json
p=json.load(open("policy/policy.json")); m=p["models"]
strong=m[p["pinned_model"]]; cheap=min(m.values(), key=lambda x:x["tier"])
print(f'{strong["provider"]}/{strong["id"]}', f'{cheap["provider"]}/{cheap["id"]}')
PY
)
case "$CFG" in
  A)    AGENT=(--agent pi -m "$A_MODEL") ;;
  B)    AGENT=(--agent pi -m "$B_MODEL") ;;
  Best) AGENT=(--agent harbor_adapter.routed_pi:RoutedPi -m routed/auto --ak "routed_engine=$ENGINE") ;;
  *) echo "config must be A, B or Best" >&2; exit 2 ;;
esac
export PYTHONPATH="$HERE${PYTHONPATH:+:$PYTHONPATH}"     # lets Harbor import harbor_adapter
mkdir -p "runs/$CFG"
IDS=$(python3 -c "import sys; sys.path.insert(0,'scripts'); from common import heldout_ids; from pathlib import Path; print('\n'.join(heldout_ids(Path('$IDS_FILE'))))")
echo "config=$CFG  agent=${AGENT[*]}  tasks=$(echo "$IDS" | wc -l)"
# xargs cannot export arrays; rebuild the command per task
echo "$IDS" | xargs -P "$PAR" -I{} bash -c 'harbor run '"$(printf '%q ' "${AGENT[@]}")"' -t "swe-rebench/{}" -o "runs/'"$CFG"'" --job-name "'"$CFG"'-{}" -n 1 --yes '"$EXTRA"
python3 scripts/results.py --heldout "$IDS_FILE" --runs runs --out /tmp/RESULTS.partial.md >/dev/null 2>&1 || echo "(some configurations are not finished yet; results.py will say what is missing)"
