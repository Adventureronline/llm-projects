/*
 * BPE Tokenizer From Scratch — browser UI.
 * All rendering uses DOM nodes and textContent; user-pasted text is
 * never inserted as HTML markup. No libraries, no network calls.
 */
(function () {
  'use strict';

  var core = window.BPECore;
  var data = window.BPEData;

  var MAX_CHIPS = 400;

  var slider = document.getElementById('merges-slider');
  var mergesValue = document.getElementById('merges-value');
  var trainStatus = document.getElementById('train-status');
  var trainStats = document.getElementById('train-stats');
  var corpusNote = document.getElementById('corpus-note');
  var growthBars = document.getElementById('growth-bars');
  var mergeTableBody = document.querySelector('#merge-table tbody');
  var mergeNote = document.getElementById('merge-note');
  var presetRow = document.getElementById('preset-row');
  var playInput = document.getElementById('play-input');
  var playStats = document.getElementById('play-stats');
  var tokenChips = document.getElementById('token-chips');
  var chipsNote = document.getElementById('chips-note');
  var decodedOut = document.getElementById('decoded-out');
  var roundtripStatus = document.getElementById('roundtrip-status');
  var heldoutText = document.getElementById('heldout-text');
  var compareTableBody = document.querySelector('#compare-table tbody');
  var compareBars = document.getElementById('compare-bars');
  var checksSummary = document.getElementById('checks-summary');
  var checksTableBody = document.querySelector('#checks-table tbody');

  var currentModel = null;
  var currentTrain = null;

  function el(tag, className, text) {
    var node = document.createElement(tag);
    if (className) node.className = className;
    if (text != null) node.textContent = text;
    return node;
  }

  function fmtInt(n) { return n.toLocaleString('en-US'); }
  function fmt(n, digits) { return n.toFixed(digits == null ? 2 : digits); }

  function renderStats(container, items) {
    container.textContent = '';
    items.forEach(function (item) {
      var box = el('div', 'stat');
      box.appendChild(el('dt', null, item.label));
      var dd = el('dd', null, item.value);
      if (item.small) dd.appendChild(el('small', null, ' ' + item.small));
      box.appendChild(dd);
      container.appendChild(box);
    });
  }

  function barRow(label, fraction, valueText, muted) {
    var row = el('div', 'bar-row');
    row.appendChild(el('span', 'bar-label', label));
    var track = el('div', 'bar-track');
    var fill = el('div', muted ? 'bar-fill muted-fill' : 'bar-fill');
    fill.style.width = Math.max(0.5, Math.min(100, fraction * 100)) + '%';
    track.appendChild(fill);
    row.appendChild(track);
    row.appendChild(el('span', 'bar-value', valueText));
    return row;
  }

  /* ---------- Training ---------- */

  function renderGrowth(trainResult) {
    growthBars.textContent = '';
    var history = trainResult.history;
    var maxTokens = trainResult.corpusTokensBefore || 1;
    growthBars.appendChild(barRow('0 merges', 1,
      'vocab 256 · corpus ' + fmtInt(maxTokens) + ' tokens', true));
    history.forEach(function (h) {
      var n = h.rank + 1;
      if (n % 50 === 0 || n === history.length) {
        if (n % 50 !== 0 && history.length % 50 === 0) return;
        growthBars.appendChild(barRow(n + ' merges',
          h.corpusTokens / maxTokens,
          'vocab ' + fmtInt(h.vocabSize) + ' · corpus ' +
            fmtInt(h.corpusTokens) + ' tokens'));
      }
    });
  }

  function renderMerges(trainResult) {
    mergeTableBody.textContent = '';
    var model = trainResult.model;
    model.merges.forEach(function (m) {
      var tr = document.createElement('tr');
      tr.appendChild(el('td', null, String(m.rank)));
      tr.appendChild(el('td', 'piece-cell',
        core.readablePiece(m.pair[0], model) + ' + ' +
        core.readablePiece(m.pair[1], model)));
      tr.appendChild(el('td', 'piece-cell', core.readablePiece(m.newId, model)));
      tr.appendChild(el('td', null, String(m.newId)));
      tr.appendChild(el('td', null, fmtInt(m.count)));
      tr.appendChild(el('td', null, fmtInt(m.corpusTokensAfter)));
      mergeTableBody.appendChild(tr);
    });
    mergeNote.textContent = model.merges.length === 0
      ? 'No merges learned yet — this is the pure byte tokenizer (256 tokens). ' +
        'Move the slider to start merging.'
      : 'Showing all ' + fmtInt(model.merges.length) + ' merges. First learned: "' +
        core.readablePiece(model.merges[0].newId, model) + '" (' +
        fmtInt(model.merges[0].count) + ' occurrences); most recent: "' +
        core.readablePiece(model.merges[model.merges.length - 1].newId, model) +
        '" (' + fmtInt(model.merges[model.merges.length - 1].count) + ').';
  }

  function trainAndRender() {
    var requested = parseInt(slider.value, 10);
    mergesValue.textContent = String(requested);
    var start = performance.now();
    var result = core.train(data.CORPUS, requested);
    var elapsed = performance.now() - start;
    currentTrain = result;
    currentModel = result.model;

    var corpusStats = core.analyze(data.CORPUS, currentModel);
    renderStats(trainStats, [
      { label: 'Vocab size', value: fmtInt(currentModel.vocabSize),
        small: '= 256 + ' + fmtInt(result.actualMerges) + ' merges' },
      { label: 'Corpus tokens', value: fmtInt(result.corpusTokensAfter),
        small: 'from ' + fmtInt(result.corpusTokensBefore) + ' bytes' },
      { label: 'Corpus chars / token', value: fmt(corpusStats.charsPerToken) },
      { label: 'Corpus fertility', value: fmt(corpusStats.fertility),
        small: 'tokens/word (flattering: see below)' },
      { label: 'Training time', value: fmt(elapsed, 0) + ' ms',
        small: 'naive recount, this browser' }
    ]);
    trainStatus.textContent =
      'Trained ' + fmtInt(result.actualMerges) + ' merges on ' +
      fmtInt(result.corpusBytes) + ' corpus bytes in ' + fmt(elapsed, 0) +
      ' ms. Vocab ' + fmtInt(currentModel.vocabSize) + ' tokens; corpus now ' +
      fmtInt(result.corpusTokensAfter) + ' tokens (' +
      fmt(corpusStats.charsPerToken) + ' chars/token on its own training text).';
    corpusNote.textContent = 'Corpus: ' + data.CORPUS_DESCRIPTION +
      ' Corpus fertility is measured on the training text itself, so it ' +
      'flatters the tokenizer; the held-out comparison below is the honest number.';

    renderGrowth(result);
    renderMerges(result);
    renderPlayground();
    renderChecks();
  }

  var trainTimer = null;
  slider.addEventListener('input', function () {
    mergesValue.textContent = slider.value;
    trainStatus.textContent = 'Training…';
    window.clearTimeout(trainTimer);
    trainTimer = window.setTimeout(trainAndRender, 120);
  });

  /* ---------- Playground ---------- */

  function renderPlayground() {
    if (!currentModel) return;
    var text = playInput.value;
    var stats = core.analyze(text, currentModel);
    var decoded = core.decode(stats.ids, currentModel);
    var exact = decoded === text;

    renderStats(playStats, [
      { label: 'Tokens', value: fmtInt(stats.tokens) },
      { label: 'Characters', value: fmtInt(stats.chars),
        small: 'code points' },
      { label: 'Words', value: fmtInt(stats.words) },
      { label: 'Fertility', value: fmt(stats.fertility),
        small: 'tokens/word' },
      { label: 'Chars / token', value: fmt(stats.charsPerToken) },
      { label: 'Vs char baseline', value: fmt(stats.charSavingsPct, 1) + '%',
        small: 'fewer tokens than 1/char (' + fmtInt(stats.charBaselineTokens) + ')' },
      { label: 'Vs word baseline', value: fmt(stats.tokensVsWords) + '×',
        small: 'tokens per word-baseline token (' + fmtInt(stats.wordBaselineTokens) + ')' }
    ]);

    tokenChips.textContent = '';
    var shown = stats.ids.slice(0, MAX_CHIPS);
    shown.forEach(function (id) {
      var chip = el('span', id >= 256 ? 'chip merged' : 'chip');
      chip.appendChild(el('span', 'piece', core.readablePiece(id, currentModel)));
      chip.appendChild(el('span', 'tid', 'id ' + id));
      tokenChips.appendChild(chip);
    });
    chipsNote.textContent = stats.tokens === 0
      ? 'No tokens — the input is empty. Byte-level BPE still round-trips it exactly.'
      : 'Showing ' + fmtInt(shown.length) + ' of ' + fmtInt(stats.tokens) +
        ' tokens. Outlined chips are learned merges (id ≥ 256); plain chips ' +
        'are single bytes. ␣ = space, ⏎ = newline, ⇥ = tab, \\xNN = raw byte.';

    decodedOut.textContent = decoded;
    roundtripStatus.textContent = '';
    var mark = el('span', exact ? 'roundtrip-ok' : 'roundtrip-bad',
      exact ? '✓ Exact round-trip: ' : '✗ Round-trip FAILED: ');
    roundtripStatus.appendChild(mark);
    roundtripStatus.appendChild(document.createTextNode(
      exact
        ? 'decode(encode(text)) is character-for-character identical to your input (' +
          fmtInt(stats.tokens) + ' tokens, ' + fmtInt(stats.bytes) + ' UTF-8 bytes).'
        : 'decoded text differs from the input. This should be impossible for ' +
          'byte-level BPE — if you see this, it is a bug, and the checks panel below should show it too.'));
  }

  playInput.addEventListener('input', function () {
    presetRow.querySelectorAll('button').forEach(function (b) {
      b.setAttribute('aria-pressed', 'false');
    });
    renderPlayground();
  });

  data.PLAYGROUND_SAMPLES.forEach(function (sample) {
    var btn = el('button', null, sample.label);
    btn.type = 'button';
    btn.setAttribute('aria-pressed', 'false');
    btn.addEventListener('click', function () {
      presetRow.querySelectorAll('button').forEach(function (b) {
        b.setAttribute('aria-pressed', 'false');
      });
      btn.setAttribute('aria-pressed', 'true');
      playInput.value = sample.text;
      renderPlayground();
    });
    presetRow.appendChild(btn);
  });

  /* ---------- Held-out comparison (computed once) ---------- */

  function renderCompare() {
    heldoutText.textContent = data.HELD_OUT_SAMPLE;
    var rows = core.compareMerges(
      data.CORPUS, data.HELD_OUT_SAMPLE, [0, 50, 100, 200, 400, 500]);
    compareTableBody.textContent = '';
    compareBars.textContent = '';
    var maxTokens = rows.length ? rows[0].tokens : 1;
    rows.forEach(function (row) {
      var tr = document.createElement('tr');
      tr.appendChild(el('td', null, fmtInt(row.actualMerges)));
      tr.appendChild(el('td', null, fmtInt(row.vocabSize)));
      tr.appendChild(el('td', null, fmtInt(row.tokens)));
      tr.appendChild(el('td', null, fmt(row.charsPerToken)));
      tr.appendChild(el('td', null, fmt(row.fertility)));
      compareTableBody.appendChild(tr);
      compareBars.appendChild(barRow(row.actualMerges + ' merges',
        row.tokens / maxTokens,
        fmtInt(row.tokens) + ' tokens · ' + fmt(row.charsPerToken) + ' chars/token',
        row.actualMerges === 0));
    });
  }

  /* ---------- Labelled checks ---------- */

  function renderChecks() {
    var checks = core.runChecks(currentModel);
    checksTableBody.textContent = '';
    checks.results.forEach(function (r) {
      var tr = document.createElement('tr');
      var labelCell = el('td', null, r.label);
      labelCell.style.textAlign = 'left';
      tr.appendChild(labelCell);
      tr.appendChild(el('td', null, r.expected));
      tr.appendChild(el('td', null, r.actual));
      tr.appendChild(el('td', r.pass ? 'pass' : 'fail', r.pass ? '✓ pass' : '✗ FAIL'));
      checksTableBody.appendChild(tr);
    });
    var failures = checks.results.filter(function (r) { return !r.pass; });
    checksSummary.textContent =
      checks.passed + ' / ' + checks.total + ' checks pass under the current ' +
      fmtInt(currentModel.merges.length) + '-merge model.' +
      (failures.length
        ? ' Failing: ' + failures.map(function (r) { return r.label; }).join('; ') + '.'
        : ' No failures.');
  }

  /* ---------- Init ---------- */

  playInput.value = data.PLAYGROUND_SAMPLES[0].text;
  var firstPreset = presetRow.querySelector('button');
  if (firstPreset) firstPreset.setAttribute('aria-pressed', 'true');
  renderCompare();
  trainAndRender();
})();
