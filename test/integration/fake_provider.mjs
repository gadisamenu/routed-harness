// Fake OpenAI-compatible provider for integration tests. Scripts a session, simulates a prompt cache,
// and logs which model each request used. No network, no keys.
import http from "node:http";
import { appendFileSync, writeFileSync } from "node:fs";

const PORT = Number(process.env.FAKE_PORT ?? 8799);
const LOG = process.env.FAKE_LOG ?? "/tmp/itest/requests.jsonl";
const SCRIPT = JSON.parse(process.env.FAKE_SCRIPT ?? "[]"); // [{tool:"bash",args:{...}} | {text:"..."}]
const CACHE_TTL_MS = Number(process.env.FAKE_CACHE_TTL_MS ?? 300000);
writeFileSync(LOG, "");
let n = 0;
const lastSeen = new Map(); // model -> {tokens, at}

http.createServer((req, res) => {
  let body = "";
  req.on("data", (c) => (body += c));
  req.on("end", () => {
    const j = JSON.parse(body || "{}");
    const promptTokens = Math.ceil(JSON.stringify(j.messages ?? []).length / 4) + 800;
    const seen = lastSeen.get(j.model);
    const warm = seen && Date.now() - seen.at < CACHE_TTL_MS;
    const cached = warm ? Math.min(seen.tokens, promptTokens) : 0;
    lastSeen.set(j.model, { tokens: promptTokens, at: Date.now() });
    const step = SCRIPT[Math.min(n, SCRIPT.length - 1)] ?? { text: "done" };
    n++;
    appendFileSync(LOG, JSON.stringify({ n, model: j.model, promptTokens, cached, step: step.tool ?? "text" }) + "\n");
    res.writeHead(200, { "content-type": "text/event-stream" });
    const send = (o) => res.write(`data: ${JSON.stringify(o)}\n\n`);
    const base = { id: "c" + n, object: "chat.completion.chunk", created: 1, model: j.model };
    if (step.tool) {
      send({ ...base, choices: [{ index: 0, delta: { role: "assistant", tool_calls: [{ index: 0, id: "call_" + n, type: "function", function: { name: step.tool, arguments: JSON.stringify(step.args) } }] }, finish_reason: null }] });
      send({ ...base, choices: [{ index: 0, delta: {}, finish_reason: "tool_calls" }] });
    } else {
      send({ ...base, choices: [{ index: 0, delta: { role: "assistant", content: step.text }, finish_reason: null }] });
      send({ ...base, choices: [{ index: 0, delta: {}, finish_reason: "stop" }] });
    }
    send({ ...base, choices: [], usage: { prompt_tokens: promptTokens, completion_tokens: 60, total_tokens: promptTokens + 60, prompt_tokens_details: { cached_tokens: cached } } });
    res.write("data: [DONE]\n\n"); res.end();
  });
}).listen(PORT, () => console.log("fake provider on", PORT));
