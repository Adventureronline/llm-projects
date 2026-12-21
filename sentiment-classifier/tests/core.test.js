'use strict';
/* Node tests for the Naive Bayes Sentiment Classifier core.
 * Run: node --test tests/core.test.js
 * The bundled dataset is synthetic/template-generated; these tests pin
 * the NB maths, the seeded split, and the exact measured test metrics
 * (a regression guard — if the data or model changes, the pinned
 * numbers must be re-measured and updated deliberately). */
const test = require('node:test');
const assert = require('node:assert/strict');
const core = require('../core.js');
const data = require('../data.js');

const split = core.splitDataset(data.REVIEWS, { seed: 42, testRatio: 0.2 });
const model = core.train(split.train, 1);
const close = (a, b, eps = 1e-12) => Math.abs(a - b) < eps;

/* ---------------- tokenizer ---------------- */

test('tokenizer: lowercase, punctuation dropped, digits kept', () => {
  assert.deepEqual(core.tokenize('Great phone! Battery: 10/10, would-buy again.'),
    ['great', 'phone', 'battery', '10', '10', 'would', 'buy', 'again']);
  assert.deepEqual(core.tokenize(''), []);
  assert.deepEqual(core.tokenize(null), []);
  assert.deepEqual(core.tokenize('!!! ???'), []);
});

test('tokenizer: "n\'t" expands to an explicit "not" token', () => {
  assert.deepEqual(core.tokenize("It isn't good, don't buy it"),
    ['it', 'is', 'not', 'good', 'do', 'not', 'buy', 'it']);
});

/* ---------------- training counts / priors ---------------- */

test('training: counts, totals, vocabulary, priors on a hand example', () => {
  const m = core.train([
    { text: 'good great good', label: 'positive' },
    { text: 'good nice', label: 'positive' },
    { text: 'bad awful', label: 'negative' }
  ], 1);
  assert.equal(m.docCounts.positive, 2);
  assert.equal(m.docCounts.negative, 1);
  assert.ok(close(m.priors.positive, 2 / 3));
  assert.ok(close(m.priors.negative, 1 / 3));
  assert.equal(m.counts.positive.good, 3);
  assert.equal(m.counts.positive.great, 1);
  assert.equal(m.counts.negative.bad, 1);
  assert.equal(m.totalTokens.positive, 5);
  assert.equal(m.totalTokens.negative, 2);
  assert.equal(m.vocabSize, 5); // good great nice bad awful
});

test('training: rejects bad alpha, unknown labels, missing class', () => {
  const docs = [
    { text: 'good', label: 'positive' },
    { text: 'bad', label: 'negative' }
  ];
  assert.throws(() => core.train(docs, 0), RangeError);
  assert.throws(() => core.train(docs, -1), RangeError);
  assert.throws(() => core.train([{ text: 'x', label: 'neutral' }], 1), /Unknown label/);
  assert.throws(() => core.train([{ text: 'good', label: 'positive' }], 1),
    /no "negative" documents/);
});

/* ---------------- smoothing ---------------- */

test('smoothing: unseen-in-class word gets finite probability, rising with alpha', () => {
  const docs = [
    { text: 'good great', label: 'positive' },
    { text: 'bad awful', label: 'negative' }
  ];
  const small = core.train(docs, 0.01);
  const large = core.train(docs, 2);
  // 'great' never appears in negative docs.
  const pSmall = Math.exp(core.wordLogProb(small, 'great', 'negative'));
  const pLarge = Math.exp(core.wordLogProb(large, 'great', 'negative'));
  assert.ok(pSmall > 0 && pSmall < pLarge);
  // Exact formula: (0 + alpha) / (totalTokens + alpha * |V|), |V| = 4.
  assert.ok(close(pSmall, 0.01 / (2 + 0.01 * 4)));
  assert.ok(close(pLarge, 2 / (2 + 2 * 4)));
});

test('smoothing: larger alpha shrinks word log-odds toward zero', () => {
  const docs = [
    { text: 'good great good', label: 'positive' },
    { text: 'bad awful bad', label: 'negative' }
  ];
  const logOdds = (alpha) => {
    const m = core.train(docs, alpha);
    return core.wordLogProb(m, 'great', 'positive') -
           core.wordLogProb(m, 'great', 'negative');
  };
  assert.ok(logOdds(0.01) > logOdds(0.5));
  assert.ok(logOdds(0.5) > logOdds(2));
  assert.ok(logOdds(2) > 0);
});

