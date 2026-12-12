import { readFileSync } from "node:fs";
import type { Advice, Decision, Effort, Estimate, Policy, Signals } from "./types.ts";
import { matchesPrefix } from "./signals.ts";

export function loadPolicy(path: string): Policy {
  const p = JSON.parse(readFileSync(path, "utf8")) as Policy;
  validatePolicy(p);
  return p;
}

export function validatePolicy(p: Policy): void {
  if (!p.version) throw new Error("policy: version missing");
  const keys = Object.keys(p.models);
  if (keys.length < 2) throw new Error("policy: need at least two models");
  if (!p.models[p.pinned_model]) throw new Error("policy: pinned_model not in models");
  const providers = new Set(keys.map((k) => p.models[k].provider));
  if (providers.size < 2) throw new Error("policy: need models from at least two providers");
}

const EFFORT_ORDER: Effort[] = ["off", "minimal", "low", "medium", "high", "xhigh", "max"];
const maxEffort = (a: Effort, b: Effort): Effort => (EFFORT_ORDER.indexOf(a) >= EFFORT_ORDER.indexOf(b) ? a : b);

export const maxTier = (p: Policy): number => Math.max(...Object.values(p.models).map((m) => m.tier));
export const minTier = (p: Policy): number => Math.min(...Object.values(p.models).map((m) => m.tier));

/** Lowest-tier model whose tier is at least `tier`; the strongest if none. Ties broken by key order. */
export function modelForTier(p: Policy, tier: number): string {
  const entries = Object.entries(p.models).sort((a, b) => a[1].tier - b[1].tier);
  return (entries.find(([, m]) => m.tier >= tier) ?? entries[entries.length - 1])[0];
}

/**
 * The floor for this request. Sensitive paths come from what the session has touched and from the task text.
 * Text and paths can only RAISE the floor. Nothing here, and nothing an engine returns, can lower it.
 */
export function floorTier(p: Policy, touchedPaths: string[], taskText: string): number {
  let floor = p.base_floor_tier;
  for (const rule of p.sensitive_paths) {
    const hit = touchedPaths.some((t) => matchesPrefix(t, rule.prefix)) || taskText.includes(rule.prefix);
    if (hit) floor = Math.max(floor, rule.min_tier);
  }
  return floor;
}

export interface DecideInput {
  policy: Policy;
  advice: Advice | null;
  current: { modelKey: string; effort: Effort } | null;
  signals: Signals;
  taskText: string;
  spentUsd: number;
  turnsSinceSwitch: number;
  switches: number;
  killSwitch: boolean;
  reason: "user" | "continuation" | "retry" | "direct";
  /** Price the next call if we change to `nextKey` (null when there is no live session to price). */
  estimateFor: (nextKey: string) => Estimate | null;
}

