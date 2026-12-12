# To: VP of Engineering, Copperline. From: tooling team. Re: model routing for Pi

**Recommendation.** [One sentence: adopt / adopt with limits / do not adopt, and what to do next. It must be the one RESULTS.md supports. Decision rule used here: adopt only if Best passed at least as many of the 5 tasks as A **and** cost less per passed task; if Best passed fewer, say routing did not pay on these tasks, even if it was cheaper.]

**What it saved and cost on these five tasks.** [Two or three sentences with figures from RESULTS.md: tasks passed A / B / Best; cost per passed task A / B / Best; where Best did worse than A. Say it is five tasks and one task is 20 points.]

**What an engineer sees.** Every call is one line in the decision log. `/route` explains the last decisions in plain words: which model, which rule, and what staying would have cost. At the end of each task a receipt shows the model mix, cost, cache hit rate and an estimate of what the same work would have cost on the current default model, labelled as an estimate. A sensitive-path floor (payments, auth) can only raise the model, never lower it.

**How to turn it off.** Type `/route-off` in Pi, or start with `ROUTED_OFF=1`. Pi then runs on the single pinned model with no routing.

**What we do not know.** [Two items from KNOWN_GAPS.md that matter most to this decision.]
