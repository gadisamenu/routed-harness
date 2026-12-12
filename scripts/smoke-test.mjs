/**
 * Minimal smoke test that exercises the router without Pi.
 * Run: node scripts/smoke-test.mjs
 */

import { Router } from "../src/index.ts"; // may need tsx / compiled JS in real use

async function main() {
  const router = new Router({ engineName: "rules", enabled: true });

  const baseCtx = {
    sessionId: "smoke-1",
    turn: 1,
    currentModelId: "anthropic/claude-haiku-3.5",
    prefixTokens: 45000,
    cacheWarm: true,
    lastCallAgeSeconds: 30,
    consecutiveTestFailures: 0,
    repeatedRegionEdits: 0,
    stagnantTurns: 0,
    currentPaths: ["src/utils/helpers.ts"],
    isSubtask: false,
    projectedCostSoFar: 0.4,
    recentSignals: [],
  };

  console.log("--- Decision 1: routine work, warm cache ---");
  let d = await router.decide(baseCtx);
  console.log(d.modelId, d.switched, d.reason);

  console.log("\n--- Decision 2: consecutive test failures ---");
  d = await router.decide({
    ...baseCtx,
    turn: 2,
    consecutiveTestFailures: 3,
  });
  console.log(d.modelId, d.switched, d.reason);

  console.log("\n--- Decision 3: sensitive path ---");
  d = await router.decide({
    ...baseCtx,
    turn: 3,
    currentPaths: ["payments/checkout.ts"],
    consecutiveTestFailures: 0,
  });
  console.log(d.modelId, d.switched, d.policyRuleFired, d.reason);

  console.log("\n--- /route explain ---");
  console.log(router.explainLatest());

  console.log("\n--- Receipt ---");
  console.log(router.buildReceipt(1.23, 0.72));

  console.log("\nSmoke test finished.");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
