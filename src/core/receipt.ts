import { repriceOnModel } from "./estimator.ts";
import type { Prices } from "./types.ts";

export interface CallRec { model: string; input: number; output: number; cacheRead: number; cacheWrite: number; cost: number }

export interface Receipt {
  label: "ROUTED HARNESS RECEIPT";
  calls: number;
  total_cost_usd: number;
  model_mix: Record<string, { calls: number; cost_usd: number; share_of_calls: number }>;
  cache_hit_rate: number;
  switches: number;
  est_cost_if_pinned_to_A_usd: number | null;
  est_note: string;
  pinned_model: string;
}

export function buildReceipt(calls: CallRec[], switches: number, pinnedKey: string, pinnedPrices: Prices | null): Receipt {
  const total = calls.reduce((s, c) => s + c.cost, 0);
  const prompt = calls.reduce((s, c) => s + c.input + c.cacheRead + c.cacheWrite, 0);
  const read = calls.reduce((s, c) => s + c.cacheRead, 0);
  const write = calls.reduce((s, c) => s + c.cacheWrite, 0);
  const hit = prompt ? read / prompt : 0;
  const mix: Receipt["model_mix"] = {};
  for (const c of calls) {
    const m = (mix[c.model] ??= { calls: 0, cost_usd: 0, share_of_calls: 0 });
    m.calls++; m.cost_usd += c.cost;
  }
  for (const m of Object.values(mix)) m.share_of_calls = calls.length ? m.calls / calls.length : 0;
  const est = pinnedPrices
    ? repriceOnModel(calls.map((c) => ({ prompt: c.input + c.cacheRead + c.cacheWrite, output: c.output })), pinnedPrices, hit, prompt ? write / prompt : 0)
    : null;
  return {
    label: "ROUTED HARNESS RECEIPT", calls: calls.length, total_cost_usd: total, model_mix: mix,
    cache_hit_rate: hit, switches, est_cost_if_pinned_to_A_usd: est,
    est_note: "ESTIMATE: the same tokens re-priced on configuration A's model, assuming its cache would have hit as often as this session's did. Not a measured run.",
    pinned_model: pinnedKey,
  };
}

export function receiptText(r: Receipt): string {
  const mix = Object.entries(r.model_mix).map(([m, v]) => `  ${m}: ${v.calls} calls (${(v.share_of_calls * 100).toFixed(0)}%), $${v.cost_usd.toFixed(4)}`).join("\n");
  const est = r.est_cost_if_pinned_to_A_usd == null ? "n/a" : `$${r.est_cost_if_pinned_to_A_usd.toFixed(4)} (estimate)`;
  return `${r.label}\ncalls: ${r.calls}   switches: ${r.switches}\nmodel mix:\n${mix}\ncost: $${r.total_cost_usd.toFixed(4)}   cache hit rate: ${(r.cache_hit_rate * 100).toFixed(1)}%\nif pinned to ${r.pinned_model}: ${est}\n${r.est_note}\n`;
}
