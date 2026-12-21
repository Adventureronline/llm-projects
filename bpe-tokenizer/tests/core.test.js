'use strict';
/* Node tests for the BPE Tokenizer core. Run: node --test tests/core.test.js */
const test = require('node:test');
const assert = require('node:assert/strict');
const core = require('../core.js');
const data = require('../data.js');

/* One shared training run for the corpus-level tests (500 merges on
 * ~22 KB takes well under a second; per-test retraining would not). */
const trained500 = core.train(data.CORPUS, 500);
const model500 = trained500.model;

test('tiny corpus "ababab": first merges match hand computation', () => {
  /* Bytes a b a b a b. Pairs: "ab" x3, "ba" x2 -> merge (a,b) first.
   * Then [ab,ab,ab]: pair (ab,ab) x2 -> merge second. Then no pair
   * repeats, so training stops even though 10 merges were requested. */
  const t = core.train('ababab', 10);
  assert.equal(t.actualMerges, 2);
  assert.deepEqual(t.model.merges[0].pair, [97, 98]);
  assert.equal(t.model.merges[0].count, 3);
  assert.equal(t.model.merges[0].newId, 256);
  assert.deepEqual(t.model.merges[1].pair, [256, 256]);
  assert.equal(t.model.merges[1].count, 2);
  assert.equal(core.readablePiece(256, t.model), 'ab');
  assert.equal(core.readablePiece(257, t.model), 'abab');
});

test('tie-breaking is deterministic: smallest pair wins a count tie', () => {
  /* "baba" pairs: "ba" x2, "ab" x1 -> (b,a) first by count.
   * "abca" pairs: "ab","bc","ca" all x1 -> no pair repeats, no merges.
   * "xyxy abab": pairs "xy" x2 and "ab" x2 tie; (97,98) < (120,121),
   * so "ab" must be learned first. */
  const t = core.train('xyxy abab', 5);
  assert.deepEqual(t.model.merges[0].pair, [97, 98]);
  assert.equal(core.train('abca', 5).actualMerges, 0);
  assert.deepEqual(core.train('baba', 5).model.merges[0].pair, [98, 97]);
});

test('training stops early on empty and single-character corpora', () => {
  assert.equal(core.train('', 100).actualMerges, 0);
  assert.equal(core.train('a', 100).actualMerges, 0);
  assert.equal(core.train('aa', 100).actualMerges, 0); // pair occurs once
  assert.equal(core.train('aaa', 100).actualMerges, 1); // "aa" occurs twice (overlapping count)
});

test('vocab size is always 256 + actual merges', () => {
  assert.equal(model500.vocabSize, 756);
  assert.equal(core.modelFromMerges([]).vocabSize, 256);
  const t = core.train(data.CORPUS, 37);
  assert.equal(t.model.vocabSize, 256 + 37);
  assert.equal(t.history.length, 37);
  assert.equal(t.history[36].vocabSize, 293);
});

test('zero merges = raw UTF-8 bytes, including multi-byte characters', () => {
  const m = core.modelFromMerges([]);
  assert.deepEqual(core.encode('ab', m), [97, 98]);
  assert.deepEqual(core.encode('🚀', m), [240, 159, 154, 128]);
  assert.deepEqual(core.encode('', m), []);
});

test('encode applies merges in rank order, not longest-match order', () => {
  /* Tiny model: rank 0 = "ab" (256), rank 1 = "abab" (257).
   * "ababab" -> bytes -> merge rank 0 -> [256,256,256]
   *          -> merge rank 1 -> [257,256]. */
  const t = core.train('ababab', 10);
  assert.deepEqual(core.encode('abab', t.model), [257]);
  assert.deepEqual(core.encode('ababab', t.model), [257, 256]);
  assert.deepEqual(core.encode('ba', t.model), [98, 97]); // never merged
});

test('round-trip is exact for ASCII, whitespace, and newlines', () => {
  const samples = ['', ' ', '   \n\t  ', 'Hello, tokenizer!',
    'line one\nline two\r\nline three', 'trailing space ',
    'const x = () => `tpl ${y}`;', '12345.6789'];
  for (const s of samples) {
    assert.equal(core.decode(core.encode(s, model500), model500), s, JSON.stringify(s));
  }
});

test('round-trip is exact for Unicode, emoji, ZWJ, flags, combining marks', () => {
  const samples = ['café — naïve', 'é combining', '日本語と中文と한국어',
    'हिन्दी मराठी', '🚀🔥👩‍💻🇮🇳', '∑ ∫ π ≈ 3.14159', '\u0000\u0001\u0002 controls',
    'mixed aé日🚀z'];
  for (const s of samples) {
    assert.equal(core.decode(core.encode(s, model500), model500), s, JSON.stringify(s));
  }
});

test('round-trip holds on fuzz-ish generated samples', () => {
  /* Deterministic pseudo-random strings from a mixed alphabet
   * (seeded LCG, no Math.random, so failures reproduce). */
  const alphabet = Array.from('abc XYZ019.,!?é日🚀\n\t');
  let seed = 123456789;
  const rand = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
  for (let n = 0; n < 200; n++) {
    const len = Math.floor(rand() * 60);
    let s = '';
    for (let i = 0; i < len; i++) s += alphabet[Math.floor(rand() * alphabet.length)];
    assert.equal(core.decode(core.encode(s, model500), model500), s);
  }
});