/* ---------------- prediction ---------------- */

test('prediction: obvious positive and negative texts', () => {
  const pos = core.predict(model,
    'Excellent phone, wonderful screen, fantastic battery, I love it');
  assert.equal(pos.predicted, 'positive');
  assert.ok(pos.posterior.positive > 0.9);
  const neg = core.predict(model,
    'Terrible phone, awful screen, horrible battery, I hate it');
  assert.equal(neg.predicted, 'negative');
  assert.ok(neg.posterior.negative > 0.9);
  assert.ok(close(pos.posterior.positive + pos.posterior.negative, 1));
});

test('prediction: repeated words count repeatedly (multinomial)', () => {
  const once = core.predict(model, 'excellent');
  const thrice = core.predict(model, 'excellent excellent excellent');
  assert.ok(thrice.logOdds > once.logOdds);
  const contrib = thrice.contributions.find((c) => c.word === 'excellent');
  assert.equal(contrib.count, 3);
});

test('contribution identity: prior log-odds + sum = total log-odds', () => {
  for (const text of [
    'Great camera but terrible battery, overall I regret buying it',
    'The film was not bad at all and the acting was superb',
    'excellent excellent awful zorblax',
    ''
  ]) {
    const r = core.predict(model, text);
    const sum = r.contributions.reduce((s, c) => s + c.contribution, 0);
    assert.ok(close(r.priorLogOdds + sum, r.logOdds, 1e-9), text);
    assert.ok(close(r.logScores.positive - r.logScores.negative,
      r.logOdds, 1e-9), text);
  }
});

test('OOV handling: flagged, zero contribution, prior-only prediction', () => {
  const r = core.predict(model, 'zorblax quixotically splendiferous');
  assert.deepEqual(r.oov, ['quixotically', 'splendiferous', 'zorblax']);
  assert.equal(r.knownTokenCount, 0);
  assert.ok(r.contributions.every((c) => c.oov && c.contribution === 0));
  // Balanced priors (96/96) -> posterior is the prior, tie goes positive.
  assert.ok(close(r.posterior.positive, 0.5));
  assert.equal(r.predicted, 'positive');
  const empty = core.predict(model, '');
  assert.ok(close(empty.posterior.positive, 0.5));
});

test('indicative words: sorted by log-odds with counts attached', () => {
  const { positive, negative } = core.indicativeWords(model, 12);
  assert.equal(positive.length, 12);
  assert.equal(negative.length, 12);
  for (let i = 1; i < positive.length; i++) {
    assert.ok(positive[i - 1].logOdds >= positive[i].logOdds);
    assert.ok(negative[i - 1].logOdds <= negative[i].logOdds);
  }
  assert.ok(positive[0].logOdds > 0 && negative[0].logOdds < 0);
  assert.equal(positive[0].word, 'beautifully');
  assert.equal(negative[0].word, 'poor');
});

/* ---------------- seeded split ---------------- */

test('split: stratified 80/20, deterministic, disjoint, covering', () => {
  assert.equal(split.train.length, 192);
  assert.equal(split.test.length, 48);
  const count = (docs, label) => docs.filter((d) => d.label === label).length;
  assert.equal(count(split.train, 'positive'), 96);
  assert.equal(count(split.train, 'negative'), 96);
  assert.equal(count(split.test, 'positive'), 24);
  assert.equal(count(split.test, 'negative'), 24);

  const again = core.splitDataset(data.REVIEWS, { seed: 42, testRatio: 0.2 });
  assert.deepEqual(again.test.map((d) => d.id), split.test.map((d) => d.id));
  assert.deepEqual(again.train.map((d) => d.id), split.train.map((d) => d.id));

  const trainIds = new Set(split.train.map((d) => d.id));
  assert.ok(split.test.every((d) => !trainIds.has(d.id)));
  assert.equal(trainIds.size + split.test.length, data.REVIEWS.length);

  const otherSeed = core.splitDataset(data.REVIEWS, { seed: 7, testRatio: 0.2 });
  assert.notDeepEqual(otherSeed.test.map((d) => d.id),
    split.test.map((d) => d.id));
  assert.throws(() => core.splitDataset(data.REVIEWS, { testRatio: 1 }),
    RangeError);
});

/* ---------------- metrics functions ---------------- */

