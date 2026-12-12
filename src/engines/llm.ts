/**
 * LLM-based decision engine (stub that can call Jev or any hosted model).
 * In production this would call a cheap classifier / Jev.
 * For the assignment it is fully swappable via the engine registry.
 *
 * If Jev is unavailable, this engine can be replaced by any other hosted model
 * or even a second rules engine. The assignment explicitly allows this.
 */

import type { DecisionEngine } from "./base.js";
import type { EngineSuggestion, RoutingContext } from "../types.js";
import { loadPolicy } from "../policy.js";

export class LlmEngine implements DecisionEngine {
  readonly name = "llm-stub-v1";

  /**
   * In a real deployment this would:
   * 1. Build a short feature summary from ctx
   * 2. Call Jev / a small model with a fixed prompt
   * 3. Parse the structured answer
   *
   * For now we implement a deterministic heuristic that *looks* like
   * an LLM decision so the rest of the system can be tested end-to-end.
   */
  async suggest(ctx: RoutingContext): Promise<EngineSuggestion> {
    const policy = loadPolicy();

    // Simulate "LLM" reasoning with the same signals (so behaviour is reproducible)
    const score =
      ctx.consecutiveTestFailures * 0.35 +
      Math.min(ctx.repeatedRegionEdits, 5) * 0.15 +
      Math.min(ctx.stagnantTurns, 6) * 0.1 +
      (ctx.currentPaths.some((p) =>
        policy.sensitive_path_patterns.some((pat) => p.includes(pat.replace(/\/$/, "")))
      )
        ? 0.4
        : 0);

    const preferStrong = score >= 0.45 || ctx.isSubtask === false && ctx.turn < 3;

    const strong = policy.allowed_models.find((m) => m.tier === "strong");
    const cheap = policy.allowed_models.find((m) => m.tier === "cheap");

    const modelId = preferStrong
      ? strong?.id ?? policy.default_model
      : cheap?.id ?? policy.default_model;

    return {
      modelId,
      effort: preferStrong ? "high" : "default",
      confidence: Math.min(0.55 + score * 0.4, 0.92),
      reason: preferStrong
        ? `LLM-style score ${score.toFixed(2)} indicates complexity or risk → strong model.`
        : `LLM-style score ${score.toFixed(2)} indicates routine work → cheap model.`,
      signals_used: [
        `score=${score.toFixed(2)}`,
        ...ctx.recentSignals.slice(0, 5),
      ],
    };
  }
}
