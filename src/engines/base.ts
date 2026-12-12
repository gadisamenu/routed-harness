/**
 * Shared interface for all decision engines.
 * Engines only suggest. Policy decides.
 */

import type { EngineSuggestion, RoutingContext } from "../types.js";

export interface DecisionEngine {
  /** Unique name used in traces */
  readonly name: string;

  /**
   * Given routing context (session features, not full history),
   * return a suggestion. Never final.
   */
  suggest(ctx: RoutingContext): Promise<EngineSuggestion>;
}