test('encode is deterministic', () => {
  const s = 'Deterministic encoding, every single time. 🚀';
  assert.deepEqual(core.encode(s, model500), core.encode(s, model500));
});

test('decode rejects out-of-vocabulary ids instead of guessing', () => {
  assert.throws(() => core.decode([756], model500), RangeError);
  assert.throws(() => core.decode([-1], model500), RangeError);
  assert.throws(() => core.decode([1.5], model500), RangeError);
  assert.equal(core.decode([], model500), '');
});

test('readablePiece makes whitespace visible and escapes byte fragments', () => {
  const m = core.modelFromMerges([]);
  assert.equal(core.readablePiece(32, m), '␣');
  assert.equal(core.readablePiece(10, m), '⏎');
  assert.equal(core.readablePiece(9, m), '⇥');
  assert.equal(core.readablePiece(97, m), 'a');
  /* 240 alone is a fragment of a 4-byte UTF-8 sequence. */
  assert.equal(core.readablePiece(240, m), '\\xf0');
  /* First learned merge on the bundled corpus is "e␣" (see README). */
  assert.equal(core.readablePiece(256, model500), 'e␣');
});

test('analyze: stats math on a known input with the byte model', () => {
  const m = core.modelFromMerges([]);
  const a = core.analyze('ab cd', m);
  assert.equal(a.tokens, 5);
  assert.equal(a.chars, 5);
  assert.equal(a.words, 2);
  assert.equal(a.fertility, 2.5);
  assert.equal(a.charsPerToken, 1);
  assert.equal(a.charBaselineTokens, 5);
  assert.equal(a.wordBaselineTokens, 2);
  assert.equal(a.charSavingsPct, 0);
});

test('analyze: empty and whitespace-only edge cases do not divide by zero', () => {
  const empty = core.analyze('', model500);
  assert.deepEqual(
    [empty.tokens, empty.chars, empty.words, empty.fertility, empty.charsPerToken],
    [0, 0, 0, 0, 0]);
  const ws = core.analyze('  \n\t ', model500);
  assert.equal(ws.words, 0);
  assert.equal(ws.fertility, 0);
  assert.ok(ws.tokens > 0);
  assert.equal(core.countWords('  one  two\nthree '), 3);
  assert.equal(core.countWords(''), 0);
});

test('more merges never increase held-out token count, and strictly help overall', () => {
  const rows = core.compareMerges(data.CORPUS, data.HELD_OUT_SAMPLE, [0, 50, 100, 200, 400]);
  assert.equal(rows.length, 5);
  for (let i = 1; i < rows.length; i++) {
    assert.ok(rows[i].tokens <= rows[i - 1].tokens,
      `tokens rose from ${rows[i - 1].tokens} to ${rows[i].tokens}`);
    assert.equal(rows[i].vocabSize, 256 + rows[i].actualMerges);
  }
  assert.ok(rows[4].tokens < rows[0].tokens);
  /* Measured values pinned in README; if corpus/merges change, this
   * failing is the signal to re-measure rather than let docs drift. */
  assert.deepEqual(rows.map((r) => r.tokens), [423, 292, 255, 225, 209]);
});

test('prefix property: first N merges of a long run equal training for N', () => {
  const prefix = core.modelFromMerges(trained500.merges.slice(0, 100));
  const direct = core.train(data.CORPUS, 100).model;
  assert.deepEqual(
    core.encode(data.HELD_OUT_SAMPLE, prefix),
    core.encode(data.HELD_OUT_SAMPLE, direct));
});

test('bundled corpus: size, composition, and held-out separation', () => {
  assert.ok(data.CORPUS.length > 10000 && data.CORPUS.length < 40000,
    `corpus ${data.CORPUS.length} chars`);
  assert.equal(data.PARAGRAPHS.length, 12);
  assert.equal(data.TEMPLATE_SENTENCES.length, 128);
  assert.ok(!data.CORPUS.includes(data.HELD_OUT_SAMPLE));
  /* Corpus is pure ASCII by construction, so bytes === chars. */
  assert.equal(core.textToBytes(data.CORPUS).length, data.CORPUS.length);
});

test('training compresses the corpus and history is consistent', () => {
  assert.equal(trained500.corpusTokensBefore, data.CORPUS.length);
  assert.ok(trained500.corpusTokensAfter < trained500.corpusTokensBefore / 4);
  assert.equal(trained500.history[499].corpusTokens, trained500.corpusTokensAfter);
  /* Merge counts are non-increasing? Not guaranteed in general BPE
   * (a merge can create new frequent pairs), so only check the
   * first merge is the corpus maximum pair count. */
  assert.equal(trained500.model.merges[0].count, 690);
  for (const m of trained500.model.merges) assert.ok(m.count >= 2);
});

test('labelled checks panel passes in full under the 500-merge model', () => {
  const checks = core.runChecks(model500);
  assert.equal(checks.total, 17);
  assert.equal(checks.passed, 17,
    JSON.stringify(checks.results.filter((r) => !r.pass)));
});

test('labelled checks also pass under a zero-merge byte model', () => {
  const checks = core.runChecks(core.modelFromMerges([]));
  assert.equal(checks.passed, checks.total);
});
