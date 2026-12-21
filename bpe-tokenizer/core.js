/*
 * BPE Tokenizer From Scratch — core logic.
 * UMD module: works in the browser (window.BPECore) and in Node
 * (module.exports), so the exact code the page runs is the code the
 * tests exercise. No dependencies, no network calls, no API keys.
 *
 * Byte-level byte-pair encoding (BPE), the scheme behind GPT-2/GPT-4
 * style tokenizers, implemented from scratch:
 *   - base vocabulary = all 256 single bytes (UTF-8 via TextEncoder),
 *     so ANY Unicode string round-trips exactly — there is no
 *     "unknown token", ever;
 *   - training repeatedly finds the most frequent adjacent pair in
 *     the corpus token sequence and merges it into a new token,
 *     recording the merge order (rank) and the pair count;
 *   - encoding starts from raw bytes and applies merges in rank
 *     order (lowest rank first), exactly as learned;
 *   - decoding concatenates token bytes and UTF-8-decodes them.
 *
 * HONEST SCOPE / LIMITS (also labelled in the UI and README):
 *   - The bundled corpus is ~tens of KB, not the gigabytes behind
 *     production tokenizers, and the vocabulary here caps at
 *     256 + 500 = 756 tokens vs 50k–200k for GPT-scale models.
 *   - There is NO pre-tokenization regex (GPT-4 splits text with a
 *     regex before BPE so merges never cross certain boundaries).
 *     Here merges may cross spaces and punctuation freely.
 *   - Training is the naive algorithm: recount every pair from
 *     scratch after each merge, O(merges x corpus tokens). Fine at
 *     this scale; production trainers use incremental counting.
 *   - Training stops early if no pair occurs at least twice, so the
 *     actual merge count can be below the requested count on tiny
 *     inputs. Vocab size is always 256 + actual merges.
 *   - Tie-breaking is deterministic: highest pair count wins; ties
 *     go to the lexicographically smallest (firstId, secondId) pair.
 *   - Fertility / chars-per-token numbers are corpus-specific. They
 *     describe this corpus and sample, not English in general.
 */
