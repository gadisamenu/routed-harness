# Routed Harness: a cache-aware model router for Pi

A Pi package that registers the virtual model `routed/auto`. Before every LLM call a **policy** (one readable JSON file, described in POLICY.md) chooses the model and reasoning effort, using advice from a swappable **engine**. Every switch is priced against the warm prompt cache first. Every decision is one JSONL line. `/route` explains the latest decisions; `/route-off` returns Pi to one pinned model.

| | |
|---|---|
| Pi | `@earendil-works/pi-coding-agent` **1.10.0** |
| Harbor | **0.28.0** (`pip install harbor==0.28.0`; needs Python 3.12 or newer, for example `uv venv --python 3.13`) |
| Agent adapter | `harbor_adapter.routed_pi:RoutedPi`, a subclass of Harbor's own `Pi` agent; adds only the plugin install |
| Benchmark | SWE-rebench via Harbor, tasks listed in HELDOUT.md |

## 1. Install the plugin into the pinned Pi

```bash
./scripts/install.sh
```
It installs Pi 1.10.0 globally and runs `pi install .`. Then `pi --model routed/auto`. Credentials for the pool providers go in the environment (`ANTHROPIC_API_KEY`, `GEMINI_API_KEY`). **Run Pi in a container**: it has no permission prompts and plugins run with full access.

## 2. Run a configuration through Harbor on the held-out ids

```bash
./scripts/check_pool.py                    # pool rules from the brief (2+ providers, 3x price spread)
EXTRA="--ae ANTHROPIC_API_KEY=$ANTHROPIC_API_KEY --ae GEMINI_API_KEY=$GEMINI_API_KEY" PAR=2 ./scripts/run_config.sh A
EXTRA="..." PAR=2 ./scripts/run_config.sh B
EXTRA="..." PAR=2 ./scripts/run_config.sh Best rules      # or: Best jev
```
A = Pi pinned to the strongest model, default effort. B = Pi pinned to the cheapest model. Best = Pi + this plugin. Output goes to `runs/<config>/`. Models for A and B come from `policy/policy.json`.

## 3. Build the results

```bash
python3 scripts/results.py --heldout HELDOUT.md --runs runs --out RESULTS.md [--prices prices.json] [--partial]
python3 scripts/join_outcome.py          # copies decision records to traces/, adds each task's outcome
python3 scripts/reconcile.py             # estimates against provider-reported usage -> traces/RECONCILE.md
python3 scripts/brier.py                 # PREDICTIONS.md against FAILURES.md -> BRIER.md
```
`results.py` stops with a list if any held-out id or configuration is missing. `--partial` reports only the tasks that have a result for all three configurations and lists every other held-out run under NOT RUN; the submitted RESULTS.md was built that way (1 of 5 tasks).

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

## Pool and scope of this submission

Pool: `google/gemini-3.5-flash-lite` (cheap, tier 1) and `anthropic/claude-opus-5-5` (strong, tier 3, also A). Only **1 of the 5 held-out tasks** (`copier-org__copier-2646`) was run, once per configuration; RESULTS.md lists the rest as NOT RUN and KNOWN_GAPS.md says why. `src/index.ts` and `src/core/` are the plugin. Other files under `src/` (`policy.ts`, `router.ts`, `cost.ts`, `trace.ts`, `types.ts`, `pi-extension.ts`, `engines/`) are leftovers of an earlier skeleton; `package.json` does not load them and no test covers them.
