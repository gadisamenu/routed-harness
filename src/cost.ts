/**
 * Switch-cost estimator.
 * Prices the next call if we stay vs if we switch, using prefix size,
 * cache warmth, and provider prices (including cache write premium).
 */

import type { Policy, ModelInfo, CostEstimate, RoutingContext } from "./types.js";
import { getModel } from "./policy.js";

/**
 * Estimate cost of the next call.
 * Assumptions (documented in DESIGN.md):
 * - Cache read is charged at cache_read_multiplier * input_price
 * - Cache write (new model) is charged at cache_write_multiplier * input_price for the prefix
 * - We only estimate the *prefix* cost difference; output is assumed similar
 */
export function estimateSwitchCost(
  policy: Policy,
  ctx: RoutingContext,
  targetModelId: string
): CostEstimate {
  const currentId = ctx.currentModelId ?? policy.default_model;
  const current = getModel(policy, currentId);
  const target = getModel(policy, targetModelId);

  if (!current || !target) {
    return {
      stayUsd: 0,
      switchUsd: 0,
      ratio: 1,
      cacheWarm: ctx.cacheWarm,
      prefixTokens: ctx.prefixTokens,
      notes: "Missing model price info",
    };
  }

  const prefixM = ctx.prefixTokens / 1_000_000;

  // Stay: if cache is warm we pay cache-read price, else full input price
  const stayMultiplier = ctx.cacheWarm
    ? current.cache_read_multiplier
    : 1.0;
  const stayUsd = prefixM * current.input_price_per_m * stayMultiplier;

  // Switch: new model must write a new cache (or at least cannot use the old one)
  // We charge cache_write_multiplier on the target model for the whole prefix
  const switchUsd =
    prefixM * target.input_price_per_m * target.cache_write_multiplier;

  const ratio = stayUsd > 0 ? switchUsd / stayUsd : 1;

  let notes = "";
  if (ctx.cacheWarm && ratio > 2) {
    notes = `Switch is ${ratio.toFixed(1)}x more expensive while cache is warm. Prefer staying unless quality gain is clear.`;
  } else if (!ctx.cacheWarm) {
    notes = "Cache is cold (idle gap, compaction, or new sub-task). Switch is relatively cheap.";
  }

  return {
    stayUsd,
    switchUsd,
    ratio,
    cacheWarm: ctx.cacheWarm,
    prefixTokens: ctx.prefixTokens,
    notes,
  };
}

/**
 * Very rough projected cost so far (used for ceiling checks).
 * In a real run this should be accumulated from actual usage reports.
 */
export function roughProjectedCost(
  policy: Policy,
  modelId: string,
  inputTokens: number,
  outputTokens: number,
  cacheHitRate: number
): number {
  const model = getModel(policy, modelId);
  if (!model) return 0;

  const inputM = inputTokens / 1_000_000;
  const outputM = outputTokens / 1_000_000;

  const effectiveInputPrice =
    model.input_price_per_m *
    (cacheHitRate * model.cache_read_multiplier +
      (1 - cacheHitRate) * 1.0);

  return inputM * effectiveInputPrice + outputM * model.output_price_per_m;
}
