'use strict';
/* Node tests for the Cited-QA core. Run: node --test tests/core.test.js */
const test = require('node:test');
const assert = require('node:assert/strict');
const core = require('../core.js');
const corpus = require('../corpus.js');

const chunks = core.chunkDocuments(corpus.DOCUMENTS);
const index = core.buildIndex(chunks);

test('tokenize removes stopwords, lowercases, and stems', () => {
  assert.deepEqual(core.tokenize('How does Chunking handle CHUNKS?'), ['chunk', 'handle', 'chunk']);
  assert.deepEqual(core.tokenize('the and of'), []);
  assert.deepEqual(core.tokenize(''), []);
  assert.deepEqual(core.tokenize(null), []);
});

test('stem keeps hyphenated terms intact', () => {
  assert.equal(core.stem('fine-tuning'), 'fine-tuning');
  assert.equal(core.stem('tf-idf'), 'tf-idf');
  assert.equal(core.stem('stopping'), 'stop');
});

test('splitSentences preserves exact offsets', () => {
  const text = 'First sentence here. Second one follows!\n\nThird after a break.';
  const sentences = core.splitSentences(text);
  assert.equal(sentences.length, 3);
  for (const s of sentences) assert.equal(text.slice(s.start, s.end), s.text);
});

test('chunking respects the word limit and slices verbatim text', () => {
  const doc = corpus.DOCUMENTS[0];
  const docChunks = core.chunkDocument(doc, { maxWords: 40, overlapWords: 12 });
  assert.ok(docChunks.length > 1);
  for (const c of docChunks) {
    assert.ok(c.wordCount <= 40, `chunk ${c.id} has ${c.wordCount} words`);
    assert.equal(doc.text.slice(c.start, c.end), c.text);
    assert.equal(c.docId, doc.id);
  }
});

test('consecutive chunks overlap', () => {
  const doc = corpus.DOCUMENTS.find((d) => d.id === 'chunking-strategies');
  const docChunks = core.chunkDocument(doc);
  const overlaps = docChunks.some(
    (c, i) => i > 0 && c.start < docChunks[i - 1].end
  );
  assert.ok(overlaps, 'expected at least one overlapping chunk pair');
});

test('chunking always makes progress on long documents', () => {
  for (const doc of corpus.DOCUMENTS) {
    const docChunks = core.chunkDocument(doc);
    assert.ok(docChunks.length >= 2, doc.id);
    for (let i = 1; i < docChunks.length; i++) {
      assert.ok(docChunks[i].start > docChunks[i - 1].start, doc.id);
    }
    // Coverage: last chunk reaches the end of the document.
    assert.equal(docChunks[docChunks.length - 1].end, doc.text.trimEnd().length, doc.id);
  }
});

test('corpus shape: 18 documents, unique ids, labeled questions reference real docs', () => {
  assert.equal(corpus.DOCUMENTS.length, 18);
  const ids = new Set(corpus.DOCUMENTS.map((d) => d.id));
  assert.equal(ids.size, 18);
  assert.equal(corpus.LABELED_QUESTIONS.length, 30);
  for (const q of corpus.LABELED_QUESTIONS) {
    assert.ok(q.relevantDocIds.length >= 1);
    for (const id of q.relevantDocIds) assert.ok(ids.has(id), id);
    assert.ok(q.answerKeywords.length >= 1);
  }
});

test('BM25 ranks the on-topic document first', () => {
  const results = core.search(index, 'Why add overlap between consecutive chunks?', 5);
  assert.ok(results.length > 0);
  assert.equal(results[0].chunk.docId, 'chunking-strategies');
  for (let i = 1; i < results.length; i++) {
    assert.ok(results[i - 1].score >= results[i].score, 'scores descend');
  }
  assert.ok(results[0].matchedTerms.includes('overlap'));
});

test('search returns nothing for out-of-corpus or stopword-only queries', () => {
  assert.deepEqual(core.search(index, 'What is the capital of France?', 5), []);
  assert.deepEqual(core.search(index, 'the and of', 5), []);
});

test('extractive answer quotes verbatim spans with accurate citations', () => {
  const answer = core.extractAnswer(index, 'What is indirect prompt injection in a retrieval system?');
  assert.equal(answer.abstained, false);
  assert.ok(answer.answerSentences.length >= 1);
  for (const s of answer.answerSentences) {
    const doc = corpus.DOCUMENTS.find((d) => d.id === s.citation.docId);
    assert.equal(doc.text.slice(s.citation.start, s.citation.end), s.text);
    assert.equal(s.citation.title, doc.title);
    assert.ok(s.citation.chunkId.startsWith(doc.id + '#c'));
  }
});

test('answer sentences are not duplicated from overlapping chunks', () => {
  const answer = core.extractAnswer(index, 'Why add overlap between consecutive chunks?');
  const spans = answer.answerSentences.map((s) => s.citation.docId + ':' + s.citation.start);
  assert.equal(new Set(spans).size, spans.length);
});

test('system abstains instead of inventing an answer', () => {
  const answer = core.extractAnswer(index, 'What is the capital of France?');
  assert.equal(answer.abstained, true);
  assert.deepEqual(answer.answerSentences, []);
});

test('highlightSegments flags query terms and reassembles the text', () => {
  const text = 'Chunking with overlap protects boundary facts.';
  const segments = core.highlightSegments(text, 'chunk overlap');
  assert.equal(segments.map((s) => s.text).join(''), text);
  const matched = segments.filter((s) => s.match).map((s) => s.text.toLowerCase());
  assert.deepEqual(matched, ['chunking', 'overlap']);
});

test('evaluation computes precision, recall, MRR, and span hit rate', () => {
  const ev = core.evaluate(index, corpus.LABELED_QUESTIONS, 5);
  assert.equal(ev.questionCount, 30);
  for (const metric of [ev.precision, ev.recall, ev.mrr, ev.spanHitRate]) {
    assert.ok(metric >= 0 && metric <= 1);
  }
  // Measured on the bundled corpus at build time; guards regressions.
  assert.equal(ev.recall, 1);
  assert.equal(ev.mrr, 1);
  assert.ok(ev.spanHitRate >= 0.9, `span hit rate ${ev.spanHitRate}`);
  assert.ok(ev.precision > 0.4 && ev.precision < 0.7, `precision ${ev.precision}`);
  // The one known failure is the deliberately paraphrased question.
  assert.equal(ev.failures.length, 1);
  assert.match(ev.failures[0].question, /chatbot making things up/);
});

test('evaluation math on a toy corpus', () => {
  const docs = [
    { id: 'cats', title: 'Cats', text: 'Cats sleep for long hours. Cats groom themselves carefully.' },
    { id: 'dogs', title: 'Dogs', text: 'Dogs need daily walks. Dogs bark at strangers.' }
  ];
  const toyIndex = core.buildIndex(core.chunkDocuments(docs, { maxWords: 20, overlapWords: 0 }));
  const ev = core.evaluate(toyIndex, [
    { question: 'How long do cats sleep?', relevantDocIds: ['cats'], answerKeywords: ['sleep'] }
  ], 1);
  assert.equal(ev.recall, 1);
  assert.equal(ev.mrr, 1);
  assert.equal(ev.spanHitRate, 1);
  assert.equal(ev.failures.length, 0);
});
