import { appendFileSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { Advice, Decision, Estimate } from "./types.ts";

export interface TraceRecord {
  v: 1;
  ts: string;
  decision_id: string;
  session_id: string;
  level: "call" | "subtask" | "direct";
  turn: number;
  request_reason: string;
  engine: { name: string; input: Record<string, unknown>; output: Advice | null; fallback: string | null };
  policy: { version: string; rule: string; reason: string; floor_tier: number; forced: boolean };
  from: { model: string; effort: string } | null;
  to: { model: string; effort: string };
  switched: boolean;
  context_note: string;
  estimate: (Estimate & { chosen_usd: number | null }) | null;
  usage: { model: string; input: number; output: number; cache_read: number; cache_write: number; cost_usd: number } | null;
  latency_ms: number | null;
  outcome: null | { resolved: boolean };
}

export class TraceWriter {
  readonly dir: string;
  constructor(dir: string) { this.dir = dir; mkdirSync(dir, { recursive: true }); }
  write(rec: TraceRecord): void { appendFileSync(join(this.dir, "decisions.jsonl"), JSON.stringify(rec) + "\n"); }
  writeJson(name: string, data: unknown): void { writeFileSync(join(this.dir, name), JSON.stringify(data, null, 2)); }
  writeText(name: string, text: string): void { writeFileSync(join(this.dir, name), text); }
}

export function chosenEstimate(d: Decision): number | null {
  if (!d.estimate) return null;
  return d.switched ? d.estimate.switch_usd : d.estimate.stay_usd;
}

/** Plain-words explanation used by /route. */
export function explain(r: TraceRecord): string {
  const to = r.to.model;
  const head = r.switched ? `Turn ${r.turn}: switched ${r.from?.model} -> ${to}` : `Turn ${r.turn}: stayed on ${to}`;
  const est = r.estimate
    ? ` Next call: $${r.estimate.stay_usd.toFixed(4)} to stay, $${r.estimate.switch_usd.toFixed(4)} to switch (cache ${r.estimate.cache_warm ? "warm" : "cold"}).`
    : "";
  const used = r.usage ? ` Actual: $${r.usage.cost_usd.toFixed(4)}, ${r.usage.cache_read} cached / ${r.usage.input + r.usage.cache_write} uncached input tokens.` : "";
  return `${head}. Rule ${r.policy.rule}: ${r.policy.reason}${est}${used}`;
}