test('metrics: known confusion matrix gives known P/R/F1', () => {
  // tp=8 fp=2 tn=7 fn=3 (total 20, accuracy 15/20)
  const m = core.metricsFromConfusion({ tp: 8, fp: 2, tn: 7, fn: 3 });
  assert.ok(close(m.accuracy, 0.75));
  assert.ok(close(m.perClass.positive.precision, 8 / 10));
  assert.ok(close(m.perClass.positive.recall, 8 / 11));
  assert.ok(close(m.perClass.positive.f1,
    2 * (8 / 10) * (8 / 11) / (8 / 10 + 8 / 11)));
  assert.ok(close(m.perClass.negative.precision, 7 / 10));
  assert.ok(close(m.perClass.negative.recall, 7 / 9));
  assert.equal(m.perClass.positive.support, 11);
  assert.equal(m.perClass.negative.support, 9);
  assert.ok(close(m.macro.precision, (8 / 10 + 7 / 10) / 2));
  // Degenerate matrix: zeros, never NaN.
  const zero = core.metricsFromConfusion({ tp: 0, fp: 0, tn: 0, fn: 0 });
  assert.equal(zero.accuracy, 0);
  assert.equal(zero.macro.f1, 0);
});

/* ---------------- dataset + exact measured metrics (pinned) ---------------- */

test('dataset: 240 synthetic reviews, balanced, unique, categorised', () => {
  const stats = core.datasetStats(data.REVIEWS);
  assert.equal(stats.total, 240);
  assert.equal(stats.perClass.positive, 120);
  assert.equal(stats.perClass.negative, 120);
  assert.equal(new Set(data.REVIEWS.map((d) => d.text)).size, 240);
  assert.equal(new Set(data.REVIEWS.map((d) => d.id)).size, 240);
  assert.deepEqual(stats.categories, {
    straightforward: 144, mixed: 40, negation: 28, sarcasm: 16, neutral: 12
  });
  assert.equal(stats.vocabularySize, 384);
  assert.equal(stats.totalTokens, 3354);
});

test('measured test metrics at alpha=1, seed=42 (exact, pinned)', () => {
  assert.equal(model.vocabSize, 383);
  assert.equal(model.totalTokens.positive, 1362);
  assert.equal(model.totalTokens.negative, 1320);
  assert.ok(close(model.priors.positive, 0.5));

  const e = core.evaluate(model, split.test);
  assert.deepEqual(e.confusion, { tp: 19, fp: 2, tn: 22, fn: 5 });
  assert.equal(e.correct, 41);
  assert.equal(e.total, 48);
  assert.ok(close(e.accuracy, 41 / 48));
  assert.ok(close(e.perClass.positive.precision, 19 / 21));
  assert.ok(close(e.perClass.positive.recall, 19 / 24));
  assert.ok(close(e.perClass.positive.f1, 0.8444444444444444));
  assert.ok(close(e.perClass.negative.precision, 22 / 27));
  assert.ok(close(e.perClass.negative.recall, 22 / 24));
  assert.ok(close(e.perClass.negative.f1, 0.8627450980392156));
  assert.ok(close(e.macro.f1, 0.85359477124183, 1e-9));
  assert.equal(e.baseline.majorityClass, 'positive'); // 96/96 tie
  assert.ok(close(e.baseline.accuracy, 0.5));
  assert.equal(e.failures.length, 7);
  assert.deepEqual(e.failures.map((f) => f.id),
    ['neg-060', 'neg-078', 'pos-013', 'pos-093', 'pos-073', 'pos-046', 'pos-016']);
});

test('alpha sweep: exact correct counts and sanity bounds', () => {
  const sweep = core.alphaSweep(split.train, split.test, core.ALPHAS);
  assert.deepEqual(sweep.map((r) => r.alpha), core.ALPHAS);
  assert.deepEqual(sweep.map((r) => r.correct),
    [46, 46, 46, 44, 42, 41, 38, 37]);
  for (const row of sweep) {
    assert.ok(row.accuracy > 0.5 && row.accuracy <= 1);
    assert.ok(row.macroF1 > 0 && row.macroF1 <= 1);
  }
  const best = sweep.reduce((a, b) => (b.accuracy > a.accuracy ? b : a));
  assert.equal(best.correct, 46); // alpha 0.01–0.1 tie at 95.8%
  assert.ok(best.alpha <= 0.1);
});