export function decide(i: DecideInput): Decision {
  const p = i.policy;
  const floor = floorTier(p, i.signals.touchedPaths, i.taskText);
  const make = (modelKey: string, effort: Effort, rule: string, reason: string, forced: boolean, estimate: Estimate | null): Decision => ({
    modelKey, effort, rule, reason, floorTier: floor, forced, estimate,
    switched: !!i.current && i.current.modelKey !== modelKey,
  });

  // R0: kill switch. Pi returns to one pinned model.
  if (i.killSwitch) return make(p.pinned_model, i.current?.effort ?? "medium", "R0-off", "Routing is switched off; using the pinned model.", false, null);

  // R10: requests outside the agent loop (compaction summaries) use the direct tier, never below the floor.
  if (i.reason === "direct") {
    const t = Math.max(p.direct_model_tier, floor);
    const k = modelForTier(p, t);
    return make(k, p.default_effort[String(p.models[k].tier)] ?? "low", "R10-direct", "Request outside the agent loop (for example a compaction summary).", false, null);
  }

  const curKey = i.current?.modelKey ?? null;
  const curTier = curKey ? p.models[curKey].tier : 0;

  // First request of a session: nothing to price, the cache is empty.
  if (!i.current) {
    const want = Math.max(i.advice?.tier ?? p.base_floor_tier, floor);
    const k = modelForTier(p, want);
    const eff = i.advice?.effort ?? p.default_effort[String(p.models[k].tier)] ?? "medium";
    const rule = want > (i.advice?.tier ?? 0) ? "R1-floor" : "R8-initial";
    return make(k, eff, rule, i.advice ? `Engine ${i.advice.engine} advised tier ${i.advice.tier}.` : "No engine advice; default tier.", rule === "R1-floor", null);
  }

  // ---- engine advice, then policy rules, floor last ----
  let want = curTier;
  let rule = "R8-stay";
  let reason = "No reason to change model.";
  let effort: Effort = i.current.effort;

  if (i.advice) {
    if (i.advice.confidence < p.no_switch.min_confidence) {
      rule = "R6-low-confidence"; reason = `Engine confidence ${i.advice.confidence.toFixed(2)} is below ${p.no_switch.min_confidence}; advice ignored.`;
    } else {
      want = i.advice.tier; effort = i.advice.effort; rule = "R8-engine"; reason = `Engine ${i.advice.engine}: ${i.advice.rationale}`;
    }
  }

  const su = p.step_up;
  if (i.signals.stepUpSignals.length >= su.min_signals) {
    const up = Math.min(maxTier(p), curTier + su.raise_by);
    if (up > want) { want = up; rule = "R3-step-up"; reason = `Signals: ${i.signals.stepUpSignals.join(", ")}.`; }
    effort = maxEffort(effort, "high");
  }

  if (want < curTier) {
    const quiet = i.turnsSinceSwitch >= p.step_down.quiet_turns && i.signals.stepUpSignals.length === 0;
    const okTests = !p.step_down.require_passing_tests || i.signals.testsPassing;
    if (quiet && okTests) { rule = "R4-step-down"; reason = "Run is quiet and tests pass; a cheaper tier is enough."; }
    else { want = curTier; rule = "R4-hold"; reason = "Step-down conditions not met (quiet turns and passing tests)."; }
  }

  if (i.spentUsd >= p.cost_ceiling_usd && want > floor) {
    want = Math.max(floor, Math.min(want, curTier));
    rule = "R2-ceiling"; reason = `Spent $${i.spentUsd.toFixed(2)} of the $${p.cost_ceiling_usd.toFixed(2)} ceiling; no step-up beyond the floor.`;
  }

  // R1: the floor is applied last, in code, after everything else including the engine.
  let forced = false;
  if (floor > want) { want = floor; rule = "R1-floor"; reason = `Sensitive work needs at least tier ${floor}.`; forced = true; }

  const targetKey = modelForTier(p, want);
  if (targetKey === curKey) {
    // Same model. An effort change is only taken if it keeps the cache or the cache is already cold.
    if (effort !== i.current.effort) {
      const est = i.estimateFor(curKey!);
      const keeps = p.models[curKey!].effort_change_keeps_cache || (est ? !est.cache_warm : false);
      if (!keeps) {
        const pure = rule === "R8-engine" || rule === "R8-stay";
        return make(curKey!, i.current.effort, pure ? "R7-effort-held" : rule,
          pure ? "Changing effort would reset a warm cache; kept the current effort." : `${reason} (effort change held to keep the warm cache)`, forced, null);
      }
    }
    return make(curKey!, effort, rule, reason, forced, null);
  }

  const est = i.estimateFor(targetKey);
  const upgrade = p.models[targetKey].tier > curTier;
  const nsw = p.no_switch;

  if (forced) return make(targetKey, effort, rule, reason, true, est);
  if (i.switches >= nsw.max_switches_per_task) return make(curKey!, i.current.effort, "R9-max-switches", `Already switched ${i.switches} times this task.`, false, est);
  if (upgrade) return make(targetKey, effort, rule, reason, false, est);
  if (i.turnsSinceSwitch < nsw.cooldown_turns) return make(curKey!, i.current.effort, "R5-cooldown", `Last switch was ${i.turnsSinceSwitch} turns ago; cooldown is ${nsw.cooldown_turns}.`, false, est);
  if (est && !est.pays) return make(curKey!, i.current.effort, "R7-no-pay", `Switch costs $${est.switch_usd.toFixed(4)} against $${est.stay_usd.toFixed(4)} to stay and does not pay back within ${est.horizon_calls} calls.`, false, est);
  return make(targetKey, effort, rule, reason, false, est);
}

/** Invariant used by tests: a decision never lands below the floor. */
export const respectsFloor = (p: Policy, d: Decision): boolean => p.models[d.modelKey].tier >= d.floorTier || d.rule === "R0-off";
