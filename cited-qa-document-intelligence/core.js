/*
 * Cited-QA Document Intelligence — core module.
 * Extractive question answering over a bundled corpus: sentence-aware
 * chunking with overlap, BM25 retrieval, verbatim answer spans with
 * citations, and labeled retrieval evaluation.
 *
 * There is NO LLM generation here. Every answer sentence is quoted
 * exactly from a retrieved chunk, so each claim can be checked
 * against its citation.
 *
 * Works in the browser (window.CitedQA) and Node (module.exports).
 * No network calls, no dependencies.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.CitedQA = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var STOPWORDS = {};
  ('a an the and or but if then else when while of at by for with about against between into ' +
   'through during before after above below to from up down in out on off over under again ' +
   'further once here there all any both each few more most other some such no nor not only ' +
   'own same so than too very can will just should now instead rather is are was were be been being have has ' +
   'had having do does did doing would shall may might must i you he she it we they them his ' +
   'her its our their this that these those am as what which who whom how why where'
  ).split(' ').forEach(function (w) { STOPWORDS[w] = true; });

  /* Light suffix stemmer: enough to match "chunking/chunks/chunked"
   * without a full Porter implementation. Deliberately conservative. */
  function stem(word) {
    var w = word;
    if (w.indexOf('-') !== -1) return w; // keep "fine-tuning", "tf-idf" intact
    if (w.length > 5 && /ies$/.test(w)) w = w.slice(0, -3) + 'y';
    else if (w.length > 6 && /ing$/.test(w)) w = w.slice(0, -3);
    else if (w.length > 5 && /ed$/.test(w)) w = w.slice(0, -2);
    else if (w.length > 4 && /(ses|xes|zes|ches|shes)$/.test(w)) w = w.slice(0, -2);
    else if (w.length > 3 && /s$/.test(w) && !/ss$/.test(w)) w = w.slice(0, -1);
    // Undouble a trailing consonant left by -ing/-ed stripping ("stopp" -> "stop").
    if (w.length > 4 && /([^aeiou])\1$/.test(w)) w = w.slice(0, -1);
    return w;
  }

  function rawTokens(text) {
    return String(text == null ? '' : text).toLowerCase().match(/[a-z0-9][a-z0-9'_-]*/g) || [];
  }

  /* Content tokens: lowercased, stopwords removed, stemmed. */
  function tokenize(text) {
    var out = [];
    rawTokens(text).forEach(function (t) {
      var clean = t.replace(/['_-]+$/, '');
      if (!clean || STOPWORDS[clean]) return;
      out.push(stem(clean));
    });
    return out;
  }

  function wordCount(text) {
    var m = String(text || '').trim().match(/\S+/g);
    return m ? m.length : 0;
  }

  /* Split text into sentences, preserving exact character offsets so
   * every chunk and answer span can be traced back to the source. */
  function splitSentences(text) {
    var src = String(text || '');
    var sentences = [];
    var re = /[^.!?\n]+(?:[.!?]+["')\]]*)?/g;
    var m;
    while ((m = re.exec(src)) !== null) {
      var raw = m[0];
      var trimmed = raw.trim();
      if (!trimmed) continue;
      var start = m.index + (raw.length - raw.trimStart().length);
      sentences.push({ text: trimmed, start: start, end: start + trimmed.length });
    }
    return sentences;
  }

  /*
   * Sentence-aware chunking with overlap.
   * Greedily packs whole sentences up to maxWords; the next chunk
   * re-includes trailing sentence(s) worth up to overlapWords so a
   * fact split across a boundary is still retrievable in context.
   * Chunk text is always an exact slice of the document text.
   */
  function chunkDocument(doc, options) {
    var opts = options || {};
    var maxWords = opts.maxWords || 70;
    var overlapWords = opts.overlapWords == null ? 18 : opts.overlapWords;
    var sentences = splitSentences(doc.text);
    var chunks = [];
    var i = 0;

    function pushChunk(first, last) {
      var start = sentences[first].start;
      var end = sentences[last].end;
      var text = doc.text.slice(start, end);
      chunks.push({
        id: doc.id + '#c' + (chunks.length + 1),
        docId: doc.id,
        title: doc.title,
        index: chunks.length + 1,
        text: text,
        start: start,
        end: end,
        wordCount: wordCount(text)
      });
    }

    while (i < sentences.length) {
      // A single sentence longer than maxWords becomes its own chunk.
      if (wordCount(sentences[i].text) > maxWords) {
        pushChunk(i, i);
        i += 1;
        continue;
      }
      var j = i;
      var words = 0;
      while (j < sentences.length) {
        var w = wordCount(sentences[j].text);
        if (j > i && words + w > maxWords) break;
        words += w;
        j += 1;
      }
      pushChunk(i, j - 1);
      if (j >= sentences.length) break;
      // Step back for overlap, but always make progress.
      var next = j;
      var overlap = 0;
      while (next - 1 > i && overlap + wordCount(sentences[next - 1].text) <= overlapWords) {
        overlap += wordCount(sentences[next - 1].text);
        next -= 1;
      }
      i = Math.max(next, i + 1);
    }
    return chunks;
  }

  function chunkDocuments(docs, options) {
    var all = [];
    (docs || []).forEach(function (doc) {
      chunkDocument(doc, options).forEach(function (c) { all.push(c); });
    });
    return all;
  }

  /*
   * BM25 index over chunks. Title tokens are indexed with a small
   * boost (counted twice) because a title match is a strong topical
   * signal in a small corpus.
   */
  function buildIndex(chunks) {
    var termFreqs = [];
    var docLengths = [];
    var df = {};
    var totalLength = 0;

    chunks.forEach(function (chunk) {
      var tokens = tokenize(chunk.text).concat(tokenize(chunk.title), tokenize(chunk.title));
      var tf = {};
      tokens.forEach(function (t) { tf[t] = (tf[t] || 0) + 1; });
      Object.keys(tf).forEach(function (t) { df[t] = (df[t] || 0) + 1; });
      termFreqs.push(tf);
      docLengths.push(tokens.length);
      totalLength += tokens.length;
    });

    var n = chunks.length;
    var idf = {};
    Object.keys(df).forEach(function (t) {
      // Robertson/Spärck Jones idf, floored to stay non-negative.
      idf[t] = Math.log(1 + (n - df[t] + 0.5) / (df[t] + 0.5));
    });

    return {
      chunks: chunks,
      termFreqs: termFreqs,
      docLengths: docLengths,
      df: df,
      idf: idf,
      avgDocLength: n ? totalLength / n : 0,
      size: n,
      vocabularySize: Object.keys(df).length
    };
  }

  var BM25_K1 = 1.5;
  var BM25_B = 0.75;

  /* Rank chunks for a query. Returns only chunks with score > 0,
   * best first; ties break toward earlier chunks for determinism. */
  function search(index, query, k) {
    var limit = k || 5;
    var queryTerms = [];
    tokenize(query).forEach(function (t) {
      if (queryTerms.indexOf(t) === -1) queryTerms.push(t);
    });
    if (!queryTerms.length || !index.size) return [];

    var scored = [];
    for (var i = 0; i < index.size; i++) {
      var tf = index.termFreqs[i];
      var dl = index.docLengths[i];
      var score = 0;
      var matched = [];
      queryTerms.forEach(function (t) {
        var f = tf[t] || 0;
        if (!f) return;
        matched.push(t);
        var norm = f + BM25_K1 * (1 - BM25_B + BM25_B * (dl / (index.avgDocLength || 1)));
        score += (index.idf[t] || 0) * (f * (BM25_K1 + 1)) / norm;
      });
      if (score > 0) {
        scored.push({ chunk: index.chunks[i], score: score, matchedTerms: matched, _i: i });
      }
    }
    scored.sort(function (a, b) { return b.score - a.score || a._i - b._i; });
    return scored.slice(0, limit).map(function (r) {
      return { chunk: r.chunk, score: r.score, matchedTerms: r.matchedTerms };
    });
  }

  /*
   * Extractive answer: score every sentence in the retrieved chunks
   * by idf-weighted query-term overlap, then quote the best few
   * verbatim, each with a citation to its document and chunk.
   * Returns an empty answer (abstention) when nothing matches.
   */
  function extractAnswer(index, query, options) {
    var opts = options || {};
    var k = opts.k || 5;
    var maxSentences = opts.maxSentences || 3;
    var results = search(index, query, k);
    var queryTerms = [];
    tokenize(query).forEach(function (t) {
      if (queryTerms.indexOf(t) === -1) queryTerms.push(t);
    });

    var candidates = [];
    results.forEach(function (result, rank) {
      splitSentences(result.chunk.text).forEach(function (sentence) {
        var sentenceTerms = {};
        tokenize(sentence.text).forEach(function (t) { sentenceTerms[t] = true; });
        var score = 0;
        var matched = [];
        queryTerms.forEach(function (t) {
          if (sentenceTerms[t]) {
            matched.push(t);
            score += index.idf[t] || 0.1;
          }
        });
        if (!matched.length) return;
        // Slight preference for sentences from higher-ranked chunks.
        score += result.score * 0.15 - rank * 0.01;
        candidates.push({
          text: sentence.text,
          score: score,
          matchedTerms: matched,
          citation: {
            docId: result.chunk.docId,
            title: result.chunk.title,
            chunkId: result.chunk.id,
            chunkIndex: result.chunk.index,
            // Character offsets of the quoted span within the source document.
            start: result.chunk.start + sentence.start,
            end: result.chunk.start + sentence.end
          }
        });
      });
    });

    candidates.sort(function (a, b) { return b.score - a.score; });
    // Overlapping chunks can contain the same sentence twice; quote
    // each source span once, keeping the higher-ranked citation.
    var seenSpans = {};
    candidates = candidates.filter(function (c) {
      var key = c.citation.docId + ':' + c.citation.start;
      if (seenSpans[key]) return false;
      seenSpans[key] = true;
      return true;
    });
    // A sentence matching only one generic term ("team", "nothing")
    // is noise when the question has several content terms. Require
    // at least two matched terms when such sentences exist.
    var minMatched = Math.min(2, queryTerms.length);
    var qualified = candidates.filter(function (c) { return c.matchedTerms.length >= minMatched; });
    if (qualified.length) candidates = qualified;
    // Drop remaining weak sentences far below the best match;
    // quoting them would pad the answer with noise.
    if (candidates.length) {
      var floor = candidates[0].score * 0.45;
      candidates = candidates.filter(function (c) { return c.score >= floor; });
    }

    var picked = candidates.slice(0, maxSentences);

    return {
      query: query,
      queryTerms: queryTerms,
      results: results,
      answerSentences: picked,
      abstained: picked.length === 0
    };
  }

  /*
   * Labeled evaluation. For each question, retrieve the top-k chunks
   * and score at document level:
   *   precision = relevant docs retrieved / unique docs retrieved
   *   recall    = relevant docs retrieved / total relevant docs
   *   MRR       = reciprocal rank of the first relevant chunk
   *   span hit  = a quoted answer sentence contains at least one of
   *               the question's expected answer keywords
   * A question is a "failure" when recall < 1 or the span misses.
   */
  function evaluate(index, labeledQuestions, k) {
    var limit = k || 5;
    var perQuestion = (labeledQuestions || []).map(function (item) {
      var answer = extractAnswer(index, item.question, { k: limit });
      var retrievedDocIds = [];
      answer.results.forEach(function (r) {
        if (retrievedDocIds.indexOf(r.chunk.docId) === -1) retrievedDocIds.push(r.chunk.docId);
      });
      var relevant = item.relevantDocIds || [];
      var hits = retrievedDocIds.filter(function (id) { return relevant.indexOf(id) !== -1; }).length;
      var precision = retrievedDocIds.length ? hits / retrievedDocIds.length : 0;
      var recall = relevant.length ? hits / relevant.length : 0;

      var reciprocalRank = 0;
      for (var i = 0; i < answer.results.length; i++) {
        if (relevant.indexOf(answer.results[i].chunk.docId) !== -1) {
          reciprocalRank = 1 / (i + 1);
          break;
        }
      }

      var keywords = (item.answerKeywords || []).map(function (w) { return w.toLowerCase(); });
      var spanHit = answer.answerSentences.some(function (s) {
        var lower = s.text.toLowerCase();
        return keywords.some(function (w) { return lower.indexOf(w) !== -1; });
      });

      return {
        question: item.question,
        relevantDocIds: relevant.slice(),
        retrievedDocIds: retrievedDocIds,
        precision: precision,
        recall: recall,
        reciprocalRank: reciprocalRank,
        spanHit: spanHit,
        failed: recall < 1 || !spanHit
      };
    });

    function mean(fn) {
      if (!perQuestion.length) return 0;
      return perQuestion.reduce(function (sum, q) { return sum + fn(q); }, 0) / perQuestion.length;
    }

    return {
      k: limit,
      questionCount: perQuestion.length,
      precision: mean(function (q) { return q.precision; }),
      recall: mean(function (q) { return q.recall; }),
      mrr: mean(function (q) { return q.reciprocalRank; }),
      spanHitRate: mean(function (q) { return q.spanHit ? 1 : 0; }),
      failures: perQuestion.filter(function (q) { return q.failed; }),
      perQuestion: perQuestion
    };
  }

  /* Split text into segments flagging query-term matches, so the UI
   * can highlight safely without building HTML from raw text. */
  function highlightSegments(text, query) {
    var queryStems = {};
    tokenize(query).forEach(function (t) { queryStems[t] = true; });
    var src = String(text || '');
    var segments = [];
    var re = /[A-Za-z0-9][A-Za-z0-9'_-]*/g;
    var last = 0;
    var m;
    while ((m = re.exec(src)) !== null) {
      if (m.index > last) segments.push({ text: src.slice(last, m.index), match: false });
      var clean = m[0].toLowerCase().replace(/['_-]+$/, '');
      var isMatch = !STOPWORDS[clean] && !!queryStems[stem(clean)];
      segments.push({ text: m[0], match: isMatch });
      last = m.index + m[0].length;
    }
    if (last < src.length) segments.push({ text: src.slice(last), match: false });
    return segments;
  }

  return {
    tokenize: tokenize,
    stem: stem,
    wordCount: wordCount,
    splitSentences: splitSentences,
    chunkDocument: chunkDocument,
    chunkDocuments: chunkDocuments,
    buildIndex: buildIndex,
    search: search,
    extractAnswer: extractAnswer,
    evaluate: evaluate,
    highlightSegments: highlightSegments,
    BM25_K1: BM25_K1,
    BM25_B: BM25_B
  };
});
