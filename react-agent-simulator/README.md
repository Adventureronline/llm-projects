# ReAct Agent Simulator

**Watch the Thought → Action → Observation loop run, step by step — simulated deterministically, with honest abstention when the rules run out.**

Browser-only simulation of the ReAct agent loop, built by **Adventurer** — AI & Software Engineer (LLMs, DSA & Machine Learning), open to remote roles and relocation abroad. Project 5 in the [LLM Projects](../) series.

**Live demo:** _to be added at deploy_

> **Honest label — this is a simulation, not an AI agent.** There is **no LLM** anywhere in this project: no model, no API key, no network call. The planner is **hand-written pattern-matching rules** over a fixed set of task templates, and the "thoughts" in the trace are template strings explaining which rule fired. It demonstrates agent-loop and tool-use *mechanics* — task decomposition, observations feeding the next step, step budgets, tool errors, abstention — not reasoning. Phrase a task outside its templates and it abstains rather than inventing an answer; that failure mode is part of the demo and is counted in the evaluation below.

## What it proves

- The ReAct loop as explicit, inspectable machinery: a planner emits tool-call steps, each step renders as Thought / Action / Observation, and a `$prev` reference carries each observation's numeric result into the next action (search → extract a figure → calculate a percentage of it).
- Four tools implemented from scratch: a safe calculator (recursive-descent parser, no `eval`), TF-IDF-lite search over bundled docs with figure extraction, a unit converter across five dimensions, and a deterministic date tool.
- Production-agent guardrails in miniature: a configurable step budget with a budget-exceeded terminal state, tool errors surfaced in the trace instead of swallowed, and abstention — with an explanation — for anything the rules cannot parse or the docs cannot answer.
- Honest measurement: a 25-task hand-labelled suite run live in the page and in Node, including one deliberately included known-limitation failure, so the score is 96.0%, not a flattering 100%.

## Features

- **Task runner** — sample-task picker (drawn from the labelled suite, budget cases included) plus a free-text box that runs through the exact same rules. Supported shapes are listed in the page; anything else abstains.
- **Trace UI** — one card per step: Thought (which rule fired and why), Action (the tool call with `$prev` resolved to the observed value), Observation (ranked search snippets with scores and the extracted figure, or the arithmetic/conversion/date result). Tool-error cards are outlined in red.
- **Step-budget control** — slider from 1 to 10 tool calls (default 6). A plan longer than the budget stops mid-trace in a budget-exceeded state with no answer.
- **Final-state panel** — answered / abstained / tool error / budget exceeded, with steps used vs planned and the reason for any non-answer.
- **Bundled docs viewer** — the 12 fictional reference documents the search tool can see, expandable in the page. Hand-written for this simulation; not scraped, not real-world facts.
- **Live evaluation panel** — the full labelled suite re-runs in the browser: success rate, per-category breakdown, failures listed by name, and a per-task expected-vs-measured table. Rendering is `textContent`/DOM only; nothing typed into the page can inject markup or leave the page.

## How it works

1. **Plan by rules.** `planTask` matches the task text against hand-written templates, in order: percent of a number or of a doc figure → convert a doc figure → plain unit conversion → date questions (weekday, add days, days between) → docs search → plain arithmetic. Trailing chain operations (", then divide by 4", "then convert to ft", "plus 6000", ", divided by 5") are split off first and appended as extra steps. No template match means abstention with the supported shapes listed.
2. **Execute the loop.** Steps run one at a time under the budget. Each step's observation is recorded; numeric results are stored as `$prev` for the next step, with the current unit tracked across conversions. A search that finds nothing, or cannot extract an unambiguous figure, ends the run as an abstention; a tool error ends it as a reported failure.
3. **Answer from the last observation.** The final answer is templated from the last step's result (with the source document named for search answers) — there is no generation step to hallucinate in.

### The tools

| Tool | Implementation | Failure modes shown in trace |
|---|---|---|
| `calculator` | Tokenizer + recursive-descent parser: `+ - * /`, parentheses, decimals, thousands commas, unary minus, postfix `%` (percent, not modulo). No `eval`, no `Function`. | Division by zero, malformed expressions, trailing input |
| `search` | Keyword TF-IDF-lite over the 12 bundled docs: stopword-filtered terms, `idf = log((N+1)/(df+1)) + 1`, title matches weighted ×3, length-normalised, deterministic tie-breaking. Returns top-3 snippets with titles and scores. Figure extraction takes the number nearest a hint word ("population", "height", …) within 60 characters. | No matching terms, no unambiguous figure |
| `convert` | Length (km/mi/m/ft/cm/yd/in), mass (kg/lb/g/oz/t), volume (L/gal/mL), temperature (°C/°F/K, affine), time (h/min/s), with aliases ("kilometres", "pounds", "°F"). | Incompatible dimensions, unknown units |
| `date` | Days between, add days, day of week on strict `YYYY-MM-DD` input, computed in UTC. Never reads "today", so results are reproducible. Impossible dates (2026-02-30) are rejected instead of rolled over. | Invalid or impossible dates |

## Architecture

Vanilla HTML/CSS/JS. No frameworks, no CDNs, no external fonts, no network calls, no API keys. Everything runs client-side.