(function (global, factory) {
  'use strict';
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    global.BPECore = factory();
  }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var BASE_VOCAB_SIZE = 256;
  /* Pair keys pack two token ids into one number: a * PAIR_STRIDE + b.
   * Exact for ids below PAIR_STRIDE (2^20), far above this demo's cap. */
  var PAIR_STRIDE = 1048576;

  var encoder = new TextEncoder();
  var decoder = new TextDecoder('utf-8');
  var strictDecoder = new TextDecoder('utf-8', { fatal: true });

  function textToBytes(text) {
    return encoder.encode(text == null ? '' : String(text));
  }

  function bytesToText(bytes) {
    return decoder.decode(new Uint8Array(bytes));
  }

  function pairKey(a, b) { return a * PAIR_STRIDE + b; }

  /* Count adjacent pairs in a token-id sequence.
   * Returns a Map from packed pair key to occurrence count. */
  function countPairs(ids) {
    var counts = new Map();
    for (var i = 0; i + 1 < ids.length; i++) {
      var key = pairKey(ids[i], ids[i + 1]);
      counts.set(key, (counts.get(key) || 0) + 1);
    }
    return counts;
  }

  /* Replace every non-overlapping occurrence of pair (a, b), scanned
   * left to right, with newId. Returns a new array. */
  function mergePair(ids, a, b, newId) {
    var out = [];
    var i = 0;
    while (i < ids.length) {
      if (i + 1 < ids.length && ids[i] === a && ids[i + 1] === b) {
        out.push(newId);
        i += 2;
      } else {
        out.push(ids[i]);
        i += 1;
      }
    }
    return out;
  }

  /* Build a model object from a merge list (possibly a prefix of a
   * longer training run, which is how the merges-count comparison
   * reuses one training pass). merges: [{pair:[a,b], count}, ...]
   * in rank order; new token ids are assigned 256, 257, ... */
  function modelFromMerges(merges) {
    var vocab = [];
    var i;
    for (i = 0; i < BASE_VOCAB_SIZE; i++) vocab.push(new Uint8Array([i]));
    var ranks = new Map();
    var list = merges.map(function (m, rank) {
      var a = m.pair[0], b = m.pair[1];
      var newId = BASE_VOCAB_SIZE + rank;
      var bytes = new Uint8Array(vocab[a].length + vocab[b].length);
      bytes.set(vocab[a], 0);
      bytes.set(vocab[b], vocab[a].length);
      vocab.push(bytes);
      ranks.set(pairKey(a, b), rank);
      return {
        rank: rank,
        pair: [a, b],
        newId: newId,
        count: m.count == null ? null : m.count,
        corpusTokensAfter: m.corpusTokensAfter == null ? null : m.corpusTokensAfter
      };
    });
    return {
      merges: list,
      vocab: vocab,
      vocabSize: vocab.length,
      ranks: ranks
    };
  }

  /* Train BPE on `text` for up to `numMerges` merges.
   * Naive recount each round: O(numMerges x corpus tokens).
   * Stops early when the best pair occurs fewer than 2 times.
   * Returns { model, merges, requestedMerges, corpusBytes,
   *           corpusTokensBefore, corpusTokensAfter, history }
   * where history[i] = { rank, pair, newId, count, vocabSize,
   * corpusTokens } after merge i. */
  function train(text, numMerges) {
    var requested = Math.max(0, Math.floor(numMerges) || 0);
    var bytes = textToBytes(text);
    var ids = Array.prototype.slice.call(bytes);
    var corpusTokensBefore = ids.length;
    var merges = [];
    var history = [];

    for (var rank = 0; rank < requested; rank++) {
      if (ids.length < 2) break;
      var counts = countPairs(ids);
      var bestKey = -1, bestCount = 0, bestA = 0, bestB = 0;
      counts.forEach(function (count, key) {
        var a = Math.floor(key / PAIR_STRIDE);
        var b = key - a * PAIR_STRIDE;
        if (count > bestCount ||
            (count === bestCount && (a < bestA || (a === bestA && b < bestB)))) {
          bestKey = key; bestCount = count; bestA = a; bestB = b;
        }
      });
      if (bestKey === -1 || bestCount < 2) break;
      var newId = BASE_VOCAB_SIZE + rank;
      ids = mergePair(ids, bestA, bestB, newId);
      merges.push({
        pair: [bestA, bestB],
        count: bestCount,
        corpusTokensAfter: ids.length
      });
      history.push({
        rank: rank,
        pair: [bestA, bestB],
        newId: newId,
        count: bestCount,
        vocabSize: BASE_VOCAB_SIZE + rank + 1,
        corpusTokens: ids.length
      });
    }

    return {
      model: modelFromMerges(merges),
      merges: merges,
      requestedMerges: requested,
      actualMerges: merges.length,
      corpusBytes: bytes.length,
      corpusTokensBefore: corpusTokensBefore,
      corpusTokensAfter: ids.length,
      history: history
    };
  }

  /* Encode text to token ids: start from UTF-8 bytes, then repeatedly
   * merge the lowest-rank (earliest-learned) pair present, all of its
   * non-overlapping occurrences at once, until no known pair remains. */
  function encode(text, model) {
    var ids = Array.prototype.slice.call(textToBytes(text));
    while (ids.length >= 2) {
      var bestRank = Infinity, bestA = -1, bestB = -1;
      for (var i = 0; i + 1 < ids.length; i++) {
        var rank = model.ranks.get(pairKey(ids[i], ids[i + 1]));
        if (rank !== undefined && rank < bestRank) {
          bestRank = rank; bestA = ids[i]; bestB = ids[i + 1];
          if (rank === 0) break;
        }
      }
      if (bestRank === Infinity) break;
      ids = mergePair(ids, bestA, bestB, BASE_VOCAB_SIZE + bestRank);
    }
    return ids;
  }

  /* Decode token ids back to text. Throws RangeError on an id that
   * is not in the vocabulary — silently guessing would hide bugs. */
  function decode(ids, model) {
    var total = 0;
    var i;
    for (i = 0; i < ids.length; i++) {
      if (!Number.isInteger(ids[i]) || ids[i] < 0 || ids[i] >= model.vocabSize) {
        throw new RangeError('Token id out of vocabulary: ' + ids[i]);
      }
      total += model.vocab[ids[i]].length;
    }
    var bytes = new Uint8Array(total);
    var offset = 0;
    for (i = 0; i < ids.length; i++) {
      bytes.set(model.vocab[ids[i]], offset);
      offset += model.vocab[ids[i]].length;
    }
    return decoder.decode(bytes);
  }

  function tokenBytes(id, model) {
    if (!Number.isInteger(id) || id < 0 || id >= model.vocabSize) {
      throw new RangeError('Token id out of vocabulary: ' + id);
    }
    return model.vocab[id];
  }

  /* The token's bytes decoded as UTF-8 (replacement characters where
   * the token holds only part of a multi-byte sequence). */
  function tokenText(id, model) {
    return decoder.decode(tokenBytes(id, model));
  }

  /* Human-readable piece: whitespace and control characters made
   * visible (space -> ␣, newline -> ⏎, tab -> ⇥). If the token's
   * bytes are not valid UTF-8 on their own (a fragment of a
   * multi-byte character), non-printable bytes show as \xNN. */
  function readablePiece(id, model) {
    var bytes = tokenBytes(id, model);
    var text = null;
    try { text = strictDecoder.decode(bytes); } catch (e) { text = null; }
    if (text !== null) {
      var out = '';
      for (var ch of text) {
        if (ch === ' ') out += '␣';
        else if (ch === '\n') out += '⏎';
        else if (ch === '\r') out += '␍';
        else if (ch === '\t') out += '⇥';
        else if (ch.codePointAt(0) < 0x20 || ch.codePointAt(0) === 0x7f) {
          out += '\\x' + ch.codePointAt(0).toString(16).padStart(2, '0');
        } else out += ch;
      }
      return out;
    }
    var parts = '';
    for (var i = 0; i < bytes.length; i++) {
      var byte = bytes[i];
      if (byte === 0x20) parts += '␣';
      else if (byte === 0x0a) parts += '⏎';
      else if (byte === 0x09) parts += '⇥';
      else if (byte >= 0x21 && byte <= 0x7e) parts += String.fromCharCode(byte);
      else parts += '\\x' + byte.toString(16).padStart(2, '0');
    }
    return parts;
  }

  function countWords(text) {
    var trimmed = String(text == null ? '' : text).trim();
    if (!trimmed) return 0;
    return trimmed.split(/\s+/).length;
  }

  /* Token statistics for `text` under `model`.
   * chars counts Unicode code points; the character baseline is one
   * token per code point, the word baseline one token per
   * whitespace-separated word (which, unlike BPE, cannot represent
   * unseen words at all — the comparison is about count, not power). */
  function analyze(text, model) {
    var str = text == null ? '' : String(text);
    var ids = encode(str, model);
    var chars = Array.from(str).length;
    var words = countWords(str);
    var bytes = textToBytes(str).length;
    var tokens = ids.length;
    return {
      ids: ids,
      tokens: tokens,
      chars: chars,
      words: words,
      bytes: bytes,
      fertility: words ? tokens / words : 0,
      charsPerToken: tokens ? chars / tokens : 0,
      bytesPerToken: tokens ? bytes / tokens : 0,
      charBaselineTokens: chars,
      wordBaselineTokens: words,
      tokensVsChars: chars ? tokens / chars : 0,
      tokensVsWords: words ? tokens / words : 0,
      charSavingsPct: chars ? (1 - tokens / chars) * 100 : 0
    };
  }

  /* How token count on a held-out sample changes as merges grow.
   * Trains once at the largest requested count, then evaluates each
   * count using the corresponding prefix of the merge list — valid
   * because BPE merges are learned sequentially, so the first N
   * merges of a longer run are exactly what training for N merges
   * would have learned. */
  function compareMerges(trainText, sampleText, mergeCounts) {
    var counts = (mergeCounts || [0, 50, 100, 200, 400])
      .slice().sort(function (a, b) { return a - b; });
    var max = counts.length ? counts[counts.length - 1] : 0;
    var trained = train(trainText, max);
    return counts.map(function (n) {
      var usable = Math.min(n, trained.actualMerges);
      var model = modelFromMerges(trained.merges.slice(0, usable));
      var stats = analyze(sampleText, model);
      return {
        requestedMerges: n,
        actualMerges: usable,
        vocabSize: model.vocabSize,
        tokens: stats.tokens,
        chars: stats.chars,
        words: stats.words,
        charsPerToken: stats.charsPerToken,
        fertility: stats.fertility
      };
    });
  }

  /* Labelled checks, computed live. Expected values are derived by
   * hand (see comments) before running the code, so a regression in
   * training/encoding shows up as a failed check, not a quietly
   * wrong number. `model` is the page's currently trained model. */
  function runChecks(model) {
    var results = [];
    function check(id, label, expected, actual) {
      results.push({
        id: id, label: label,
        expected: String(expected), actual: String(actual),
        pass: String(expected) === String(actual)
      });
    }

    /* Exact round-trip: decode(encode(x)) === x, byte-level BPE's
     * core guarantee. Includes empty, whitespace, emoji (multi-byte,
     * ZWJ sequence), CJK, combining marks, newlines, code. */
    var roundTripSamples = [
      ['', 'empty string'],
      ['   \n\t  ', 'whitespace only'],
      ['Hello, tokenizer!', 'plain ASCII'],
      ['Tokenization is not magic — it is counting. 12345', 'punctuation + digits'],
      ['Emoji: 🚀🔥👩‍💻 and flags 🇮🇳', 'emoji + ZWJ + flag'],
      ['日本語と中文と한국어', 'CJK scripts'],
      ['café — naïve — é combining', 'accents + combining mark'],
      ['line one\nline two\r\nline three', 'newlines incl. CRLF'],
      ['const x = () => `tpl ${y}`; // code', 'source code'],
      ['\u0000\u0001\u0002 control-ish', 'control characters']
    ];
    roundTripSamples.forEach(function (pair, i) {
      var ids = encode(pair[0], model);
      var back = decode(ids, model);
      check('roundtrip-' + i,
        'Round-trip exact: ' + pair[1],
        'identical', back === pair[0] ? 'identical' : 'DIFFERS');
    });

    /* Known-merge check on a tiny hand-verifiable corpus.
     * "ababab" as bytes: a b a b a b.
     * Adjacent pairs: "ab" x3, "ba" x2  ->  first merge must be
     * (a, b) with count 3, creating token "ab" (id 256).
     * Sequence becomes [ab, ab, ab]; pairs: (ab, ab) x2  ->  second
     * merge is (256, 256) with count 2, creating "abab" (id 257).
     * No pair then occurs twice, so training stops at 2 merges. */
    var tiny = train('ababab', 10);
    check('tiny-first-merge', 'Tiny corpus "ababab": first merge',
      '"ab" count 3',
      '"' + readablePiece(tiny.model.merges[0].newId, tiny.model) +
        '" count ' + tiny.model.merges[0].count);
    check('tiny-second-merge', 'Tiny corpus "ababab": second merge',
      '"abab" count 2',
      '"' + readablePiece(tiny.model.merges[1].newId, tiny.model) +
        '" count ' + tiny.model.merges[1].count);
    check('tiny-stops', 'Tiny corpus: training stops when no pair repeats',
      '2 merges', tiny.actualMerges + ' merges');

    /* Rank order: with the tiny model, "abab" must encode via the
     * second merge to the single token 257, not [256, 256] — encode
     * applies merges lowest-rank first and keeps going. */
    check('rank-order', 'Encode applies merges in rank order ("abab" -> [257])',
      '[257]', '[' + encode('abab', tiny.model).join(', ') + ']');

    /* Determinism: same input, same model -> same ids, twice. */
    var probe = 'Deterministic encoding, every single time. 🚀';
    check('determinism', 'Encode is deterministic (same input twice)',
      'identical ids',
      encode(probe, model).join(',') === encode(probe, model).join(',')
        ? 'identical ids' : 'DIFFERS');

    /* Vocabulary accounting: 256 byte tokens + one per merge. */
    check('vocab-size', 'Vocab size = 256 + merges',
      String(BASE_VOCAB_SIZE + model.merges.length),
      String(model.vocabSize));

    /* Zero merges = pure byte tokenizer: one token per UTF-8 byte,
     * so "🚀" (4 bytes) is 4 tokens and "ab" is [97, 98]. */
    var byteModel = modelFromMerges([]);
    check('zero-merges', 'Zero merges: "ab🚀" is raw bytes [97, 98, 240, 159, 154, 128]',
      '[97, 98, 240, 159, 154, 128]',
      '[' + encode('ab🚀', byteModel).join(', ') + ']');

    return {
      results: results,
      passed: results.filter(function (r) { return r.pass; }).length,
      total: results.length
    };
  }

  return {
    BASE_VOCAB_SIZE: BASE_VOCAB_SIZE,
    textToBytes: textToBytes,
    bytesToText: bytesToText,
    countPairs: countPairs,
    mergePair: mergePair,
    modelFromMerges: modelFromMerges,
    train: train,
    encode: encode,
    decode: decode,
    tokenBytes: tokenBytes,
    tokenText: tokenText,
    readablePiece: readablePiece,
    countWords: countWords,
    analyze: analyze,
    compareMerges: compareMerges,
    runChecks: runChecks
  };
});
