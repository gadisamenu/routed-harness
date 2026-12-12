import type { Advice, Effort, Signals } from "./types.ts";

export interface EngineInput {
  taskText: string;       // first user message of the task
  lastUserText: string;   // latest user message
  signals: Signals;
  filesTouched: number;
}

/** Every engine has this one shape. The policy never looks inside an engine. */
export interface Engine {
  name: string;
  suggest(input: EngineInput, ctx?: unknown): Promise<Advice | null>;
}

const HARD = /(race condition|concurren|deadlock|thread|async|migrat|refactor|architect|security|crypto|memory leak|regression|flaky|intermittent|cache invalidation|transaction|encoding|unicode|locale)/i;
const EASY = /(typo|rename|docstring|comment|readme|format|lint|spelling|changelog|bump version)/i;

/** Engine 1: no LLM. A fixed linear score over session features. Weights are the numbers below. */
export const rulesEngine: Engine = {
  name: "rules",
  async suggest(i: EngineInput): Promise<Advice> {
    const hard = HARD.test(i.taskText) ? 1 : 0;
    const easy = EASY.test(i.taskText) ? 1 : 0;
    const long = i.taskText.length > 1500 ? 1 : 0;
    const files = Math.min(i.filesTouched / 5, 1);
    // Run signals (failed commands, failing tests, ...) are NOT used here. The policy's step-up rule owns them,
    // so a swapped engine cannot double count them and the rule that fired is always visible in the trace.
    const score = 0.3 + 0.35 * hard - 0.3 * easy + 0.15 * long + 0.15 * files;
    const tier = score < 0.3 ? 1 : score < 0.65 ? 2 : 3;
    const edge = tier === 1 ? 0.3 - score : tier === 2 ? Math.min(score - 0.3, 0.65 - score) : score - 0.65;
    const confidence = Math.max(0.5, Math.min(0.95, 0.6 + edge));
    const effort: Effort = tier === 1 ? "low" : tier === 2 ? "medium" : "high";
    return {
      engine: "rules", tier, effort, confidence,
      rationale: `score ${score.toFixed(2)} (hard=${hard}, easy=${easy}, long=${long}, files=${i.filesTouched})`,
      features: { hard, easy, long, files: i.filesTouched, score: Number(score.toFixed(3)) },
    };
  },
};

/** Minimal slice of Pi's ctx.modelRegistry that the hosted engine uses. */
export interface ClassifierRegistry {
  findOfType(kind: string, provider: string, id: string): unknown;
  classify(model: unknown, input: unknown, opts?: unknown): Promise<any>;
}

/** Engine 2: a hosted decision model (Jev). Returns null when it is unavailable, so the caller can log a fallback. */
export const jevEngine: Engine = {
  name: "jev",
  async suggest(i: EngineInput, ctx?: unknown): Promise<Advice | null> {
    const reg = (ctx as { modelRegistry?: ClassifierRegistry } | undefined)?.modelRegistry;
    const jev = reg?.findOfType("classifier", "typesafe", "jev-latest");
    if (!reg || !jev) return null;
    const result = await reg.classify(jev, {
      state: { prompt: i.taskText.slice(0, 16000) },
      questions: {
        complexity: {
          type: "choice",
          instructions: "How demanding is the software engineering work requested in `prompt`?",
          criteria: { standard: "Ordinary features, fixes, reviews, or questions", complex: "Subtle design, cross-cutting changes, or hard debugging" },
        },
      },
    });
    const a = result?.stopReason === "stop" ? result.answers?.complexity : undefined;
    if (a?.type !== "choice") return null;
    const pc = Number(a.probabilities?.complex ?? 0);
    const tier = pc >= 0.66 ? 3 : pc >= 0.33 ? 2 : 1;
    const confidence = Math.max(pc, 1 - pc);
    return {
      engine: "jev", tier, effort: tier === 3 ? "high" : tier === 2 ? "medium" : "low", confidence,
      rationale: `Jev P(complex)=${pc.toFixed(2)}`, features: { p_complex: pc },
    };
  },
};

export const ENGINES: Record<string, Engine> = { rules: rulesEngine, jev: jevEngine };
