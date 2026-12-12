/**
 * Policy loader and enforcer.
 * Policy is the only place that can make final decisions about floors and no-switch rules.
 * Engines only suggest.
 */

import { readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import type {
  Policy,
  ModelInfo,
  EngineSuggestion,
  RoutingContext,
  FinalDecision,
  CostEstimate,
} from "./types.js";

const __dirname = dirname(fileURLToPath(import.meta.url));

let cachedPolicy: Policy | null = null;

export function loadPolicy(policyPath?: string): Policy {
  if (cachedPolicy && !policyPath) return cachedPolicy;

  const path =
    policyPath ??
    join(__dirname, "..", "policy", "policy.v1.json");

  const raw = readFileSync(path, "utf-8");
  const policy = JSON.parse(raw) as Policy;
  cachedPolicy = policy;
  return policy;
}

export function getModel(policy: Policy, modelId: string): ModelInfo | undefined {
  return policy.allowed_models.find((m) => m.id === modelId);
}

export function isSensitivePath(policy: Policy, paths: string[]): boolean {
  return paths.some((p) =>
    policy.sensitive_path_patterns.some((pat) => p.includes(pat.replace(/\/$/, "")))
  );
}

/**
 * Apply policy floors and no-switch rules after the engine has suggested.
 * An engine can never push the decision below a floor defined here.
 */
export function applyPolicy(
  policy: Policy,
  suggestion: EngineSuggestion,
  ctx: RoutingContext,
  costEstimate: CostEstimate
): FinalDecision {
  let chosenModelId = suggestion.modelId;
  let reason = suggestion.reason;
  let policyRuleFired: string | null = null;
  let switched = false;

  const currentModel = ctx.currentModelId
    ? getModel(policy, ctx.currentModelId)
    : null;
  const suggestedModel = getModel(policy, suggestion.modelId);

  // 1. Sensitive path floor
  if (isSensitivePath(policy, ctx.currentPaths)) {
    const minTier = policy.minimum_tier_for_sensitive;
    if (suggestedModel && suggestedModel.tier !== minTier) {
      // Force strong
      const strong = policy.allowed_models.find((m) => m.tier === minTier);
      if (strong) {
        chosenModelId = strong.id;
        policyRuleFired = "sensitive_path_floor";
        reason = `Sensitive path detected; policy forces ${minTier} tier. Engine suggested ${suggestion.modelId}.`;
      }
    }
  }

  // 2. No-switch rules
  const switchRatio = costEstimate.ratio;
  if (
    ctx.cacheWarm &&
    switchRatio > 3.0 &&
    ctx.currentModelId &&
    chosenModelId !== ctx.currentModelId
  ) {
    chosenModelId = ctx.currentModelId;
    policyRuleFired = "warm_cache_expensive_switch";
    reason = `Switch estimated ${switchRatio.toFixed(1)}x more expensive while cache is warm. Staying on ${ctx.currentModelId}.`;
  }

  // 3. Cost ceiling protection
  if (
    ctx.projectedCostSoFar > 0.85 * policy.cost_ceiling_per_task_usd &&
    ctx.currentModelId
  ) {
    // Prefer not introducing a more expensive model
    const current = getModel(policy, ctx.currentModelId);
    const target = getModel(policy, chosenModelId);
    if (current && target && target.input_price_per_m > current.input_price_per_m) {
      chosenModelId = ctx.currentModelId;
      policyRuleFired = "cost_ceiling_approaching";
      reason = `Approaching cost ceiling ($${ctx.projectedCostSoFar.toFixed(2)} / $${policy.cost_ceiling_per_task_usd}). Staying on current model.`;
    }
  }

  // 4. Only allow models that are in the policy
  if (!getModel(policy, chosenModelId)) {
    chosenModelId = policy.default_model;
    policyRuleFired = "fallback_to_default";
    reason = `Suggested model not in allowed list. Falling back to default ${policy.default_model}.`;
  }

  switched = Boolean(ctx.currentModelId && chosenModelId !== ctx.currentModelId);

  return {
    modelId: chosenModelId,
    effort: suggestion.effort,
    switched,
    fromModelId: ctx.currentModelId,
    policyRuleFired,
    engineSuggestion: suggestion,
    stayEstimateUsd: costEstimate.stayUsd,
    switchEstimateUsd: costEstimate.switchUsd,
    reason,
    timestamp: new Date().toISOString(),
  };
}

export function listAllowedModels(policy: Policy): string[] {
  return policy.allowed_models.map((m) => m.id);
}
