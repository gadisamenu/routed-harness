# Routed Harness: a cache-aware model router for Pi

A Pi package that registers the virtual model `routed/auto`. Before every LLM call a **policy** (one readable JSON file, described in POLICY.md) chooses the model and reasoning effort, using advice from a swappable **engine**. Every switch is priced against the warm prompt cache first. Every decision is one JSONL line. `/route` explains the latest decisions; `/route-off` returns Pi to one pinned model.

| | |
|---|---|
| Pi | `@earendil-works/pi-coding-agent` **1.10.0** |
| Harbor | **0.28.0** (`pip install harbor==0.28.0`) |
| Agent adapter | `harbor_adapter.routed_pi:RoutedPi`, a subclass of Harbor's own `Pi` agent; adds only the plugin install |
| Benchmark | SWE-rebench via Harbor, tasks listed in HELDOUT.md |

## 1. Install the plugin into the pinned Pi

```bash
./scripts/install.sh
```
It installs Pi 1.10.0 globally and runs `pi install .`. Then `pi --model routed/auto`. Credentials for the pool providers go in the environment (`ANTHROPIC_API_KEY`, `OPENAI_API_KEY`). **Run Pi in a container**: it has no permission prompts and plugins run with full access.

## 2. Run a configuration through Harbor on the held-out ids

```bash
./scripts/check_pool.py                    # pool rules from the brief (2+ providers, 3x price spread)
EXTRA="--ae ANTHROPIC_API_KEY=$ANTHROPIC_API_KEY --ae OPENAI_API_KEY=$OPENAI_API_KEY" PAR=2 ./scripts/run_config.sh A
EXTRA="..." PAR=2 ./scripts/run_config.sh B
EXTRA="..." PAR=2 ./scripts/run_config.sh Best rules      # or: Best jev
```
A = Pi pinned to the strongest model, default effort. B = Pi pinned to the cheapest model. Best = Pi + this plugin. Output goes to `runs/<config>/`. Models for A and B come from `policy/policy.json`.

## 3. Build the results

```bash
python3 scripts/results.py --heldout HELDOUT.md --runs runs --out RESULTS.md [--prices prices.json]
python3 scripts/join_outcome.py          # copies decision records to traces/, adds each task's outcome
python3 scripts/reconcile.py             # estimates against provider-reported usage -> traces/RECONCILE.md
python3 scripts/brier.py                 # PREDICTIONS.md against FAILURES.md -> BRIER.md
```
`results.py` stops with a list if any held-out id or configuration is missing.

## Tests

```bash
npm install && npm test                         # 19 unit tests of policy, floors, estimator, signals, engines
test/integration/run_itest.sh stepup "prompt"   # real Pi + plugin against a fake provider (no keys)
```
Evidence from those runs is in `docs/evidence/`.

## What is mine and what is not

- **Mine, written for this submission with an AI coding agent and then tested:** everything in `src/`, `policy/`, `harbor_adapter/`, `scripts/`, `test/`.
- **Pi's examples I read and followed the shape of:** `examples/extensions/jev-router.ts` (how a virtual model's `route()` is registered and how Jev's classifier is called) and `examples/extensions/subagent` (how a child `pi --mode json -p` process is started and its `message_end` events read). No code was copied; the shapes are the same because the APIs are.
- **Stock Harbor code, unchanged:** the `Pi` agent class that `RoutedPi` extends.
- Not used: `pi-jev-router` (the npm package).
