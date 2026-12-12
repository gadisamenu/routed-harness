/**
 * Shared types for the Routed Harness plugin.
 * Policy is completely separate from decision engines.
 */

export type ModelTier = "strong" | "cheap" | "medium";

export interface ModelInfo {
  id: string;
  provider: string;
  tier: ModelTier;
  input_price_per_m: number;
  output_price_per_m: number;
  cache_read_multiplier: number;
  cache_write_multiplier: number;
  notes?: string;
}

export interface Policy {
  version: string;
  description: string;
  allowed_models: ModelInfo[];
  default_model: string;
  cost_ceiling_per_task_usd: number;
  latency_target_ms: number;
  sensitive_path_patterns: string[];
  minimum_tier_for_sensitive: ModelTier;
  step_up_rules: StepRule[];
  step_down_rules: StepRule[];
  no_switch_rules: NoSwitchRule[];
  subtask_defaults: Record<string, boolean>;
  notes_for_operators: string[];
}

export interface StepRule {
  id: string;
  description: string;
  signal: string;
  threshold?: number;
  action: string;
}

export interface NoSwitchRule {
  id: string;
  description: string;
  condition: string;
}

/** What a decision engine returns. This is advice only. */
export interface EngineSuggestion {
  modelId: string;
  effort: "low" | "medium" | "high" | "default";
  confidence: number; // 0-1
  reason: string;
  signals_used: string[];
}

/** Context the engines receive (session features, not full history). */
export interface RoutingContext {
  sessionId: string;
  turn: number;
  currentModelId: string | null;
  prefixTokens: number;
  cacheWarm: boolean;
  lastCallAgeSeconds: number;
  consecutiveTestFailures: number;
  repeatedRegionEdits: number;
  stagnantTurns: number;
  currentPaths: string[];
  isSubtask: boolean;
  subtaskSpec?: string;
  recentSignals: string[];
  projectedCostSoFar: number;
}

/** Result after policy applies floors and no-switch rules. */
export interface FinalDecision {
  modelId: string;
  effort: string;
  switched: boolean;
  fromModelId: string | null;
  policyRuleFired: string | null;
  engineSuggestion: EngineSuggestion;
  stayEstimateUsd: number;
  switchEstimateUsd: number;
  reason: string;
  timestamp: string;
}

/** One JSONL record written for every decision. */
export interface DecisionRecord {
  id: string;
  sessionId: string;
  turn: number;
  engineName: string;
  engineInputs: Partial<RoutingContext>;
  engineOutput: EngineSuggestion;
  policyRuleFired: string | null;
  stayEstimateUsd: number;
  switchEstimateUsd: number;
  actualUsage?: {
    cachedInputTokens: number;
    uncachedInputTokens: number;
    outputTokens: number;
    costUsd: number;
  };
  finalModelId: string;
  switched: boolean;
  taskOutcome?: "pass" | "fail" | "running" | "unknown";
  timestamp: string;
}

export interface CostEstimate {
  stayUsd: number;
  switchUsd: number;
  ratio: number;
  cacheWarm: boolean;
  prefixTokens: number;
  notes: string;
}
