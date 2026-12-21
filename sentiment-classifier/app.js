/*
 * Naive Bayes Sentiment Classifier — browser UI.
 * Renders exclusively via textContent / createElement (no innerHTML
 * with dynamic content), so review text a visitor types can never
 * inject markup. All logic lives in core.js (window.SentimentCore)
 * and data.js (window.SentimentData); this file only wires DOM to them.
 */
(function () {
  'use strict';

  var core = window.SentimentCore;
  var data = window.SentimentData;

  function el(id) { return document.getElementById(id); }
  function make(tag, className, text) {
    var node = document.createElement(tag);
    if (className) node.className = className;
    if (text != null) node.textContent = text;
    return node;
  }
  function clear(node) {
    while (node.firstChild) node.removeChild(node.firstChild);
  }
  function pct(x) { return (x * 100).toFixed(1) + '%'; }
  function num(x, digits) {
    return (x >= 0 ? '+' : '') + x.toFixed(digits != null ? digits : 3);
  }

  var sampleSelect = el('sample-select');
  var reviewInput = el('review-input');
  var alphaSlider = el('alpha-slider');
  var alphaValue = el('alpha-value');
  var predictionSummary = el('prediction-summary');
  var posteriorBars = el('posterior-bars');
  var explainSummary = el('explain-summary');
  var contribPosBody = el('contrib-pos-body');
  var contribNegBody = el('contrib-neg-body');
  var oovPanel = el('oov-panel');
  var datasetStats = el('dataset-stats');
  var indicativePosBody = el('indicative-pos-body');
  var indicativeNegBody = el('indicative-neg-body');
  var evalSummary = el('eval-summary');
  var confusionBody = el('confusion-body');
  var metricsBody = el('metrics-body');
  var baselineLine = el('baseline-line');
  var sweepBody = el('sweep-body');
  var evalFailures = el('eval-failures');

  /* Fixed split for the whole page: seed 42, stratified 80/20. */
  var split = core.splitDataset(data.REVIEWS, {
    seed: core.DEFAULT_SEED,
    testRatio: core.DEFAULT_TEST_RATIO
  });
  var stats = core.datasetStats(data.REVIEWS);
  var model = null;

  function currentAlpha() {
    return core.ALPHAS[Number(alphaSlider.value)];
  }

  /* ---------------- sample picker ---------------- */

  function buildSamplePicker() {
    var custom = make('option', null, '— write your own below —');
    custom.value = '';
    sampleSelect.appendChild(custom);
    data.SAMPLES.forEach(function (sample, i) {
      var opt = make('option', null, sample.name + ': ' + sample.text);
      opt.value = String(i);
      sampleSelect.appendChild(opt);
    });
  }

  sampleSelect.addEventListener('change', function () {
    if (sampleSelect.value === '') return;
    reviewInput.value = data.SAMPLES[Number(sampleSelect.value)].text;
    renderPrediction();
  });

  reviewInput.addEventListener('input', renderPrediction);

  alphaSlider.addEventListener('input', function () {
    retrain();
  });

  /* ---------------- prediction + explanation ---------------- */

  function barRow(label, value, muted) {
    var row = make('div', 'bar-row');
    row.appendChild(make('span', 'bar-label', label));
    var track = make('div', 'bar-track');
    var fill = make('div', 'bar-fill' + (muted ? ' muted-fill' : ''));
    fill.style.width = Math.max(0, Math.min(100, value * 100)).toFixed(1) + '%';
    track.appendChild(fill);
    row.appendChild(track);
    row.appendChild(make('span', 'bar-value', pct(value)));
    return row;
  }

  function contributionRows(tbody, rows, emptyText) {
    clear(tbody);
    if (!rows.length) {
      var tr = make('tr');
      var td = make('td', null, emptyText);
      td.colSpan = 5;
      tr.appendChild(td);
      tbody.appendChild(tr);
      return;
    }
    rows.forEach(function (c) {
      var tr = make('tr');
      tr.appendChild(make('td', 'piece-cell', c.word));
      tr.appendChild(make('td', null, String(c.count)));
      tr.appendChild(make('td', null, c.logProbPositive.toFixed(3)));
      tr.appendChild(make('td', null, c.logProbNegative.toFixed(3)));
      tr.appendChild(make('td', c.contribution >= 0 ? 'pass' : 'fail',
        num(c.contribution)));
      tbody.appendChild(tr);
    });
  }

  function renderPrediction() {
    if (!model) return;
    var result = core.predict(model, reviewInput.value);

    predictionSummary.textContent =
      'Predicted: ' + result.predicted + ' — posterior ' +
      pct(result.posterior[result.predicted]) +
      ' (log-odds ' + num(result.logOdds, 2) + ', α = ' + model.alpha + ').' +
      (result.tokens.length === 0
        ? ' No tokens yet, so this is the class prior alone.'
        : result.knownTokenCount === 0
          ? ' Every token is out-of-vocabulary, so this is the class prior alone.'
          : '');

    clear(posteriorBars);
    posteriorBars.appendChild(barRow('positive', result.posterior.positive,
      result.predicted !== 'positive'));
    posteriorBars.appendChild(barRow('negative', result.posterior.negative,
      result.predicted !== 'negative'));

    var known = result.contributions.filter(function (c) { return !c.oov; });
    var pushingPos = known.filter(function (c) { return c.contribution > 0; })
      .sort(function (a, b) { return b.contribution - a.contribution; })
      .slice(0, 8);
    var pushingNeg = known.filter(function (c) { return c.contribution < 0; })
      .sort(function (a, b) { return a.contribution - b.contribution; })
      .slice(0, 8);
    contributionRows(contribPosBody, pushingPos, 'No word pushes positive.');
    contributionRows(contribNegBody, pushingNeg, 'No word pushes negative.');

    var contributionSum = known.reduce(function (sum, c) {
      return sum + c.contribution;
    }, 0);
    explainSummary.textContent =
      'Prior log-odds ' + num(result.priorLogOdds, 3) +
      ' + Σ contributions ' + num(contributionSum, 3) +
      ' = log-odds ' + num(result.logOdds, 3) +
      ' · ' + result.tokens.length + ' tokens, ' +
      result.knownTokenCount + ' in vocabulary.';

    clear(oovPanel);
    if (result.oov.length) {
      oovPanel.appendChild(make('h3', null,
        'Out-of-vocabulary (ignored, contribution exactly 0)'));
      var chips = make('div', 'chips');
      result.oov.forEach(function (word) {
        var chip = make('span', 'chip oov-chip');
        chip.appendChild(make('span', 'piece', word));
        chip.appendChild(make('span', 'tid', 'OOV'));
        chips.appendChild(chip);
      });
      oovPanel.appendChild(chips);
    }
  }

  /* ---------------- dataset stats + indicative words ---------------- */

  function statCard(term, value, small) {
    var card = make('div', 'stat');
    card.appendChild(make('dt', null, term));
    var dd = make('dd', null, value);
    if (small) dd.appendChild(make('small', null, ' ' + small));
    card.appendChild(dd);
    return card;
  }

  function renderStats() {
    clear(datasetStats);
    datasetStats.appendChild(statCard('Reviews (synthetic)',
      String(stats.total), stats.perClass.positive + ' pos / ' +
      stats.perClass.negative + ' neg'));
    datasetStats.appendChild(statCard('Train / test',
      split.train.length + ' / ' + split.test.length,
      'seed ' + split.seed + ', stratified 80/20'));
    datasetStats.appendChild(statCard('Train vocabulary',
      String(model.vocabSize), 'words'));
    datasetStats.appendChild(statCard('Train tokens',
      String(model.totalTokens.positive + model.totalTokens.negative),
      model.totalTokens.positive + ' pos / ' +
      model.totalTokens.negative + ' neg'));
    datasetStats.appendChild(statCard('Avg review length',
      stats.avgTokensPerDoc.toFixed(1), 'tokens'));
    datasetStats.appendChild(statCard('Class priors',
      model.priors.positive.toFixed(2) + ' / ' +
      model.priors.negative.toFixed(2), 'pos / neg'));
    var cats = Object.keys(stats.categories).sort().map(function (name) {
      return name + ' ' + stats.categories[name];
    }).join(' · ');
    datasetStats.appendChild(statCard('Categories (both classes)',
      cats, ''));
  }

  function indicativeRows(tbody, rows) {
    clear(tbody);
    rows.forEach(function (w) {
      var tr = make('tr');
      tr.appendChild(make('td', 'piece-cell', w.word));
      tr.appendChild(make('td', w.logOdds >= 0 ? 'pass' : 'fail',
        num(w.logOdds, 2)));
      tr.appendChild(make('td', null, String(w.countPositive)));
      tr.appendChild(make('td', null, String(w.countNegative)));
      tbody.appendChild(tr);
    });
  }

  function renderIndicative() {
    var indicative = core.indicativeWords(model, 12);
    indicativeRows(indicativePosBody, indicative.positive);
    indicativeRows(indicativeNegBody, indicative.negative);
  }

  /* ---------------- evaluation ---------------- */

  function renderEvaluation() {
    var result = core.evaluate(model, split.test);
    var c = result.confusion;

    evalSummary.textContent =
      'Test accuracy ' + pct(result.accuracy) + ' (' + result.correct +
      ' / ' + result.total + ') at α = ' + model.alpha +
      ' · macro F1 ' + result.macro.f1.toFixed(3) +
      ' · ' + result.failures.length + ' failures shown below.' +
      ' Synthetic-data score — inflated vs real reviews.';

    clear(confusionBody);
    [
      ['True positive', c.tp, c.fn],
      ['True negative', c.fp, c.tn]
    ].forEach(function (row) {
      var tr = make('tr');
      var th = make('th', null, row[0]);
      th.scope = 'row';
      tr.appendChild(th);
      tr.appendChild(make('td', null, String(row[1])));
      tr.appendChild(make('td', null, String(row[2])));
      confusionBody.appendChild(tr);
    });

    clear(metricsBody);
    ['positive', 'negative'].forEach(function (label) {
      var m = result.perClass[label];
      var tr = make('tr');
      var th = make('th', null, label);
      th.scope = 'row';
      tr.appendChild(th);
      tr.appendChild(make('td', null, m.precision.toFixed(3)));
      tr.appendChild(make('td', null, m.recall.toFixed(3)));
      tr.appendChild(make('td', null, m.f1.toFixed(3)));
      tr.appendChild(make('td', null, String(m.support)));
      metricsBody.appendChild(tr);
    });
    var macroRow = make('tr');
    var macroTh = make('th', null, 'macro average');
    macroTh.scope = 'row';
    macroRow.appendChild(macroTh);
    macroRow.appendChild(make('td', null, result.macro.precision.toFixed(3)));
    macroRow.appendChild(make('td', null, result.macro.recall.toFixed(3)));
    macroRow.appendChild(make('td', null, result.macro.f1.toFixed(3)));
    macroRow.appendChild(make('td', null, String(result.total)));
    metricsBody.appendChild(macroRow);

    baselineLine.textContent =
      'Majority-class baseline (always predict "' +
      result.baseline.majorityClass + '", the training majority; ties go to ' +
      'positive): ' + pct(result.baseline.accuracy) + ' (' +
      result.baseline.correct + ' / ' + result.total + '). The model must ' +
      'beat this to have learned anything at all.';

    clear(sweepBody);
    core.alphaSweep(split.train, split.test, core.ALPHAS).forEach(function (row) {
      var tr = make('tr', row.alpha === model.alpha ? 'current-row' : null);
      var th = make('th', null, String(row.alpha) +
        (row.alpha === model.alpha ? ' (current)' : ''));
      th.scope = 'row';
      tr.appendChild(th);
      tr.appendChild(make('td', null, row.correct + ' / ' + row.total));
      tr.appendChild(make('td', null, pct(row.accuracy)));
      tr.appendChild(make('td', null, row.macroF1.toFixed(3)));
      sweepBody.appendChild(tr);
    });

    clear(evalFailures);
    if (!result.failures.length) {
      evalFailures.appendChild(make('p', 'status',
        'No failures at this α on the synthetic test set — which says more ' +
        'about the templates than about the model.'));
      return;
    }
    var list = make('ul', 'failure-list');
    result.failures.forEach(function (f) {
      var item = make('li');
      item.appendChild(make('strong', null,
        'true ' + f.trueLabel + ' → predicted ' + f.predicted +
        ' (' + pct(f.posterior[f.predicted]) + ')'));
      item.appendChild(document.createTextNode(
        ' [' + (f.category || 'uncategorised') + '] “' + f.text + '”'));
      list.appendChild(item);
    });
    evalFailures.appendChild(list);
  }

  /* ---------------- wiring ---------------- */

  function retrain() {
    alphaValue.textContent = String(currentAlpha());
    model = core.train(split.train, currentAlpha());
    renderStats();
    renderIndicative();
    renderPrediction();
    renderEvaluation();
  }

  buildSamplePicker();
  reviewInput.value = data.SAMPLES[4].text; /* the mixed sample */
  sampleSelect.value = '4';
  retrain();
})();
