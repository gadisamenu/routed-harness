export type Effort = "off" | "minimal" | "low" | "medium" | "high" | "xhigh" | "max";

/** USD per million tokens. */
export interface Prices { input: number; output: number; cacheRead: number; cacheWrite: number }

export interface ModelSpec {
  provider: string;
  id: string;
  tier: number;
  cache_ttl_sec: number;
  effort_change_keeps_cache: boolean;
}

export interface SensitivePath { prefix: string; min_tier: number }

export interface Policy {
  version: string;
  pinned_model: string;
  models: Record<string, ModelSpec>;
  default_effort: Record<string, Effort>;
  base_floor_tier: number;
  sensitive_paths: SensitivePath[];
  cost_ceiling_usd: number;
  latency_target_ms: number;
  step_up: {
    window_turns: number; failed_commands: number; repeated_edits: number;
    no_progress_turns: number; failing_tests: number; min_signals: number; raise_by: number;
  };
  step_down: { quiet_turns: number; require_passing_tests: boolean };
  no_switch: { cooldown_turns: number; max_switches_per_task: number; min_confidence: number; horizon_calls: number };
  direct_model_tier: number;
  estimator: { default_output_tokens: number; default_new_tokens: number; cache_margin_sec: number };
  prices_usd_per_mtok: Record<string, Prices>;
}

export interface Advice {
  engine: string;
  tier: number;
  effort: Effort;
  confidence: number;
  rationale: string;
  features?: Record<string, number | string | boolean>;
}

export interface Signals {
  turn: number;
  failedCommands: number;
  failingTests: number;
  testsPassing: boolean;
  repeatedEdits: number;
  noProgressTurns: number;
  stepUpSignals: string[];
  touchedPaths: string[];
}

export interface CallShape { prefixTokens: number; newTokens: number; outputTokens: number }

export interface Estimate {
  prefix_tokens: number; new_tokens: number; output_tokens: number;
  cache_warm: boolean; idle_sec: number;
  stay_usd: number; switch_usd: number;
  steady_stay_usd: number; steady_switch_usd: number;
  horizon_calls: number; pays: boolean; break_even_calls: number | null;
  /** Tokens the next model still holds in its own live cache (0 when it has none). */
  next_warm_tokens?: number;
}

export interface Decision {
  modelKey: string;
  effort: Effort;
  rule: string;
  reason: string;
  floorTier: number;
  forced: boolean;
  switched: boolean;
  estimate: Estimate | null;
}
