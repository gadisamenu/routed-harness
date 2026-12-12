/**
 * Core router.
 * Orchestrates: context → engine suggestion → cost estimate → policy → decision → trace.
 */

import { loadPolicy, applyPolicy } from "./policy.js";
import { estimateSwitchCost } from "./cost.js";
import { getEngine } from "./engines/index.js";
import { buildRecord, writeDecisionRecord, explainDecision } from "./trace.js";
import type {
  RoutingContext,
  FinalDecision,
  DecisionRecord,
} from "./types.js";

export interface RouterConfig {
  engineName?: string;
  enabled?: boolean;
  pinnedModelId?: string | null;
  traceDir?: string;
}

export class Router {
  private enabled: boolean;
  private engineName: string;
  private pinnedModelId: string | null;
  private lastDecision: FinalDecision | null = null;
  private decisions: FinalDecision[] = [];
  private traceDir: string;

  constructor(config: RouterConfig = {}) {
    this.enabled = config.enabled ?? true;
    this.engineName = config.engineName ?? "rules";
    this.pinnedModelId = config.pinnedModelId ?? null;
    this.traceDir = config.traceDir ?? "./traces";
  }

  /** Turn routing off and pin to a single model. */
  disable(pinnedModelId?: string): void {
    this.enabled = false;
    if (pinnedModelId) this.pinnedModelId = pinnedModelId;
  }

  enable(engineName?: string): void {
    this.enabled = true;
    if (engineName) this.engineName = engineName;
    this.pinnedModelId = null;
  }

  isEnabled(): boolean {
    return this.enabled;
  }

  getLastDecision(): FinalDecision | null {
    return this.lastDecision;
  }

  getDecisionHistory(): FinalDecision[] {
    return [...this.decisions];
  }

  /**
   * Main entry: decide which model should handle the next piece of work.
   */
  async decide(ctx: RoutingContext): Promise<FinalDecision> {
    const policy = loadPolicy();

    // Hard pin when routing is disabled
    if (!this.enabled) {
      const modelId = this.pinnedModelId ?? policy.default_model;
      const decision: FinalDecision = {
        modelId,
        effort: "default",
        switched: false,
        fromModelId: ctx.currentModelId,
        policyRuleFired: "routing_disabled",
        engineSuggestion: {
          modelId,
          effort: "default",
          confidence: 1,
          reason: "Routing is disabled; using pinned model.",
          signals_used: [],
        },
        stayEstimateUsd: 0,
        switchEstimateUsd: 0,
        reason: "Routing disabled by operator.",
        timestamp: new Date().toISOString(),
      };
      this.lastDecision = decision;
      this.decisions.push(decision);
      return decision;
    }

    const engine = getEngine(this.engineName);
    const suggestion = await engine.suggest(ctx);

    // Price stay vs switch *before* deciding
    const costEstimate = estimateSwitchCost(policy, ctx, suggestion.modelId);

    // Policy has the final word
    const decision = applyPolicy(policy, suggestion, ctx, costEstimate);

    // Persist trace
    const record = buildRecord(
      ctx.sessionId,
      ctx.turn,
      engine.name,
      ctx,
      suggestion,
      decision
    );
    writeDecisionRecord(record, this.traceDir);

    this.lastDecision = decision;
    this.decisions.push(decision);
    return decision;
  }

  /** Text for /route command. */
  explainLatest(): string {
    if (!this.lastDecision) {
      return "No routing decisions have been made yet in this session.";
    }
    return explainDecision(this.lastDecision, this.engineName);
  }

  /** End-of-task receipt. */
  buildReceipt(actualCostUsd?: number, cacheHitRate?: number): string {
    const policy = loadPolicy();
    const modelsUsed = new Map<string, number>();
    for (const d of this.decisions) {
      modelsUsed.set(d.modelId, (modelsUsed.get(d.modelId) ?? 0) + 1);
    }

    const switches = this.decisions.filter((d) => d.switched).length;

    const lines = [
      "=== Routed Harness Receipt ===",
      `Policy version: ${policy.version}`,
      `Engine: ${this.engineName}`,
      `Routing enabled: ${this.enabled}`,
      `Decisions: ${this.decisions.length}`,
      `Switches: ${switches}`,
      "Model mix:",
      ...Array.from(modelsUsed.entries()).map(
        ([m, n]) => `  - ${m}: ${n} call(s)`
      ),
      actualCostUsd !== undefined
        ? `Actual cost (reported): $${actualCostUsd.toFixed(4)}`
        : "Actual cost: not yet available",
      cacheHitRate !== undefined
        ? `Cache hit rate: ${(cacheHitRate * 100).toFixed(1)}%`
        : "Cache hit rate: not yet available",
      "Estimated cost of staying pinned to strongest model: (see RESULTS.md for full comparison)",
      "To disable routing permanently for this session: /route off",
      "==============================",
    ];
    return lines.join("\n");
  }
}
