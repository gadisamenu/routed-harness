/**
 * Engine registry.
 * Engines are swappable without touching the policy.
 */

import type { DecisionEngine } from "./base.js";
import { RulesEngine } from "./rules.js";
import { LlmEngine } from "./llm.js";

const engines: Record<string, DecisionEngine> = {
  rules: new RulesEngine(),
  llm: new LlmEngine(),
};

export function getEngine(name: string = "rules"): DecisionEngine {
  const engine = engines[name];
  if (!engine) {
    throw new Error(
      `Unknown engine "${name}". Available: ${Object.keys(engines).join(", ")}`
    );
  }
  return engine;
}

export function listEngines(): string[] {
  return Object.keys(engines);
}

export { RulesEngine, LlmEngine };
export type { DecisionEngine };
