import type { CallShape, Estimate, ModelSpec, Prices } from "./types.ts";

const usd = (tokens: number, perMTok: number): number => (tokens * perMTok) / 1e6;

/** Is the provider's cache for the current prefix still alive? A compaction or a model change resets it. */
export function isWarm(idleSec: number, ttlSec: number, cacheReset: boolean, marginSec: number): boolean {
  return !cacheReset && idleSec + marginSec < ttlSec;
}

/** Next call if we stay on the same model and effort. Warm: prefix read from cache. Cold: prefix written again. */
export function stayCost(p: Prices, s: CallShape, warm: boolean): number {
  const prefix = warm ? usd(s.prefixTokens, p.cacheRead) : usd(s.prefixTokens, p.cacheWrite);
  return prefix + usd(s.newTokens, p.input) + usd(s.outputTokens, p.output);
}

/**
 * Next call on a different model. A model cannot read ANOTHER model's cache, but it can read its OWN earlier
 * cache if that is still alive (switching back after a short detour). `warmTokens` is that still-live part.
 * The rest of the prefix is a cache write.
 */
export function switchCost(p: Prices, s: CallShape, warmTokens = 0): number {
  const warm = Math.min(Math.max(warmTokens, 0), s.prefixTokens);
  return usd(warm, p.cacheRead) + usd(s.prefixTokens - warm, p.cacheWrite) + usd(s.newTokens, p.input) + usd(s.outputTokens, p.output);
}

/** A later call on a warm cache, one more turn deeper. */
export function steadyCost(p: Prices, s: CallShape): number {
  return usd(s.prefixTokens + s.newTokens + s.outputTokens, p.cacheRead) + usd(s.newTokens, p.input) + usd(s.outputTokens, p.output);
}

/** Changing effort on the same model: keeps the cache only if the provider allows it (spec flag). */
export function effortChangeCost(spec: ModelSpec, p: Prices, s: CallShape, warm: boolean): number {
  return spec.effort_change_keeps_cache ? stayCost(p, s, warm) : stayCost(p, s, false);
}

export interface EstimateArgs {
  cur: { spec: ModelSpec; prices: Prices };
  next: { spec: ModelSpec; prices: Prices };
  shape: CallShape;
  idleSec: number;
  cacheReset: boolean;
  marginSec: number;
  horizonCalls: number;
  /** Tokens of this conversation that the NEXT model still has cached from its own earlier call. */
  nextWarmTokens?: number;
}

/** Price the next call both ways, and say whether a switch pays back inside the horizon. */
export function estimateSwitch(a: EstimateArgs): Estimate {
  const warm = isWarm(a.idleSec, a.cur.spec.cache_ttl_sec, a.cacheReset, a.marginSec);
  const stay = stayCost(a.cur.prices, a.shape, warm);
  const nextWarm = a.nextWarmTokens ?? 0;
  const sw = switchCost(a.next.prices, a.shape, nextWarm);
  const steadyStay = steadyCost(a.cur.prices, a.shape);
  const steadySwitch = steadyCost(a.next.prices, a.shape);
  const extraNow = sw - stay;
  const savingPerCall = steadyStay - steadySwitch;
  // Calls after the first: horizon - 1. The switch pays if later savings outweigh the extra cost now.
  const laterCalls = Math.max(0, a.horizonCalls - 1);
  const pays = extraNow <= 0 || (savingPerCall > 0 && savingPerCall * laterCalls > extraNow);
  const breakEven = extraNow <= 0 ? 0 : savingPerCall > 0 ? Math.ceil(extraNow / savingPerCall) + 1 : null;
  return {
    prefix_tokens: a.shape.prefixTokens, new_tokens: a.shape.newTokens, output_tokens: a.shape.outputTokens,
    cache_warm: warm, idle_sec: Math.round(a.idleSec),
    stay_usd: stay, switch_usd: sw, steady_stay_usd: steadyStay, steady_switch_usd: steadySwitch,
    horizon_calls: a.horizonCalls, pays, break_even_calls: breakEven, next_warm_tokens: nextWarm,
  };
}

/** Receipt: what the same token traffic would have cost on one model, assuming that model's cache behaves as observed. */
export function repriceOnModel(
  calls: { prompt: number; output: number }[], p: Prices, hitRate: number, writeRate: number,
): number {
  const plain = Math.max(0, 1 - hitRate - writeRate);
  return calls.reduce(
    (sum, c) => sum + usd(c.prompt * hitRate, p.cacheRead) + usd(c.prompt * writeRate, p.cacheWrite)
      + usd(c.prompt * plain, p.input) + usd(c.output, p.output), 0);
}
