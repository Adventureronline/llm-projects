/* Cited-QA Document Intelligence — browser UI.
 * All rendering uses textContent / DOM nodes, never innerHTML with
 * user or corpus text. No network calls. */
(function () {
  'use strict';

  var core = window.CitedQA;
  var corpus = window.CitedQACorpus;
  var chunks = core.chunkDocuments(corpus.DOCUMENTS);
  var index = core.buildIndex(chunks);

  function el(tag, className, text) {
    var node = document.createElement(tag);
    if (className) node.className = className;
    if (text != null) node.textContent = text;
    return node;
  }

  function pct(value) { return (value * 100).toFixed(1) + '%'; }

  /* Corpus stats in the hero. */
  var totalWords = corpus.DOCUMENTS.reduce(function (sum, d) {
    return sum + core.wordCount(d.text);
  }, 0);
  document.getElementById('corpus-stats').textContent =
    corpus.DOCUMENTS.length + ' documents · ' + chunks.length + ' chunks · ' +
    totalWords.toLocaleString('en-US') + ' words · ' +
    index.vocabularySize.toLocaleString('en-US') + ' indexed terms — all computed in your browser.';

  /* Highlighted text built from core segments (safe by construction). */
  function highlighted(text, query) {
    var fragment = document.createDocumentFragment();
    core.highlightSegments(text, query).forEach(function (segment) {
      if (segment.match) fragment.appendChild(el('mark', null, segment.text));
      else fragment.appendChild(document.createTextNode(segment.text));
    });
    return fragment;
  }

  function chunkAnchorId(chunkId) {
    return 'chunk-' + chunkId.replace(/[^a-z0-9]+/gi, '-');
  }

  var form = document.getElementById('ask-form');
  var questionInput = document.getElementById('question');
  var topK = document.getElementById('top-k');
  var resultsBox = document.getElementById('results');
  var answerBox = document.getElementById('answer');
  var abstentionBox = document.getElementById('abstention');
  var chunksList = document.getElementById('chunks');

  function ask(question) {
    var q = String(question || '').trim();
    if (!q) return;
    questionInput.value = q;
    var answer = core.extractAnswer(index, q, { k: parseInt(topK.value, 10) || 5 });

    answerBox.textContent = '';
    answer.answerSentences.forEach(function (sentence) {
      var card = el('div', 'answer-sentence');
      var quote = el('blockquote');
      quote.appendChild(document.createTextNode('“'));
      quote.appendChild(highlighted(sentence.text, q));
      quote.appendChild(document.createTextNode('”'));
      card.appendChild(quote);
      var cite = el('a', 'citation',
        '[' + sentence.citation.title + ', chunk ' + sentence.citation.chunkIndex + ']');
      cite.href = '#' + chunkAnchorId(sentence.citation.chunkId);
      card.appendChild(cite);
      answerBox.appendChild(card);
    });
    abstentionBox.hidden = !answer.abstained;

    chunksList.textContent = '';
    answer.results.forEach(function (result, i) {
      var item = el('li');
      item.id = chunkAnchorId(result.chunk.id);
      var head = el('div', 'chunk-head');
      head.appendChild(el('span', 'chunk-title',
        (i + 1) + '. ' + result.chunk.title + ' — chunk ' + result.chunk.index));
      head.appendChild(el('span', 'score', 'BM25 ' + result.score.toFixed(2)));
      item.appendChild(head);
      item.appendChild(el('p', 'chunk-meta',
        'Matched terms: ' + result.matchedTerms.join(', ') +
        ' · ' + result.chunk.wordCount + ' words · chars ' +
        result.chunk.start + '–' + result.chunk.end + ' of the source document'));
      var text = el('p', 'chunk-text');
      text.appendChild(highlighted(result.chunk.text, q));
      item.appendChild(text);
      chunksList.appendChild(item);
    });
    if (!answer.results.length) {
      chunksList.appendChild(el('li', 'muted', 'No chunks matched the question terms.'));
    }

    resultsBox.hidden = false;
  }

  form.addEventListener('submit', function (event) {
    event.preventDefault();
    ask(questionInput.value);
  });

  var sampleBox = document.getElementById('sample-buttons');
  corpus.SAMPLE_QUESTIONS.forEach(function (sample) {
    var button = el('button', 'btn', sample);
    button.type = 'button';
    button.addEventListener('click', function () { ask(sample); });
    sampleBox.appendChild(button);
  });

  /* Live evaluation panel. */
  var evaluation = core.evaluate(index, corpus.LABELED_QUESTIONS, 5);
  document.getElementById('eval-count').textContent = String(evaluation.questionCount);

  var metricsBox = document.getElementById('metrics');
  [
    [pct(evaluation.precision), 'Precision (doc-level)'],
    [pct(evaluation.recall), 'Recall'],
    [evaluation.mrr.toFixed(2), 'MRR'],
    [pct(evaluation.spanHitRate), 'Answer-span hit rate']
  ].forEach(function (pair) {
    var metric = el('div', 'metric');
    metric.appendChild(el('span', 'value', pair[0]));
    metric.appendChild(el('span', 'name', pair[1]));
    metricsBox.appendChild(metric);
  });

  var failuresList = document.getElementById('failures');
  if (!evaluation.failures.length) {
    failuresList.appendChild(el('li', null, 'No failures on the labeled set.'));
  }
  evaluation.failures.forEach(function (failure) {
    var item = el('li');
    item.appendChild(el('span', 'q', '“' + failure.question + '”'));
    item.appendChild(document.createTextNode(
      ' — recall ' + pct(failure.recall) + ', precision ' + pct(failure.precision) +
      ', answer-span ' + (failure.spanHit ? 'hit' : 'miss') +
      '. Relevant: ' + failure.relevantDocIds.join(', ') +
      '; retrieved: ' + (failure.retrievedDocIds.join(', ') || 'none') +
      '. A paraphrase that shares few terms with the source is the known ceiling of lexical retrieval.'));
    failuresList.appendChild(item);
  });

  var tbody = document.querySelector('#eval-table tbody');
  evaluation.perQuestion.forEach(function (row) {
    var tr = document.createElement('tr');
    tr.appendChild(el('td', null, row.question));
    var p = el('td', 'num', pct(row.precision));
    var r = el('td', 'num', pct(row.recall));
    tr.appendChild(p);
    tr.appendChild(r);
    tr.appendChild(el('td', null, row.spanHit ? 'hit' : 'miss'));
    tbody.appendChild(tr);
  });

  /* Corpus browser. */
  var corpusList = document.getElementById('corpus-list');
  corpus.DOCUMENTS.forEach(function (doc) {
    var details = document.createElement('details');
    var summary = document.createElement('summary');
    summary.appendChild(document.createTextNode(doc.title + ' '));
    summary.appendChild(el('span', 'topic',
      '· ' + doc.topic + ' · ' + core.wordCount(doc.text) + ' words'));
    details.appendChild(summary);
    details.appendChild(el('p', 'doc-text', doc.text));
    corpusList.appendChild(details);
  });

  /* Answer a sample on load so the page demonstrates itself. */
  ask(corpus.SAMPLE_QUESTIONS[0]);
})();
