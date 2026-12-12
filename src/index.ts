/**
 * Routed Harness: a cache-aware model router for Pi, registered as the virtual model `routed/auto`.
 * Policy (policy/policy.json) decides. Engines (src/core/engines.ts) only advise.
 * Every decision is one JSONL line in decisions.jsonl.
 */
import { spawn } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { Type } from "typebox";
import type { ExtensionAPI, ExtensionContext } from "@earendil-works/pi-coding-agent";
import { ENGINES, rulesEngine, type EngineInput } from "./core/engines.ts";
import { estimateSwitch } from "./core/estimator.ts";
import { decide, floorTier, loadPolicy, modelForTier } from "./core/policy.ts";
import { buildReceipt, receiptText, type CallRec } from "./core/receipt.ts";
import { computeSignals, textOf, type Msg } from "./core/signals.ts";
import { chosenEstimate, explain, TraceWriter, type TraceRecord } from "./core/trace.ts";
import type { Advice, Decision, Effort, Policy, Prices } from "./core/types.ts";

interface RouteState { switches: number; lastSwitchTurn: number; adviceSig: string; advice: Advice | null; effort?: Effort }

const here = dirname(fileURLToPath(import.meta.url));
const PROVIDER = "routed";
const ID = "auto";

function loadConfig() {
  const file = process.env.ROUTED_CONFIG ?? "/tmp/routed/config.json";
  const fromFile = file && existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : {};
  const traceDefault = existsSync("/logs/agent") ? "/logs/agent/routed" : join(process.cwd(), ".routed");
  return {
    policyPath: process.env.ROUTED_POLICY ?? fromFile.policyPath ?? join(here, "..", "policy", "policy.json"),
    engine: process.env.ROUTED_ENGINE ?? fromFile.engine ?? "rules",
    traceDir: process.env.ROUTED_TRACE_DIR ?? fromFile.traceDir ?? traceDefault,
    offAtStart: (process.env.ROUTED_OFF ?? "") === "1",
  };
}