| File | Role |
|---|---|
| `index.html` | Page structure: hero with honest label, task runner, trace, tools + docs, live evaluation, how-it-works, honest limits |
| `styles.css` | Dark smoke theme with red accent (`#e5484d`), shared base with the other LLM Projects demos plus trace/tool-card styles |
| `core.js` | UMD core module (browser `window.ReactCore` + Node): calculator parser, converter, date tool, TF-IDF-lite search, figure extraction, rule planner, agent loop with budget, suite evaluation |
| `data.js` | UMD data module (browser `window.ReactData` + Node): 12 fictional docs (2,286 chars of text), 25 hand-labelled tasks, sample-task ids |
| `app.js` | Browser UI; renders via `textContent`/DOM nodes only |
| `tests/core.test.js` | 26 Node tests (`node --test tests/core.test.js`) |

## Measured metrics

All numbers below were produced by running this exact `core.js`/`data.js` in Node (the same code the page runs), via `evaluateSuite(TASKS, DOCS)`.

**Labelled suite: 24 / 25 tasks passed = 96.0% success rate.** A task passes only if its final status matches the label *and* its answer value matches within the per-task stated tolerance (or contains the expected string for date/weekday answers).

| Category | Passed | What it covers |
|---|---:|---|
| single-tool | 8/8 | Calculator ×2, conversion ×2 (km→mi, °F→°C), date ×3, search ×1 |
| multi-step | 8/8 | Percent of a doc figure ×2, search-then-divide, convert-then-divide, date-diff-then-divide, search-then-convert, convert chain (km→m→ft), search-then-add |
| abstention | 3/3 | Poem request, world-knowledge question, search with no hits |
| tool-error | 3/3 | Division by zero, km→kg, 2026-02-30 |
| budget | 2/2 | 2-step plan with budget 1; 3-step plan with budget 2 |
| known-limitation | 0/1 | "If Aurora City grows by a fifth, how many residents will there be?" — labelled with its true answer (1,008,000); the planner abstains because no template parses "grows by a fifth" |

Across the suite the agent used **31 tool calls** (average 1.24 per task) and ended in these states: 16 answered, 4 abstained (3 labelled abstentions + the known limitation), 3 tool errors, 2 budget-exceeded.

Read the 96.0% correctly: the suite was hand-written by the same author as the rules, so it measures **spec-compliance** (the implementation does what its templates promise, including failing where promised), **not generalisation**. A differently-phrased task set would score far lower — the known-limitation task is a sample of exactly that gap. The suite's value is as a regression net: the test suite pins the exact 24/25 result, so any future rule change that breaks a labelled behaviour fails loudly.

Example trace (the default sample task, *"What is 15% of the population of Aurora City according to the docs?"*):

1. **Thought** — Rule matched: percent of a figure in the docs… search and extract the number nearest "population".
   **Action** — `search("the population of Aurora City according to the docs", hint="population")`
   **Observation** — 1. "Aurora City Profile" (score 5.314) — "Aurora City has a population of 840,000 residents." … Extracted figure: 840,000.
2. **Thought** — Now apply the percentage to the figure from the observation.
   **Action** — `calculator("840000 * 15 / 100")`
   **Observation** — `840000 * 15 / 100 = 126,000.`

Final answer: **126,000**, in 2 tool calls.

## Honest limits

- **No LLM, no reasoning.** The planner is pattern matching over fixed templates. It cannot rephrase a task, recover from misunderstanding one, choose between tools on merit, retry with a different strategy, or handle any phrasing its author did not anticipate. A real ReAct agent's planner is a language model; this project simulates the loop around it, which is the part that can be built and measured without one.
- **Template coverage is the ceiling.** Supported shapes are enumerated in the page. Synonyms, fractions in words ("a fifth"), multi-figure questions ("students plus faculty"), comparisons, and anything needing world knowledge abstain. Abstention is honest, but it is still a failure to answer — hence its place in the score.
- **Toy search.** 12 short fictional documents, keyword TF-IDF-lite, no embeddings or semantic matching. Figure extraction is "nearest number to a hint word within 60 characters" — transparent and testable, and wrong whenever a document happens to place a different number closer. It refuses to guess when no number is near the hint, which is the safe direction to be wrong in.
- **Self-authored evaluation.** See above: 96.0% is spec-compliance on a hand-labelled suite, not a benchmark result. Do not quote it as agent capability.
- **No side effects or state.** Tools are pure functions; runs do not persist, learn, or call anything external. Production agents act on the world and need approval, sandboxing, and audit trails this simulation deliberately does not model.

## Run it

Open `index.html` in a browser — no build step, no server required (any static file server works too).

Run the tests (Node 18+):

```sh
node --test tests/core.test.js
```

26 tests cover the calculator parser (precedence, unary minus, percent, error cases), converter factors and temperature affinity, date arithmetic including leap years and impossible dates, search ranking and figure extraction, planner chains, abstention, mid-chain tool errors, step budgets, and the exact 24/25 evaluation result with its per-category breakdown.

## Connect

- GitHub: https://github.com/Adventureronline
- LinkedIn: https://www.linkedin.com/in/adventurer-b86841457/
