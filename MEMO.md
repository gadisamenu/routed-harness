# To: VP of Engineering, Copperline. From: tooling team. Re: model routing for Pi

**Recommendation.** Do not adopt routing yet, and do not read this as a verdict on it either: on the one task we ran, routing saved nothing and the evidence is too thin to decide. Next, fix the tier mapping so the router can actually pick the cheap model, then run all five tasks on a paid key. The rule we set: adopt only if Best passes at least as many tasks as A and costs less per passed task. It did neither on this task.

**What it saved and cost on these tasks.** Only 1 of the 5 held-out tasks was run (one task is 100 points). A (Opus 5.5 pinned) passed at $0.5915. Best (the router) did not pass and cost $0.6416, $0.0501 more, because it ran Opus on all 28 calls; its run then hit the 3,000 s agent limit. B (Gemini 3.5 Flash-Lite pinned) scored 0 at $0.0283, but its run was cut off by a free-tier quota error after 15 tool calls, so it does not show what the cheap model can do. Figures: RESULTS.md. Best did worse than A on this task.

**What an engineer sees.** Every call is one line in the decision log. `/route` explains the last decisions in plain words: which model, which rule, and what staying would have cost. At the end of a clean task a receipt shows the model mix, cost, cache hit rate and an estimate of what the same work would have cost on the current default model, labelled as an estimate (the timed-out Best run wrote no receipt). A sensitive-path floor (payments, auth) can only raise the model, never lower it.

**How to turn it off.** Type `/route-off` in Pi, or start with `ROUTED_OFF=1`. Pi then runs on the single pinned model with no routing.

**What we do not know.** (1) Whether the cost estimates match what providers charge for a real switch: no switch happened in the held-out run. (2) Whether the cheap model can do this work: its only run was cut off by a quota error. Both are listed in KNOWN_GAPS.md with four unrun tasks.
