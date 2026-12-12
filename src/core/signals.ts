import type { Policy, Signals } from "./types.ts";

/** Minimal view of Pi messages, so this module has no Pi dependency. */
export interface Msg {
  role: string;
  content?: unknown;
  toolName?: string;
  toolCallId?: string;
  isError?: boolean;
  timestamp?: number;
  usage?: { input: number; output: number; cacheRead: number; cacheWrite: number; cost?: { total: number } };
}

const TEST_CMD = /\b(pytest|py\.test|unittest|tox|nox|npm (run )?test|yarn test|pnpm test|go test|cargo test|mvn test|gradle test|make test|rspec|phpunit)\b/;
const FAIL_OUT = /(\b\d+ failed\b|\bFAILED\b|\bFAIL\b|AssertionError|Traceback \(most recent call last\)|\berrors? in\b|\b\d+ errors?\b)/;
const PASS_OUT = /\b\d+ passed\b|\bOK\b\s*$|^ok\s/m;

export const textOf = (content: unknown): string => {
  if (typeof content === "string") return content;
  if (!Array.isArray(content)) return "";
  return content.map((b: any) => (b?.type === "text" ? b.text : "")).join("\n");
};

const toolCalls = (m: Msg): { id: string; name: string; args: any }[] =>
  Array.isArray(m.content)
    ? (m.content as any[]).filter((b) => b?.type === "toolCall").map((b) => ({ id: b.id, name: b.name, args: b.arguments ?? {} }))
    : [];

const exitFailed = (text: string, isError?: boolean): boolean =>
  !!isError || /exit(ed)?( with)? (code|status)[: ]+[1-9]\d*/i.test(text) || /exit_code["':= ]+[1-9]/i.test(text);

export function matchesPrefix(path: string, prefix: string): boolean {
  const p = path.replace(/\\/g, "/").replace(/^\.\//, "");
  return p.startsWith(prefix) || p.includes("/" + prefix);
}

export function computeSignals(messages: readonly Msg[], policy: Policy): Signals {
  const su = policy.step_up;
  const assistantIdx: number[] = [];
  messages.forEach((m, i) => { if (m.role === "assistant") assistantIdx.push(i); });
  const turn = assistantIdx.length;
  const windowStart = turn > su.window_turns ? assistantIdx[turn - su.window_turns] : 0;

  const callById = new Map<string, { name: string; args: any }>();
  const editTurns = new Map<string, number[]>();
  const touched = new Set<string>();
  let lastProgressTurn = 0;
  let failedCommands = 0;
  let failingTests = 0;
  let testsPassing = false;
  let turnCounter = 0;

  messages.forEach((m, i) => {
    if (m.role === "assistant") {
      turnCounter++;
      for (const c of toolCalls(m)) {
        callById.set(c.id, { name: c.name, args: c.args });
        const path = c.args?.path ?? c.args?.file_path;
        if (typeof path === "string") touched.add(path);
        if (c.name === "bash" && typeof c.args?.command === "string") {
          for (const tok of c.args.command.split(/\s+/)) if (/[\w.-]+\/[\w./-]+/.test(tok)) touched.add(tok.replace(/^["']|["']$/g, ""));
        }
        if ((c.name === "edit" || c.name === "write") && typeof path === "string") {
          editTurns.set(path, [...(editTurns.get(path) ?? []), turnCounter]);
        }
      }
    } else if (m.role === "toolResult") {
      const call = m.toolCallId ? callById.get(m.toolCallId) : undefined;
      const name = m.toolName ?? call?.name ?? "";
      const text = textOf(m.content);
      const inWindow = i >= windowStart;
      if ((name === "edit" || name === "write") && !m.isError) lastProgressTurn = turnCounter;
      if (name === "bash") {
        const cmd: string = call?.args?.command ?? "";
        const failed = exitFailed(text, m.isError);
        const isTest = TEST_CMD.test(cmd);
        if (failed && !isTest && inWindow) failedCommands++;
        if (isTest) {
          if (FAIL_OUT.test(text) || failed) { if (inWindow) failingTests++; testsPassing = false; }
          else if (PASS_OUT.test(text)) { testsPassing = true; failingTests = 0; lastProgressTurn = turnCounter; }
        }
      }
    }
  });

  // Only edits inside the recent window count, so a run that has settled can step back down.
  const firstTurnInWindow = turn - su.window_turns + 1;
  const repeatedEdits = Math.max(0, ...[...editTurns.values()].map((ts) => ts.filter((t) => t >= firstTurnInWindow).length));
  const noProgressTurns = turn - lastProgressTurn;
  const stepUpSignals: string[] = [];
  if (failedCommands >= su.failed_commands) stepUpSignals.push("failed_commands");
  if (failingTests >= su.failing_tests) stepUpSignals.push("failing_tests");
  if (repeatedEdits >= su.repeated_edits) stepUpSignals.push("repeated_edits");
  if (turn >= su.no_progress_turns && noProgressTurns >= su.no_progress_turns) stepUpSignals.push("no_progress");
  return { turn, failedCommands, failingTests, testsPassing, repeatedEdits, noProgressTurns, stepUpSignals, touchedPaths: [...touched] };
}
