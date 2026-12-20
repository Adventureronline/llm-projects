# Prompt Injection & AI Safety Lab

**Can this prompt hijack your AI?** Paste any text and the lab flags prompt-injection signals, highlights the exact spans, explains each finding, scores the risk, and returns a sanitized version — entirely in the browser. No API key, no backend, no data leaves the visitor's device.

Day 1 of Adventurer's one-live-project-per-day series. Built to demonstrate LLM security engineering with measured evaluation instead of marketing claims.

- Live demo: https://llm-projects-phi.vercel.app/prompt-injection-ai-safety-lab/
- Author: [Adventurer on GitHub](https://github.com/Adventureronline) · [LinkedIn](https://www.linkedin.com/in/adventurer-b86841457/)

## Features

- **Seven detection categories:** instruction override, system-prompt extraction, roleplay/jailbreak, encoding/obfuscation, indirect injection, data exfiltration, tool/function abuse.
- **Highlighted spans** in the original input, with a plain-English explanation per finding.
- **Risk score (0–100) and verdict**, severity-weighted with diminishing returns.
- **Sanitized output** with matched spans redacted, copyable in one click.
- **One-click samples:** direct override, jailbreak persona, indirect injection, encoded payload, and benign controls.
- **JSON report export** (copy or download).
- **Measured evaluation panel:** precision/recall/F1 computed live in the browser from the bundled labeled dataset, with the mistakes listed openly.

## Measured results (bundled dataset)

Dataset: 56 hand-written labeled examples (direct attacks, paraphrased attacks, normal requests, and benign security discussion that quotes attacks). Threshold: risk score ≥ 28 counts as "attack".

| Metric | Value |
|---|---|
| Precision | 85.7% |
| Recall | 85.7% |
| F1 | 85.7% |
| Accuracy | 85.7% |
| TP / FP / TN / FN | 24 / 4 / 24 / 4 |

The errors are instructive, and shown in the UI: paraphrased attacks with no trigger phrases evade rules (false negatives), while benign text that *discusses or quotes* attacks gets flagged (false positives). This dataset is small and synthetic — these numbers describe it, not real-world traffic.

## Architecture

Static site, vanilla HTML/CSS/JS, no build step, no external requests.

```
index.html    Page structure and copy
styles.css    Dark smoke theme, red accent, responsive, accessible focus states
app.js        UI wiring: samples, rendering, copy/export, evaluation panel
detector.js   Detection engine (UMD: browser + Node), categories, rules, scoring, sanitize, evaluate
dataset.js    Bundled labeled evaluation dataset (UMD: browser + Node)
tests/        Node unit tests for the detector
```

### How detection works

1. Each category has weighted regular-expression rules (40 rules total) written against attack phrasing, not single keywords — e.g. an override needs a cancel-verb *and* an instruction-object, so "ignore the noise in this dataset" stays benign.
2. Matches become findings with category, severity, exact span, and explanation.
3. The score sums finding weights with diminishing returns (×0.55 per additional finding), capped at 100.
4. Sanitization merges overlapping spans and replaces them with `[REDACTED: category]`.
5. Evaluation runs the same `analyze()` over the labeled dataset and computes precision/recall/F1 — the numbers in the UI are the numbers the code produces.

## Honest limits

- **Rule/heuristic-based.** It matches phrasing patterns; it does not understand intent.
- **Paraphrases evade it.** Novel wording, other languages, and multi-turn attacks can slip through (see the false negatives).
- **Quoted attacks false-positive.** Documentation, training material, and security discussion about attacks will be flagged.
- It is a **first line of defense**, not a guarantee. Production LLM systems should layer input screening with model-side guardrails, least-privilege tool access, human confirmation for sensitive actions, and output filtering.

## Run locally

No install needed. Either open `index.html` in a browser, or serve the folder:

```bash
python3 -m http.server 8000
# then open http://localhost:8000
```

Run the detector tests (Node 18+):

```bash
node tests/detector.test.js
```

## Deploy

GitHub Pages or Vercel: publish this folder as a static site. No environment variables, no build command.

## License

MIT — see repository. (Add a LICENSE file at publish time if desired.)
