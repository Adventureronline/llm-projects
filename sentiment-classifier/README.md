# Naive Bayes Sentiment Classifier

**Multinomial Naive Bayes from scratch — tokenizer, Laplace smoothing, log-space scoring, per-word explanations, and a measured held-out evaluation with the failures shown.**

Browser-only machine learning demo, built by **Adventurer** — AI & Software Engineer (LLMs, DSA & Machine Learning), open to remote roles and relocation abroad. Project 6 in the [LLM Projects](../) series.

**Live demo:** _to be added at deploy_

> **Honest label — the training data is synthetic.** The bundled 240 reviews (120 positive / 120 negative) were **generated from hand-written templates** with rotating product, movie, aspect, and adjective slots. They are **not real reviews**, not scraped, and not written by real customers or filmgoers. Template text is far more separable than real-world reviews, so every accuracy number below is **inflated** relative to real-world sentiment analysis and must not be quoted as real-world performance. The dataset does deliberately include harder cases — mixed reviews ("great camera but terrible battery"), negation ("not good", "not bad at all"), sarcasm, and neutral-ish wording — and the failures on them are listed, not hidden. The dataset was not tuned after measuring; the numbers below are whatever the first honest measurement produced.

## What it proves

- The full multinomial Naive Bayes pipeline implemented from scratch: tokenizer → vocabulary → per-class word counts → class priors → Laplace (add-α) smoothing → log-space scoring → softmax posterior. No ML library, no API.
- An explanation that *is* the computation: each word's contribution is `count × (log P(word|positive) − log P(word|negative))`, and prior log-odds + Σ contributions = total log-odds exactly (pinned by a test).
- Honest measurement discipline: seeded stratified train/test split, confusion matrix, per-class and macro precision/recall/F1, a majority-class baseline, an α sweep, and every misclassified test review listed with its posterior.
- The smoothing hyperparameter made tangible: at this dataset scale (383-word vocabulary, ~1,350 training tokens per class), α = 1 adds 383 pseudo-tokens per class and measurably hurts — the sweep shows it.

## Features

- **Live classifier** — sample picker (including negation, sarcasm, mixed, neutral-ish, and out-of-vocabulary samples) plus a free-text box; prediction and posterior bars update as you type.
- **Alpha slider** — α ∈ {0.01, 0.05, 0.1, 0.25, 0.5, 1, 1.5, 2}; moving it retrains the model and recomputes the prediction, explanations, indicative words, and the full evaluation.
- **Per-word explanation** — top words pushing positive and negative with counts, both class log-probabilities, and contributions; out-of-vocabulary words are flagged as chips with contribution exactly 0.
- **Model inspector** — dataset/split/vocabulary/token statistics and the most indicative words per class by log-odds, with raw counts so thin evidence looks thin.
- **Live evaluation panel** — confusion matrix, per-class + macro precision/recall/F1, majority-class baseline, α sweep table (current α highlighted), and the full failure list. Rendering is `textContent`/DOM only; nothing typed into the page can inject markup or leave the page.

## How it works

1. **Tokenize.** Lowercase, expand `n't` to `not`, take letter/digit runs. No stemming, no stopword removal.
2. **Split.** Mulberry32-seeded (seed 42) stratified shuffle: each class split 80/20 separately → 192 train (96/96), 48 test (24/24). Same seed, same split, in browser and Node.
3. **Count.** Vocabulary (383 words on the training split), per-class word counts, per-class token totals (1,362 positive / 1,320 negative), priors (0.5 / 0.5).
4. **Smooth.** `P(word|class) = (count + α) / (class tokens + α·|V|)`.
5. **Score.** `log P(class) + Σ log P(word|class)` in log space; softmax for the posterior. OOV words contribute 0 and are flagged; empty/all-OOV text falls back to the priors.
6. **Evaluate.** The 48 held-out reviews are scored untouched; metrics, baseline, sweep, and failures are computed live in the page and pinned exactly in the Node tests.

### The dataset

240 synthetic short reviews, average 14.0 tokens, 384 distinct words overall. Per class: 72 straightforward, 20 mixed, 14 negation, 8 sarcasm/understatement, 6 neutral-ish. Product and movie reviews are mixed in both classes so topic words alone cannot separate them; the deliberately tricky categories are where the model is expected to fail, and does.

## Architecture

Vanilla HTML/CSS/JS. No frameworks, no CDNs, no external fonts, no network calls, no API keys. Everything runs client-side.

| File | Role |
|---|---|
| `index.html` | Page structure: hero with honest label, classifier, model inspector, live evaluation, how-it-works, honest limits |
| `styles.css` | Dark smoke theme with red accent (`#e5484d`), shared base with the other LLM Projects demos plus contribution-grid/OOV/failure styles |
| `core.js` | UMD core module (browser `window.SentimentCore` + Node): tokenizer, mulberry32 RNG, stratified split, training, smoothed log-probabilities, prediction with contributions, indicative words, metrics, evaluation, α sweep, dataset stats |
| `data.js` | UMD data module (browser `window.SentimentData` + Node): 240 synthetic labelled reviews with categories, 8 sample texts |
| `app.js` | Browser UI; renders via `textContent`/DOM nodes only |
| `tests/core.test.js` | 16 Node tests (`node --test tests/core.test.js`) |

## Measured metrics

All numbers below were produced by running this exact `core.js`/`data.js` in Node (the same code the page runs): seed 42, stratified 80/20 split, 192 train / 48 test.

