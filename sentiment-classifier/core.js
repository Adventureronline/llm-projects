/*
 * Naive Bayes Sentiment Classifier — core logic.
 * UMD module: works in the browser (window.SentimentCore) and in Node
 * (module.exports), so the exact code the page runs is the code the
 * tests exercise. No dependencies, no network calls, no API keys.
 *
 * Multinomial Naive Bayes implemented from scratch:
 *   - tokenizer (lowercase word tokens, "n't" expanded to "not")
 *   - vocabulary + per-class word counts + class priors from training
 *   - Laplace (add-alpha) smoothing: P(w|c) = (count(w,c) + alpha) /
 *     (totalTokens(c) + alpha * |V|)
 *   - log-space scoring: log P(c) + sum over tokens of log P(w|c)
 *   - softmax over the two class log-scores for the posterior
 *   - per-word explanation: contribution(w) =
 *     count(w) * (log P(w|positive) - log P(w|negative)), and
 *     prior log-odds + sum of contributions = total log-odds exactly.
 *   - seeded (mulberry32) stratified train/test split, evaluation
 *     metrics (confusion matrix, precision/recall/F1, macro averages,
 *     majority-class baseline), and an alpha sweep.
 *
 * HONEST LABEL: the bundled dataset (data.js) is synthetic and
 * template-generated, not real reviews. Accuracy measured on it is
 * inflated relative to real-world sentiment analysis and must not be
 * quoted as real-world performance. The model is a unigram bag of
 * words: it assumes words are independent given the class and is
 * blind to word order, negation scope, and sarcasm.
 */
