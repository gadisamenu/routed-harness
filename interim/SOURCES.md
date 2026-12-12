# SOURCES.md – Mechanisms and citations

All aliases refer to the reference list in the Week 1 brief (opened / checked around 5 Dec 2026) or to direct observation during development of this plugin.

| Mechanism | Alias / Source | Notes |
|-----------|----------------|-------|
| Switching models destroys the previous model’s prompt cache; next call pays cache-write or full input price | Prompt caching prices A (Anthropic); Prompt caching prices B (OpenAI) | Explicitly priced in our cost estimator |
| Cache lifetime / warmth is time-based and provider-specific | Prompt caching prices A; Prompt caching prices B | We currently use a 300 s heuristic; real TTLs differ |
| Pi drops another model’s thinking blocks after a switch | Pi extensions; observed in interactive sessions | Documented in DESIGN.md |
| Compaction resets usable cache state | Observed while testing Pi; also implied by how providers key caches on content | Treated as cache-cold in the router |
| A decision engine can be influenced by task text | Jev injection report 2026 | Mitigated by applying policy floors *after* the engine |
| once-per-session routers never adapt mid-task | pi-jev-router | Motivation for per-call + sub-task routing |
| Mid-thread routing and cache-aware switching are still rare in open tools | LangChain router; LiteLLM Auto Router; Routing in the harness 2026 | Gap we are filling |