export default function routedHarness(pi: ExtensionAPI) {
  const cfg = loadConfig();
  const policy: Policy = loadPolicy(cfg.policyPath);
  const trace = new TraceWriter(cfg.traceDir);
  const engine = ENGINES[cfg.engine] ?? rulesEngine;
  let killed = cfg.offAtStart;
  let compacted = false;               // a compaction resets the provider cache
  let subtaskSpent = 0;
  let seq = 0;
  const recent: TraceRecord[] = [];
  const subCalls: CallRec[] = [];
  let pending: { rec: TraceRecord; t0: number } | null = null;
  let sessionId = "session";

  const keyOf = (provider: string, id: string): string | null =>
    Object.entries(policy.models).find(([, m]) => m.provider === provider && m.id === id)?.[0] ?? null;

  function pricesFor(key: string, ctx: ExtensionContext): Prices {
    const o = policy.prices_usd_per_mtok[key];
    if (o) return o;
    const spec = policy.models[key];
    const m: any = ctx.modelRegistry.find(spec.provider, spec.id);
    const c = m?.cost ?? {};
    const input = c.input ?? 0;
    // Providers with no cache-write premium (automatic caching) report 0 or nothing: a write is then billed as plain input.
    return { input, output: c.output ?? 0, cacheRead: c.cacheRead ?? input, cacheWrite: c.cacheWrite > 0 ? c.cacheWrite : input };
  }

  function flushPending(note: string) {
    if (!pending) return;
    pending.rec.context_note += ` [${note}]`;
    trace.write(pending.rec);
    pending = null;
  }

  async function adviceFor(i: EngineInput, ctx: ExtensionContext, state: RouteState | undefined, fresh: boolean): Promise<{ advice: Advice | null; fallback: string | null }> {
    const sig = i.signals.stepUpSignals.join(",");
    if (!fresh && state?.advice && state.adviceSig === sig) return { advice: state.advice, fallback: null };
    try {
      const a = await engine.suggest(i, ctx);
      if (a) return { advice: a, fallback: null };
      const r = await rulesEngine.suggest(i);
      return { advice: r, fallback: `${engine.name} unavailable; used rules` };
    } catch (e) {
      const r = await rulesEngine.suggest(i);
      return { advice: r, fallback: `${engine.name} failed (${(e as Error).message}); used rules` };
    }
  }

  pi.registerVirtualModel<RouteState>({
    provider: PROVIDER, id: ID, name: "Routed Harness (policy + engine)",
    thinkingLevels: ["low", "medium", "high", "xhigh"],
    contextWindow: 200_000, maxTokens: 32_000,
    async route(request, ctx) {
      flushPending("no usage seen for this decision");
      const t0 = Date.now();
      const msgs = request.messages as unknown as Msg[];
      const signals = computeSignals(msgs, policy);
      const firstUser = msgs.find((m) => m.role === "user");
      const lastUser = [...msgs].reverse().find((m) => m.role === "user");
      const taskText = firstUser ? textOf(firstUser.content) : "";
      const state = request.state;

      const prev = request.previous;
      const prevKey = prev ? keyOf((prev.model as any).provider, (prev.model as any).id) : null;
      // Our own last choice, not Pi's clamped level (Pi reports "off" for models without reasoning).
      const current = prevKey ? { modelKey: prevKey, effort: (state?.effort ?? (prev as any).thinkingLevel ?? "medium") as Effort } : null;

      const assistants = msgs.filter((m) => m.role === "assistant" && m.usage);
      const last = assistants[assistants.length - 1];
      const spent = assistants.reduce((s, m) => s + (m.usage?.cost?.total ?? 0), 0) + subtaskSpent;
      const turn = signals.turn;

      const input: EngineInput = { taskText, lastUserText: lastUser ? textOf(lastUser.content) : "", signals, filesTouched: signals.touchedPaths.length };
      const direct = request.reason === "direct";
      const { advice, fallback } = direct || killed ? { advice: null, fallback: null } : await adviceFor(input, ctx, state, request.reason === "user" || !state);

      const estimateFor = (nextKey: string) => {
        if (!current || !last?.usage) return null;
        const u = last.usage;
        const prompt = u.input + u.cacheRead + u.cacheWrite;
        const prevU = assistants.length > 1 ? assistants[assistants.length - 2].usage! : null;
        const growth = prevU ? prompt - (prevU.input + prevU.cacheRead + prevU.cacheWrite) : 0;
        const outs = assistants.slice(-5).map((m) => m.usage!.output);
        const idle = last.timestamp ? Math.max(0, (Date.now() - last.timestamp) / 1000) : 0;
        // Has the target model its own live cache from an earlier call in this conversation?
        const nspec = policy.models[nextKey];
        const earlier = [...assistants].reverse().find((m: any) => m.provider === nspec.provider && m.model === nspec.id);
        const nextWarm = earlier?.usage && earlier.timestamp && !compacted && nextKey !== current.modelKey
          && (Date.now() - earlier.timestamp) / 1000 + policy.estimator.cache_margin_sec < nspec.cache_ttl_sec
          ? earlier.usage.input + earlier.usage.cacheRead + earlier.usage.cacheWrite : 0;
        return estimateSwitch({
          cur: { spec: policy.models[current.modelKey], prices: pricesFor(current.modelKey, ctx) },
          next: { spec: policy.models[nextKey], prices: pricesFor(nextKey, ctx) },
          shape: {
            prefixTokens: prompt + u.output,
            newTokens: Math.max(200, growth - u.output) || policy.estimator.default_new_tokens,
            outputTokens: outs.length ? outs.reduce((a, b) => a + b, 0) / outs.length : policy.estimator.default_output_tokens,
          },
          idleSec: idle, cacheReset: compacted, marginSec: policy.estimator.cache_margin_sec, horizonCalls: policy.no_switch.horizon_calls,
          nextWarmTokens: nextWarm,
        });
      };

      const d: Decision = decide({
        policy, advice, current, signals, taskText, spentUsd: spent,
        turnsSinceSwitch: turn - (state?.lastSwitchTurn ?? -100), switches: state?.switches ?? 0,
        killSwitch: killed, reason: request.reason as any, estimateFor,
      });

      const spec = policy.models[d.modelKey];
      const model = ctx.modelRegistry.find(spec.provider, spec.id);
      if (!model) throw new Error(`routed: ${spec.provider}/${spec.id} is not in the catalog or has no credentials`);

      const effortChanged = !!current && d.effort !== current.effort;
      const rec: TraceRecord = {
        v: 1, ts: new Date().toISOString(), decision_id: `${sessionId}-${++seq}`, session_id: sessionId,
        level: direct ? "direct" : "call", turn, request_reason: request.reason,
        engine: { name: advice?.engine ?? (killed ? "off" : "none"), input: { ...(advice?.features ?? {}), signals: signals.stepUpSignals, floor_tier: floorTier(policy, signals.touchedPaths, taskText) }, output: advice, fallback },
        policy: { version: policy.version, rule: d.rule, reason: d.reason, floor_tier: d.floorTier, forced: d.forced },
        from: current ? { model: `${policy.models[current.modelKey].provider}/${policy.models[current.modelKey].id}`, effort: current.effort } : null,
        to: { model: `${spec.provider}/${spec.id}`, effort: d.effort },
        switched: d.switched,
        context_note: d.switched
          ? `Switch loses the previous model's thinking blocks and its prompt cache${compacted ? " (cache was already reset by compaction)" : ""}. Conversation text, tool calls and results carry over.`
          : effortChanged ? "Effort change only; provider cache behaviour logged in usage." : "No loss.",
        estimate: d.estimate ? { ...d.estimate, chosen_usd: chosenEstimate(d) } : null,
        usage: null, latency_ms: null, outcome: null,
      };
      compacted = false;
      pending = { rec, t0 };
      recent.push(rec); if (recent.length > 50) recent.shift();

      const next: RouteState = {
        switches: (state?.switches ?? 0) + (d.switched ? 1 : 0),
        lastSwitchTurn: d.switched ? turn : (state?.lastSwitchTurn ?? -100),
        adviceSig: signals.stepUpSignals.join(","), advice: advice ?? state?.advice ?? null, effort: d.effort,
      };
      return { model, thinkingLevel: killed ? request.thinkingLevel : d.effort, state: direct ? undefined : next };
    },
  });

  // Close the decision with what the provider actually reported.
  pi.on("message_end", async (event: any) => {
    const m = event.message;
    if (m?.role !== "assistant" || !m.usage || !pending) return;
    const u = m.usage;
    pending.rec.usage = { model: `${m.provider}/${m.model}`, input: u.input, output: u.output, cache_read: u.cacheRead, cache_write: u.cacheWrite, cost_usd: u.cost?.total ?? 0 };
    pending.rec.latency_ms = Date.now() - pending.t0;
    flushPending("closed");
  });

  pi.on("session_start", async (_e: any, ctx: ExtensionContext) => {
    sessionId = (ctx.sessionManager as any).getSessionId?.() ?? `s${Date.now()}`;
    // Proof of loading: a Harbor run keeps this file next to its other agent logs.
    trace.writeJson("loaded.json", { plugin: "routed-harness", plugin_version: "1.0.0", policy_version: policy.version, engine: engine.name, trace_dir: cfg.traceDir, pi_version: process.env.PI_VERSION ?? null, loaded_at: new Date().toISOString() });
    for (const e of ctx.sessionManager.getEntries() as any[]) if (e.type === "custom" && e.customType === "routed-state") killed = !!e.data?.killed;
  });

  // A compaction is a cache reset: the summary replaces the prefix.
  pi.on("session_compact", async () => { compacted = true; });

  function currentReceipt(ctx: ExtensionContext) {
    const calls: CallRec[] = [];
    for (const e of ctx.sessionManager.getBranch() as any[]) {
      const m = e.type === "message" ? e.message : null;
      if (m?.role === "assistant" && m.usage) calls.push({ model: `${m.provider}/${m.model}`, input: m.usage.input, output: m.usage.output, cacheRead: m.usage.cacheRead, cacheWrite: m.usage.cacheWrite, cost: m.usage.cost?.total ?? 0 });
    }
    calls.push(...subCalls);
    const switches = recent.filter((r) => r.switched).length;
    const pinnedPrices = pricesFor(policy.pinned_model, ctx);
    return buildReceipt(calls, switches, `${policy.models[policy.pinned_model].provider}/${policy.models[policy.pinned_model].id}`, pinnedPrices);
  }

  pi.on("agent_end", async (_e: any, ctx: ExtensionContext) => {
    flushPending("agent ended before usage arrived");
    const r = currentReceipt(ctx);
    trace.writeJson("receipt.json", r);
    trace.writeText("receipt.txt", receiptText(r));
    if (!ctx.hasUI) process.stderr.write(receiptText(r));
  });

  pi.registerCommand("route", {
    description: "Explain the latest routing decisions in plain words",
    handler: async (_args: string, ctx: ExtensionContext) => {
      const lines = recent.slice(-5).map(explain);
      const lats = recent.map((r) => r.latency_ms).filter((x): x is number => x != null).sort((a, b) => a - b);
      const med = lats.length ? lats[Math.floor(lats.length / 2)] : null;
      const head = (killed ? "Routing is OFF. Pi uses one pinned model." : `Routing is ON (policy v${policy.version}, engine ${engine.name}).`)
        + ` Latency target ${policy.latency_target_ms / 1000}s per call; median so far ${med == null ? "n/a" : (med / 1000).toFixed(1) + "s"}.`;
      ctx.ui.notify([head, ...(lines.length ? lines : ["No decisions yet."])].join("\n"), "info");
    },
  });

  pi.registerCommand("route-off", {
    description: "Switch routing off and return Pi to the single pinned model",
    handler: async (_args: string, ctx: ExtensionContext) => {
      killed = true;
      const spec = policy.models[policy.pinned_model];
      const m = ctx.modelRegistry.find(spec.provider, spec.id);
      if (m) await pi.setModel(m);
      pi.appendEntry("routed-state", { killed: true });
      ctx.ui.notify(`Routing off. Pinned to ${spec.provider}/${spec.id}. Use /route-on to resume.`, "info");
    },
  });

  pi.registerCommand("route-on", {
    description: "Switch routing back on",
    handler: async (_args: string, ctx: ExtensionContext) => {
      killed = false;
      pi.appendEntry("routed-state", { killed: false });
      const v = ctx.modelRegistry.find(PROVIDER, ID);
      if (v) await pi.setModel(v);
      ctx.ui.notify("Routing on.", "info");
    },
  });

  // ---- Level 2: sub-tasks handed to a fresh context with a written spec ----
  pi.registerTool({
    name: "subtask",
    label: "Sub-task",
    description: "Hand a self-contained piece of work to a fresh worker with its own small context. Write a complete spec: the worker does NOT see this conversation.",
    promptSnippet: "Delegate a bounded sub-task with a written spec to a fresh, cheaper context",
    promptGuidelines: ["Use subtask for bounded lookups, searches or mechanical edits. Put every fact the worker needs in the spec."],
    parameters: Type.Object({
      goal: Type.String({ description: "What the worker must achieve, in one or two sentences" }),
      context: Type.String({ description: "Facts the parent already knows that the worker needs (paths, findings, constraints)" }),
      files: Type.Array(Type.String(), { description: "Files or folders the worker should look at or edit" }),
      done_when: Type.String({ description: "How the worker knows it is finished" }),
    }),
    async execute(_id: string, params: any, signal: AbortSignal | undefined, _onUpdate: unknown, ctx: ExtensionContext) {
      const spec = `Goal: ${params.goal}\nWhat the parent session already knows:\n${params.context}\nFiles: ${params.files.join(", ")}\nDone when: ${params.done_when}`;
      const sig = computeSignals([], policy);
      sig.touchedPaths = params.files;
      const advice = killed ? null : await rulesEngine.suggest({ taskText: spec, lastUserText: "", signals: sig, filesTouched: params.files.length });
      const d = decide({ policy, advice, current: null, signals: sig, taskText: spec, spentUsd: subtaskSpent, turnsSinceSwitch: 99, switches: 0, killSwitch: killed, reason: "user", estimateFor: () => null });
      const ms = policy.models[d.modelKey];
      const childPrices = pricesFor(d.modelKey, ctx);
      // The child pays for: the spec + Pi's system prompt and tool list. Measure the second from the parent's FIRST call
      // (system prompt + tools + first user message), not a constant.
      const branch = (ctx.sessionManager.getBranch() as any[]).filter((e) => e.type === "message").map((e) => e.message);
      const firstAssist = branch.find((m) => m.role === "assistant" && m.usage);
      const firstUser = branch.find((m) => m.role === "user");
      const overhead = firstAssist ? Math.max(500, firstAssist.usage.input + firstAssist.usage.cacheRead + firstAssist.usage.cacheWrite - Math.ceil(textOf(firstUser?.content).length / 4)) : 1500;
      const specTokens = Math.ceil(spec.length / 4) + overhead;
      // "Stay" for a sub-task = doing one more call inside the parent's context, warm: parent prefix read from cache.
      const lastAssist = [...branch].reverse().find((m) => m.role === "assistant" && m.usage);
      const parentKey = lastAssist ? keyOf(lastAssist.provider, lastAssist.model) : null;
      const stayUsd = lastAssist && parentKey ? ((lastAssist.usage.input + lastAssist.usage.cacheRead + lastAssist.usage.cacheWrite) * pricesFor(parentKey, ctx).cacheRead) / 1e6 : 0;
      const t0 = Date.now();
      const out = await runChild(`${ms.provider}/${ms.id}`, d.effort, spec, signal);
      for (const u of out.usages) {
        pi.appendUsage({ kind: "subagent", provider: ms.provider, model: ms.id, usage: u, note: "routed-subtask" } as any);
        subtaskSpent += u.cost?.total ?? 0;
        subCalls.push({ model: `${ms.provider}/${ms.id}`, input: u.input, output: u.output, cacheRead: u.cacheRead, cacheWrite: u.cacheWrite, cost: u.cost?.total ?? 0 });
      }
      const tot = out.usages.reduce((s, u) => s + (u.cost?.total ?? 0), 0);
      const rec: TraceRecord = {
        v: 1, ts: new Date().toISOString(), decision_id: `${sessionId}-sub${++seq}`, session_id: sessionId, level: "subtask", turn: 0, request_reason: "subtask",
        engine: { name: advice?.engine ?? "none", input: advice?.features ?? {}, output: advice, fallback: null },
        policy: { version: policy.version, rule: d.rule, reason: d.reason, floor_tier: d.floorTier, forced: d.forced },
        from: null, to: { model: `${ms.provider}/${ms.id}`, effort: d.effort }, switched: false,
        context_note: "Child sees only the written spec plus Pi's own system prompt. It does not see the parent conversation; anything missing from the spec is rediscovered at the child's expense.",
        estimate: {
          prefix_tokens: specTokens, new_tokens: 0, output_tokens: 400, cache_warm: false, idle_sec: 0,
          stay_usd: stayUsd, switch_usd: (specTokens * childPrices.cacheWrite) / 1e6, steady_stay_usd: stayUsd, steady_switch_usd: 0,
          horizon_calls: 1, pays: true, break_even_calls: 0, chosen_usd: (specTokens * childPrices.cacheWrite) / 1e6,
        },
        usage: out.usages.length ? { model: `${ms.provider}/${ms.id}`, input: out.usages.reduce((s, u) => s + u.input, 0), output: out.usages.reduce((s, u) => s + u.output, 0), cache_read: out.usages.reduce((s, u) => s + u.cacheRead, 0), cache_write: out.usages.reduce((s, u) => s + u.cacheWrite, 0), cost_usd: tot } : null,
        latency_ms: Date.now() - t0, outcome: null,
      };
      trace.write(rec); recent.push(rec);
      return { content: [{ type: "text", text: out.text || "(sub-task returned no text)" }], details: { model: rec.to.model, cost_usd: tot } };
    },
  } as any);

  function runChild(model: string, effort: Effort, prompt: string, signal?: AbortSignal): Promise<{ text: string; usages: any[] }> {
    return new Promise((resolve) => {
      const script = process.argv[1] && /cli\.js$|pi$/.test(process.argv[1]) ? process.argv[1] : null;
      const args = ["--mode", "json", "-p", "--no-session", "--no-extensions", "--model", model, "--thinking", effort, prompt];
      // stdin must be closed: Pi in print mode waits for piped input when stdin is an open pipe.
      const opts = { env: { ...process.env, ROUTED_OFF: "1" }, stdio: ["ignore", "pipe", "pipe"] as ["ignore", "pipe", "pipe"] };
      const proc = script ? spawn(process.execPath, [script, ...args], opts) : spawn("pi", args, opts);
      let buf = ""; let text = ""; let errTail = ""; const usages: any[] = [];
      proc.stderr.on("data", (b: Buffer) => { errTail = (errTail + b.toString()).slice(-600); });
      const onLine = (line: string) => {
        try {
          const ev = JSON.parse(line);
          if (ev.type === "message_end" && ev.message?.role === "assistant") {
            if (ev.message.usage) usages.push(ev.message.usage);
            const t = textOf(ev.message.content); if (t) text = t;
          }
        } catch { /* diagnostics */ }
      };
      proc.stdout.on("data", (b: Buffer) => { buf += b.toString(); const parts = buf.split("\n"); buf = parts.pop() ?? ""; parts.forEach(onLine); });
      proc.on("close", () => { if (buf) onLine(buf); resolve({ text: text || (errTail ? `(sub-task worker failed: ${errTail.trim()})` : ""), usages }); });
      proc.on("error", (e) => resolve({ text: `(sub-task worker could not start: ${e.message})`, usages }));
      signal?.addEventListener("abort", () => proc.kill());
    });
  }
}
