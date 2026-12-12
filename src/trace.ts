/**
 * Decision tracing.
 * Every decision is written as one JSONL record.
 */

import { appendFileSync, mkdirSync, existsSync } from "node:fs";
import { join } from "node:path";
import type { DecisionRecord, FinalDecision, RoutingContext, EngineSuggestion } from "./types.js";
import { randomUUID } from "node:crypto";

const DEFAULT_TRACE_DIR = process.env.ROUTED_HARNESS_TRACE_DIR ?? "./traces";

export function ensureTraceDir(dir: string = DEFAULT_TRACE_DIR): void {
  if (!existsSync(dir)) {
    mkdirSync(dir, { recursive: true });
  }
}

export function writeDecisionRecord(
  record: DecisionRecord,
  dir: string = DEFAULT_TRACE_DIR
): void {
  ensureTraceDir(dir);
  const file = join(dir, `${record.sessionId}.jsonl`);
  appendFileSync(file, JSON.stringify(record) + "\n", "utf-8");
}

export function buildRecord(
  sessionId: string,
  turn: number,
  engineName: string,
  ctx: RoutingContext,
  suggestion: EngineSuggestion,
  decision: FinalDecision,
  taskOutcome: DecisionRecord["taskOutcome"] = "running"
): DecisionRecord {
  return {
    id: randomUUID(),
    sessionId,
    turn,
    engineName,
    engineInputs: {
      prefixTokens: ctx.prefixTokens,
      cacheWarm: ctx.cacheWarm,
      consecutiveTestFailures: ctx.consecutiveTestFailures,
      repeatedRegionEdits: ctx.repeatedRegionEdits,
      stagnantTurns: ctx.stagnantTurns,
      currentPaths: ctx.currentPaths,
      isSubtask: ctx.isSubtask,
      projectedCostSoFar: ctx.projectedCostSoFar,
    },
    engineOutput: suggestion,
    policyRuleFired: decision.policyRuleFired,
    stayEstimateUsd: decision.stayEstimateUsd,
    switchEstimateUsd: decision.switchEstimateUsd,
    finalModelId: decision.modelId,
    switched: decision.switched,
    taskOutcome,
    timestamp: decision.timestamp,
  };
}

/**
 * Human-readable explanation used by /route command.
 */
export function explainDecision(decision: FinalDecision, engineName: string): string {
  const lines = [
    `Decision at ${decision.timestamp}`,
    `Engine: ${engineName}`,
    `Suggested: ${decision.engineSuggestion.modelId} (confidence ${decision.engineSuggestion.confidence.toFixed(2)})`,
    `Reason from engine: ${decision.engineSuggestion.reason}`,
    decision.policyRuleFired
      ? `Policy rule applied: ${decision.policyRuleFired}`
      : "No special policy rule fired.",
    `Final model: ${decision.modelId}`,
    decision.switched
      ? `Switched from ${decision.fromModelId}`
      : "Stayed on current model.",
    `Stay estimate: $${decision.stayEstimateUsd.toFixed(4)}`,
    `Switch estimate: $${decision.switchEstimateUsd.toFixed(4)}`,
    `Final reason: ${decision.reason}`,
  ];
  return lines.join("\n");
}