**At the default α = 1 (classic Laplace): test accuracy 85.4% (41/48), macro F1 0.854.** Majority-class baseline: **50.0% (24/48)** — the classes are balanced, so the baseline is a coin flip and the model must beat it to have learned anything.

Confusion matrix (rows: true, columns: predicted):

|  | Pred. positive | Pred. negative |
|---|---:|---:|
| **True positive** | 19 (TP) | 5 (FN) |
| **True negative** | 2 (FP) | 22 (TN) |

| Class | Precision | Recall | F1 | Support |
|---|---:|---:|---:|---:|
| positive | 0.905 | 0.792 | 0.844 | 24 |
| negative | 0.815 | 0.917 | 0.863 | 24 |
| macro average | 0.860 | 0.854 | 0.854 | 48 |

### Alpha sweep (same split, retrained per α)

| α | Correct | Accuracy | Macro F1 |
|---:|---:|---:|---:|
| 0.01 | 46/48 | 95.8% | 0.958 |
| 0.05 | 46/48 | 95.8% | 0.958 |
| 0.1 | 46/48 | 95.8% | 0.958 |
| 0.25 | 44/48 | 91.7% | 0.917 |
| 0.5 | 42/48 | 87.5% | 0.875 |
| 1 | 41/48 | 85.4% | 0.854 |
| 1.5 | 38/48 | 79.2% | 0.791 |
| 2 | 37/48 | 77.1% | 0.770 |

Best α is the 0.01–0.1 tie at 95.8%. The monotone decline is real Naive Bayes behaviour at small scale, not a bug: with a 383-word vocabulary, α = 1 injects 383 pseudo-tokens into each class (~28% on top of ~1,350 real tokens), flattening the very word probabilities that carry the signal. Small α trusts the counts — which works here partly because train and test come from the same templates, so test words are rarely unseen-in-class. On real data with genuine vocabulary mismatch, some smoothing earns its keep; the sweep is a property of this synthetic setup, not a universal prescription.

### Failures at α = 1 (7 of 48, shown in full)

| True → predicted (posterior) | Category | Review |
|---|---|---|
| negative → positive (59.3%) | straightforward | "Setup took hours and the keyboard has worked badly ever since. Very disappointed." |
| negative → positive (57.4%) | mixed | "The backpack looks responsive and the screen is fine, yet it is overpriced where it matters." |
| positive → negative (56.3%) | straightforward | "What a satisfying monitor. The controls exceeded my expectations completely." |
| positive → negative (64.5%) | negation | "This phone is not bad at all; in fact the battery life is excellent." |
| positive → negative (94.4%) | mixed | "The battery life is terrible, but overall this phone is excellent and I would buy it again." |
| positive → negative (71.0%) | straightforward | "This documentary is vibrant from start to finish; I would happily watch it again." |
| positive → negative (55.3%) | straightforward | "What a excellent blender. The performance exceeded my expectations completely." |

The mixed failure at 94.4% posterior is the independence assumption in action: "terrible" is strong negative evidence and nothing in a unigram bag knows that "but overall … excellent … buy it again" overrides it. The negation failure is the same story — "not" is just another token, unscoped. (The "a excellent" grammar slip is a template artifact, left as generated rather than edited after measuring.)

Read all of these numbers correctly: train and test reviews come from the same hand-written templates, so even the 85.4% at α = 1 mostly measures template separability. It is an upper bound on, not an estimate of, real-world performance. The value of the evaluation is the discipline — held-out data, baseline, per-class metrics, sweep, named failures — and as a regression net: the test suite pins the exact confusion matrix and sweep counts, so any future change to data or model that moves the numbers fails loudly until re-measured deliberately.

## Honest limits

- **Synthetic data, inflated accuracy.** See above. Real reviews bring typos, slang, sarcasm at scale, domain shift, and genuinely ambiguous sentiment; a unigram Naive Bayes trained on 192 of them would score far below these numbers.
- **Independence assumption.** Correlated words are counted as independent evidence, so posteriors are overconfident — 94.4% on a wrong answer above is the demonstration, not an exception.
- **Negation, sarcasm, word-order blindness.** A bag of unigrams cannot scope "not", detect sarcasm, or know that the clause after "but" usually carries the verdict. The sample picker includes cases that break it on purpose.
- **OOV words are ignored.** Anything outside the 383-word training vocabulary contributes exactly zero, however sentiment-laden. They are flagged in the UI, not silently dropped — but flagged-and-ignored is still ignored.
- **Small data, brittle counts.** Many indicative words rest on a handful of occurrences (the inspector shows the counts); the α sweep shows how much the score rides on smoothing at this scale. More data would matter more than any α.
- **No state, no network.** The model retrains in-page from the bundled data; nothing typed leaves the page.

## Run it

Open `index.html` in a browser — no build step, no server required (any static file server works too).

Run the tests (Node 18+):

```sh
node --test tests/core.test.js
```

16 tests cover the tokenizer (including `n't` expansion), training counts/priors on a hand example, the exact smoothing formula and its log-odds shrinkage, obvious positive/negative prediction, multinomial repetition, the contribution-sum identity, OOV and empty-text handling, indicative-word ordering, split determinism/disjointness/stratification, metrics on a known confusion matrix, dataset shape, and the exact pinned test metrics and α sweep above.

## Connect

- GitHub: https://github.com/Adventureronline
- LinkedIn: https://www.linkedin.com/in/adventurer-b86841457/