(function (global, factory) {
  'use strict';
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    global.SentimentCore = factory();
  }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var CLASSES = ['negative', 'positive'];
  var DEFAULT_ALPHA = 1;
  var DEFAULT_SEED = 42;
  var DEFAULT_TEST_RATIO = 0.2;
  var ALPHAS = [0.01, 0.05, 0.1, 0.25, 0.5, 1, 1.5, 2];

  /* ---------------------------------------------------------------- */
  /* Tokenizer                                                         */
  /* ---------------------------------------------------------------- */

  /*
   * Lowercase, expand "n't" to " not" (so "isn't good" keeps an explicit
   * negation token — though a unigram model still cannot scope it),
   * then take runs of letters/digits as tokens. Punctuation, emoji and
   * apostrophes are dropped. No stemming, no stopword removal: every
   * token counts, which is the classic multinomial NB setup.
   */
  function tokenize(text) {
    if (text == null) return [];
    var s = String(text).toLowerCase().replace(/n['’]t\b/g, ' not');
    return s.match(/[a-z0-9]+/g) || [];
  }

  /* ---------------------------------------------------------------- */
  /* Seeded RNG + stratified split                                     */
  /* ---------------------------------------------------------------- */

  /* mulberry32: small deterministic PRNG, same sequence everywhere. */
  function mulberry32(seed) {
    var a = seed >>> 0;
    return function () {
      a = (a + 0x6D2B79F5) >>> 0;
      var t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  /* Fisher–Yates shuffle of a copy; input array is not mutated. */
  function shuffle(items, rng) {
    var out = items.slice();
    for (var i = out.length - 1; i > 0; i--) {
      var j = Math.floor(rng() * (i + 1));
      var tmp = out[i]; out[i] = out[j]; out[j] = tmp;
    }
    return out;
  }

  /*
   * Stratified split: each class is shuffled separately with the seeded
   * RNG and split at the same ratio, so train/test keep the dataset's
   * class balance exactly (120/120 -> 96/96 train, 24/24 test at 80/20).
   * Deterministic for a given seed; train and test are disjoint and
   * together cover the input.
   */
  function splitDataset(docs, options) {
    var opts = options || {};
    var seed = opts.seed != null ? opts.seed : DEFAULT_SEED;
    var testRatio = opts.testRatio != null ? opts.testRatio : DEFAULT_TEST_RATIO;
    if (!(testRatio > 0 && testRatio < 1)) {
      throw new RangeError('testRatio must be between 0 and 1, got ' + testRatio);
    }
    var rng = mulberry32(seed);
    var train = [];
    var test = [];
    CLASSES.forEach(function (label) {
      var ofClass = docs.filter(function (d) { return d.label === label; });
      var shuffled = shuffle(ofClass, rng);
      var nTest = Math.round(shuffled.length * testRatio);
      test = test.concat(shuffled.slice(0, nTest));
      train = train.concat(shuffled.slice(nTest));
    });
    return { train: train, test: test, seed: seed, testRatio: testRatio };
  }

  /* ---------------------------------------------------------------- */
  /* Training                                                          */
  /* ---------------------------------------------------------------- */

  /*
   * Train multinomial NB. docs: [{text, label}] with label in CLASSES.
   * alpha > 0 is the Laplace smoothing strength. The model stores raw
   * counts (not precomputed probabilities) so every probability the UI
   * shows can be traced back to a count.
   */
  function train(docs, alpha) {
    var a = alpha != null ? alpha : DEFAULT_ALPHA;
    if (!(typeof a === 'number' && isFinite(a) && a > 0)) {
      throw new RangeError('alpha must be a positive number, got ' + alpha);
    }
    var counts = { negative: {}, positive: {} };
    var totalTokens = { negative: 0, positive: 0 };
    var docCounts = { negative: 0, positive: 0 };
    var vocabSet = {};

    docs.forEach(function (doc) {
      if (CLASSES.indexOf(doc.label) === -1) {
        throw new Error('Unknown label: ' + doc.label);
      }
      docCounts[doc.label]++;
      tokenize(doc.text).forEach(function (tok) {
        vocabSet[tok] = true;
        counts[doc.label][tok] = (counts[doc.label][tok] || 0) + 1;
        totalTokens[doc.label]++;
      });
    });
    CLASSES.forEach(function (label) {
      if (docCounts[label] === 0) {
        throw new Error('Training set has no "' + label + '" documents');
      }
    });

    var totalDocs = docCounts.negative + docCounts.positive;
    var priors = {
      negative: docCounts.negative / totalDocs,
      positive: docCounts.positive / totalDocs
    };
    return {
      alpha: a,
      classes: CLASSES.slice(),
      vocabulary: Object.keys(vocabSet).sort(),
      vocabSize: Object.keys(vocabSet).length,
      counts: counts,
      totalTokens: totalTokens,
      docCounts: docCounts,
      totalDocs: totalDocs,
      priors: priors,
      logPriors: {
        negative: Math.log(priors.negative),
        positive: Math.log(priors.positive)
      }
    };
  }

  function inVocabulary(model, word) {
    return model.counts.negative[word] != null ||
           model.counts.positive[word] != null;
  }

  /*
   * Smoothed log P(word | label). For a word in the vocabulary but never
   * seen in this class the count is 0 and smoothing gives it
   * alpha / (totalTokens + alpha*|V|) — small but finite, which is the
   * whole point of Laplace smoothing. Out-of-vocabulary words are not
   * scored by predict() at all (flagged instead); this function still
   * returns the smoothed value for completeness.
   */
  function wordLogProb(model, word, label) {
    var count = model.counts[label][word] || 0;
    var denom = model.totalTokens[label] + model.alpha * model.vocabSize;
    return Math.log((count + model.alpha) / denom);
  }

  /* ---------------------------------------------------------------- */
  /* Prediction + explanation                                          */
  /* ---------------------------------------------------------------- */

  /*
   * Predict one text. Returns the predicted label, softmax posterior,
   * per-class log-scores, and a per-word contribution breakdown.
   * Contribution(w) = count(w) * (log P(w|positive) - log P(w|negative))
   * for in-vocabulary words; OOV words contribute exactly 0 and are
   * flagged. Identity (pinned by tests):
   *   priorLogOdds + sum(contributions) = logOdds
   *   logOdds = logScore(positive) - logScore(negative)
   * Empty / all-OOV text is scored on the priors alone.
   */
  function predict(model, text) {
    var tokens = tokenize(text);
    var tokenCounts = {};
    tokens.forEach(function (tok) {
      tokenCounts[tok] = (tokenCounts[tok] || 0) + 1;
    });

    var logScores = {
      negative: model.logPriors.negative,
      positive: model.logPriors.positive
    };
    var contributions = [];
    var oov = [];

    Object.keys(tokenCounts).forEach(function (word) {
      var count = tokenCounts[word];
      if (!inVocabulary(model, word)) {
        oov.push(word);
        contributions.push({
          word: word, count: count, oov: true,
          logProbPositive: null, logProbNegative: null, contribution: 0
        });
        return;
      }
      var lpPos = wordLogProb(model, word, 'positive');
      var lpNeg = wordLogProb(model, word, 'negative');
      logScores.positive += count * lpPos;
      logScores.negative += count * lpNeg;
      contributions.push({
        word: word, count: count, oov: false,
        logProbPositive: lpPos, logProbNegative: lpNeg,
        contribution: count * (lpPos - lpNeg)
      });
    });

    contributions.sort(function (x, y) {
      return Math.abs(y.contribution) - Math.abs(x.contribution);
    });
    oov.sort();

    /* Softmax with max-subtraction for numerical stability. */
    var maxLog = Math.max(logScores.positive, logScores.negative);
    var expPos = Math.exp(logScores.positive - maxLog);
    var expNeg = Math.exp(logScores.negative - maxLog);
    var posterior = {
      positive: expPos / (expPos + expNeg),
      negative: expNeg / (expPos + expNeg)
    };

    return {
      text: text == null ? '' : String(text),
      tokens: tokens,
      predicted: logScores.positive >= logScores.negative
        ? 'positive' : 'negative',
      posterior: posterior,
      logScores: logScores,
      logOdds: logScores.positive - logScores.negative,
      priorLogOdds: model.logPriors.positive - model.logPriors.negative,
      contributions: contributions,
      oov: oov,
      knownTokenCount: tokens.length -
        oov.reduce(function (sum, w) { return sum + tokenCounts[w]; }, 0)
    };
  }

  /*
   * Most indicative words per class by log-odds
   * log P(w|positive) - log P(w|negative), with raw counts so a word
   * that is "indicative" only because it appeared once is visible as
   * such. Ties break alphabetically for determinism.
   */
  function indicativeWords(model, n) {
    var limit = n != null ? n : 12;
    var rows = model.vocabulary.map(function (word) {
      return {
        word: word,
        logOdds: wordLogProb(model, word, 'positive') -
                 wordLogProb(model, word, 'negative'),
        countPositive: model.counts.positive[word] || 0,
        countNegative: model.counts.negative[word] || 0
      };
    });
    function byLogOddsDesc(x, y) {
      if (y.logOdds !== x.logOdds) return y.logOdds - x.logOdds;
      return x.word < y.word ? -1 : 1;
    }
    var sorted = rows.slice().sort(byLogOddsDesc);
    return {
      positive: sorted.slice(0, limit),
      negative: sorted.slice(-limit).reverse()
    };
  }

  /* ---------------------------------------------------------------- */
  /* Evaluation                                                        */
  /* ---------------------------------------------------------------- */

  /*
   * Precision / recall / F1 from a confusion matrix with "positive" as
   * the positive class: {tp, fp, tn, fn}. Per-class figures treat each
   * class in turn as the positive one; macro is the unweighted mean.
   * Zero denominators yield 0 (standard convention), never NaN.
   */
  function metricsFromConfusion(c) {
    function prf(tp, fp, fn) {
      var precision = tp + fp > 0 ? tp / (tp + fp) : 0;
      var recall = tp + fn > 0 ? tp / (tp + fn) : 0;
      var f1 = precision + recall > 0
        ? 2 * precision * recall / (precision + recall) : 0;
      return { precision: precision, recall: recall, f1: f1 };
    }
    var total = c.tp + c.fp + c.tn + c.fn;
    var pos = prf(c.tp, c.fp, c.fn);
    var neg = prf(c.tn, c.fn, c.fp);
    pos.support = c.tp + c.fn;
    neg.support = c.tn + c.fp;
    return {
      total: total,
      accuracy: total > 0 ? (c.tp + c.tn) / total : 0,
      perClass: { positive: pos, negative: neg },
      macro: {
        precision: (pos.precision + neg.precision) / 2,
        recall: (pos.recall + neg.recall) / 2,
        f1: (pos.f1 + neg.f1) / 2
      }
    };
  }

  /*
   * Evaluate a trained model on labelled docs. Also computes the
   * majority-class baseline: always predict the training majority class
   * (ties go to "positive", matching predict's tie-break) and score
   * that on the same test set. Failures are returned in full — text,
   * true/predicted label, posterior — never hidden.
   */
  function evaluate(model, docs) {
    var confusion = { tp: 0, fp: 0, tn: 0, fn: 0 };
    var failures = [];
    var predictions = docs.map(function (doc) {
      var result = predict(model, doc.text);
      var correct = result.predicted === doc.label;
      if (doc.label === 'positive' && result.predicted === 'positive') confusion.tp++;
      else if (doc.label === 'negative' && result.predicted === 'positive') confusion.fp++;
      else if (doc.label === 'negative' && result.predicted === 'negative') confusion.tn++;
      else confusion.fn++;
      var row = {
        id: doc.id || null,
        text: doc.text,
        category: doc.category || null,
        trueLabel: doc.label,
        predicted: result.predicted,
        posterior: result.posterior,
        correct: correct
      };
      if (!correct) failures.push(row);
      return row;
    });

    var majority = model.docCounts.positive >= model.docCounts.negative
      ? 'positive' : 'negative';
    var baselineCorrect = docs.filter(function (d) {
      return d.label === majority;
    }).length;

    var metrics = metricsFromConfusion(confusion);
    return {
      confusion: confusion,
      accuracy: metrics.accuracy,
      perClass: metrics.perClass,
      macro: metrics.macro,
      total: docs.length,
      correct: confusion.tp + confusion.tn,
      baseline: {
        majorityClass: majority,
        accuracy: docs.length ? baselineCorrect / docs.length : 0,
        correct: baselineCorrect
      },
      failures: failures,
      predictions: predictions
    };
  }

  /* Retrain at each alpha on the same train split; score the same test. */
  function alphaSweep(trainDocs, testDocs, alphas) {
    return (alphas || ALPHAS).map(function (alpha) {
      var model = train(trainDocs, alpha);
      var result = evaluate(model, testDocs);
      return {
        alpha: alpha,
        accuracy: result.accuracy,
        correct: result.correct,
        total: result.total,
        macroF1: result.macro.f1
      };
    });
  }

  /* ---------------------------------------------------------------- */
  /* Dataset statistics                                                */
  /* ---------------------------------------------------------------- */

  function datasetStats(docs) {
    var perClass = { negative: 0, positive: 0 };
    var tokenTotal = 0;
    var vocab = {};
    var categories = {};
    docs.forEach(function (doc) {
      perClass[doc.label]++;
      if (doc.category) categories[doc.category] = (categories[doc.category] || 0) + 1;
      var tokens = tokenize(doc.text);
      tokenTotal += tokens.length;
      tokens.forEach(function (tok) { vocab[tok] = true; });
    });
    return {
      total: docs.length,
      perClass: perClass,
      vocabularySize: Object.keys(vocab).length,
      totalTokens: tokenTotal,
      avgTokensPerDoc: docs.length ? tokenTotal / docs.length : 0,
      categories: categories
    };
  }

  return {
    CLASSES: CLASSES.slice(),
    DEFAULT_ALPHA: DEFAULT_ALPHA,
    DEFAULT_SEED: DEFAULT_SEED,
    DEFAULT_TEST_RATIO: DEFAULT_TEST_RATIO,
    ALPHAS: ALPHAS.slice(),
    tokenize: tokenize,
    mulberry32: mulberry32,
    shuffle: shuffle,
    splitDataset: splitDataset,
    train: train,
    inVocabulary: inVocabulary,
    wordLogProb: wordLogProb,
    predict: predict,
    indicativeWords: indicativeWords,
    metricsFromConfusion: metricsFromConfusion,
    evaluate: evaluate,
    alphaSweep: alphaSweep,
    datasetStats: datasetStats
  };
});
