/**
 * Rule-based (no-LLM) decision engine.
 * Uses only session features and signals.
 * This satisfies the "at least one engine that uses no LLM" requirement.
 */

import type { DecisionEngine } from "./base.js";
import type { EngineSuggestion, RoutingContext, Policy } from "../types.js";
import { loadPolicy, isSensitivePath } from "../policy.js";

export class RulesEngine implements DecisionEngine {
  readonly name = "rules-v1";

  async suggest(ctx: RoutingContext): Promise<EngineSuggestion> {
    const policy = loadPolicy();
    const signals: string[] = [...ctx.recentSignals];

    // Default: stay cheap unless signals say otherwise
    let modelId = policy.allowed_models.find((m) => m.tier === "cheap")?.id
      ?? policy.default_model;
    let effort: EngineSuggestion["effort"] = "default";
    let reason = "Default to cheap model for routine work.";
    let confidence = 0.6;

    // Strong signals → step up
    if (ctx.consecutiveTestFailures >= 2) {
      modelId = policy.allowed_models.find((m) => m.tier === "strong")?.id
        ?? policy.default_model;
      reason = `Consecutive test failures (${ctx.consecutiveTestFailures}) → step up to strong.`;
      confidence = 0.85;
      signals.push("consecutive_test_failures");
    } else if (ctx.repeatedRegionEdits >= 3) {
      modelId = policy.allowed_models.find((m) => m.tier === "strong")?.id
        ?? policy.default_model;
      reason = `Same region edited ${ctx.repeatedRegionEdits} times without clear progress → step up.`;
      confidence = 0.8;
      signals.push("repeated_region_edits");
    } else if (ctx.stagnantTurns >= 4) {
      modelId = policy.allowed_models.find((m) => m.tier === "strong")?.id
        ?? policy.default_model;
      reason = `${ctx.stagnantTurns} stagnant turns → step up.`;
      confidence = 0.75;
      signals.push("stagnant_turns");
    }

    // Sensitive paths always prefer strong (engine can suggest; policy will enforce floor)
    if (isSensitivePath(policy, ctx.currentPaths)) {
      modelId = policy.allowed_models.find((m) => m.tier === "strong")?.id
        ?? policy.default_model;
      reason = "Sensitive path detected → prefer strong model.";
      confidence = 0.9;
      signals.push("sensitive_path");
    }

    // Sub-task heuristics
    if (ctx.isSubtask && ctx.subtaskSpec) {
      const spec = ctx.subtaskSpec.toLowerCase();
      if (
        spec.includes("lookup") ||
        spec.includes("find") ||
        spec.includes("read") ||
        spec.includes("list")
      ) {
        modelId = policy.allowed_models.find((m) => m.tier === "cheap")?.id
          ?? modelId;
        reason = "Sub-task looks like a simple lookup → cheap model.";
        confidence = 0.7;
      } else if (
        spec.includes("design") ||
        spec.includes("architect") ||
        spec.includes("refactor") ||
        spec.includes("debug")
      ) {
        modelId = policy.allowed_models.find((m) => m.tier === "strong")?.id
          ?? modelId;
        reason = "Sub-task looks complex → strong model.";
        confidence = 0.75;
      }
    }

    // If we are already on strong and things are going well, stay
    if (
      ctx.currentModelId &&
      ctx.consecutiveTestFailures === 0 &&
      ctx.stagnantTurns < 2 &&
      ctx.repeatedRegionEdits < 2
    ) {
      // mild preference to stay
      confidence = Math.min(confidence + 0.05, 0.95);
    }

    return {
      modelId,
      effort,
      confidence,
      reason,
      signals_used: signals,
    };
  }
}
