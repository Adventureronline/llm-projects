/*
 * Bundled data for BPE Tokenizer From Scratch.
 * Works in the browser (window.BPEData) and Node (module.exports).
 *
 * HONEST LABEL: the training corpus is NOT scraped or downloaded.
 * It is assembled deterministically in this file from:
 *   (a) hand-written paragraphs about AI and software engineering
 *       (PARAGRAPHS below), and
 *   (b) template-generated sentences (TEMPLATES x slot fillers),
 *       combined in a fixed order with no randomness.
 * Template text repeats sentence shapes, so it compresses more
 * easily than natural text would — fertility numbers measured on
 * this corpus are flattering compared with the open web, and the
 * page and README say so. The held-out sample is hand-written,
 * is NOT part of the corpus, and is what the merges comparison
 * measures, precisely so the numbers are not pure memorisation.
 */
(function (root, factory) {
  'use strict';
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.BPEData = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var PARAGRAPHS = [
    'A language model does not read letters or words. It reads tokens, which are chunks of text produced by a tokenizer. The tokenizer decides how a sentence is split before the model ever sees it, and that decision shapes everything downstream: how long the context window feels, how much an API call costs, how well the model handles numbers, code, and languages other than English. Byte pair encoding is the algorithm behind most modern tokenizers. It starts with individual bytes and repeatedly merges the most frequent adjacent pair into a new token, building a vocabulary of common substrings.',
    'Training a tokenizer is a counting exercise. First the corpus is converted to bytes, because bytes can represent any text in any language. Then the trainer counts every adjacent pair of tokens, merges the pair that occurs most often, and repeats. Common words become single tokens. Rare words stay split into pieces. The merge order is the whole model: during encoding, merges are applied in the order they were learned, so frequent patterns win over rare ones. Nothing is learned by gradient descent here. There are no weights, no loss function, and no neural network involved in this step.',
    'The size of the vocabulary is a trade-off. A larger vocabulary means shorter token sequences, which makes attention cheaper and lets more text fit in a context window. But a larger vocabulary also means a larger embedding table, more parameters spent before the first transformer layer, and rarer tokens that the model sees too seldom during training to learn well. GPT-2 used about fifty thousand tokens. Newer models use vocabularies between one hundred thousand and two hundred thousand tokens, trained on data measured in gigabytes or terabytes.',
    'Token fertility is the average number of tokens per word. For English text with a good tokenizer, fertility is close to one point three. For languages written in scripts that the training data underrepresents, fertility can be three or four times higher, which means the same sentence costs more, fits less context, and often performs worse. This is why tokenizer quality is a fairness issue as well as an engineering issue. A tokenizer trained mostly on English quietly taxes every other language.',
    'Software engineers meet tokenizers in practical places. Prompt engineering is token budgeting. Retrieval systems chunk documents so that each chunk fits inside a context window. Caching layers hash token sequences. Streaming interfaces render partial tokens, which is why a word sometimes appears letter by letter and why a broken emoji can flash on screen before the next token completes it. When an engineer says a model is bad at spelling or counting letters, the tokenizer is usually part of the explanation: the model never saw the letters.',
    'Numbers deserve special attention. Many tokenizers split numbers into individual digits or into chunks of up to three digits, because arithmetic is easier when place value is consistent. Code is another special case. Programming languages repeat keywords, indentation, brackets, and common identifiers, so a tokenizer trained on code learns tokens for function definitions, return statements, and common variable names. A model that writes fluent Python is partly a model whose tokenizer treats Python kindly.',
    'Building systems with large language models means measuring before optimizing. Engineers profile latency, count tokens, cache embeddings, and watch error rates in production. The same discipline applies to small projects: state the hypothesis, measure the baseline, change one variable, and report the result honestly, including the failures. A demo that hides its limits teaches nothing. A demo that labels its limits, shows its checks, and publishes its numbers can be trusted and extended.',
    'Data structures and algorithms remain the foundation under machine learning engineering. Hash maps count pairs. Priority queues schedule merges. Dynamic programming aligns sequences. Graph algorithms route requests between services. Sorting, searching, and indexing decide whether a system scales from a prototype to a product. The engineers who ship reliable AI systems are usually the engineers who understand both the model and the ordinary software around the model: APIs, databases, queues, tests, deployment pipelines, and observability.',
    'Testing is how a small project earns confidence. Unit tests pin down the behavior of each function. Property tests check invariants, such as the rule that decoding an encoded string returns the original string exactly. Integration tests exercise the whole pipeline. When a test fails, it should say what was expected and what actually happened. The test suite for this tokenizer checks merge learning on a tiny corpus where the correct merges can be verified by hand, round-trip behavior on emoji and combining characters, and the arithmetic behind the reported statistics.',
    'Remote engineering teams write more than they meet. Design documents, code reviews, incident reports, and clear commit messages carry the work across time zones. Writing well is a technical skill: precise words, short sentences, honest numbers. The same habits make a good README. Say what the project does, show how to run it, publish the measured results, and list what it does not do. Reviewers and hiring managers read for evidence, and evidence beats adjectives every time.',
    'Machine learning models learn statistical patterns from examples. A transformer processes tokens in parallel, using attention to decide which earlier tokens matter for predicting the next one. Training adjusts billions of parameters so that likely continuations score higher than unlikely ones. Fine-tuning adapts a pretrained model to a narrower task. Retrieval augmentation grounds generation in documents the model can cite. Evaluation harnesses measure accuracy, calibration, and failure modes before a system reaches users.',
    'The history of text encoding is a history of trade-offs. ASCII covered English with one hundred twenty-eight characters. Unicode unified the scripts of the world into code points, and UTF-8 encoded those code points as variable-length byte sequences that stay compatible with ASCII. Byte-level tokenization builds directly on UTF-8, which is why a byte-level tokenizer can represent any string at all, including text in scripts its training data never contained. The price is fertility: unseen scripts fragment into many small tokens.'
  ];

  /* Template sentences: fixed shapes, slot fillers cycled in a
   * deterministic order (no Math.random), so the corpus — and every
   * number measured on it — is identical on every load. */
  var TEMPLATES = [
    'The {role} measured the {thing} before changing the {system}, because guessing is not engineering.',
    'When the {system} slowed down, the {role} profiled the {thing} and found the bottleneck in an afternoon.',
    'A good {thing} makes the {system} easier to test, easier to deploy, and easier to explain to the team.',
    'The team wrote tests for the {thing}, documented the {system}, and shipped the change behind a feature flag.',
    'Every {role} should understand how the {thing} behaves under load, under failure, and under a deadline.',
    'In production, the {system} handles requests, retries failures, logs errors, and reports latency to a dashboard.',
    'The {role} refactored the {thing} so that the {system} could scale without a rewrite.',
    'Clear documentation of the {thing} saved the {role} hours of debugging in the {system}.'
  ];
  var ROLES = ['machine learning engineer', 'software engineer', 'backend developer',
    'data scientist', 'platform engineer', 'frontend developer', 'systems engineer',
    'research engineer'];
  var THINGS = ['tokenizer', 'embedding index', 'training pipeline', 'evaluation harness',
    'inference service', 'data loader', 'caching layer', 'retrieval system',
    'prompt template', 'model checkpoint'];
  var SYSTEMS = ['language model service', 'search platform', 'recommendation engine',
    'chat application', 'document pipeline', 'code assistant', 'analytics dashboard',
    'support automation system'];

  function buildTemplateSentences() {
    var sentences = [];
    for (var t = 0; t < TEMPLATES.length; t++) {
      for (var i = 0; i < 16; i++) {
        sentences.push(TEMPLATES[t]
          .replace('{role}', ROLES[(t + i) % ROLES.length])
          .replace('{thing}', THINGS[(t * 3 + i) % THINGS.length])
          .replace('{system}', SYSTEMS[(t * 5 + i) % SYSTEMS.length]));
      }
    }
    return sentences;
  }

  var TEMPLATE_SENTENCES = buildTemplateSentences();

  /* Corpus = hand-written paragraphs, then template sentences in
   * blocks of eight (paragraph-shaped). Assembled once, in order. */
  function buildCorpus() {
    var parts = PARAGRAPHS.slice();
    for (var i = 0; i < TEMPLATE_SENTENCES.length; i += 8) {
      parts.push(TEMPLATE_SENTENCES.slice(i, i + 8).join(' '));
    }
    return parts.join('\n\n');
  }

  var CORPUS = buildCorpus();

  /* Held-out sample: hand-written for measurement only. It is not
   * part of CORPUS (a test asserts this), so token counts on it show
   * generalisation to unseen text, not memorised merges. */
  var HELD_OUT_SAMPLE =
    'Tokenizers sit quietly at the front door of every language model, ' +
    'splitting raw text into the pieces the network actually consumes. ' +
    'A careful engineer checks how a tokenizer treats numbers, source ' +
    'code, and languages beyond English before trusting it in ' +
    'production, because every awkward split costs context, money, ' +
    'and sometimes accuracy. Measuring fertility on held-out text is ' +
    'the honest way to compare two vocabularies.';

  var PLAYGROUND_SAMPLES = [
    {
      id: 'english',
      label: 'English paragraph',
      text: 'The quick brown fox jumps over the lazy dog. Tokenization turns ' +
        'sentences into numbers, and the model predicts the next number, ' +
        'one token at a time.'
    },
    {
      id: 'code',
      label: 'Source code',
      text: 'function encode(text, model) {\n  const ids = bytesOf(text);\n' +
        '  while (ids.length >= 2) {\n    mergeBestPair(ids, model);\n  }\n' +
        '  return ids;\n}'
    },
    {
      id: 'unicode',
      label: 'Unicode + emoji',
      text: 'café, naïve, 日本語, 中文, 한국어, हिन्दी — emoji 🚀🔥👩‍💻🇮🇳 ' +
        'and math ∑ ∫ π ≈ 3.14159'
    },
    {
      id: 'numbers',
      label: 'Numbers + dates',
      text: 'In 2026 the budget was 1,250,000 tokens at $0.002 per 1k, ' +
        'up 37.5% from 2025-12-21. Call 555-0134 at 09:30.'
    }
  ];

  return {
    PARAGRAPHS: PARAGRAPHS,
    TEMPLATE_SENTENCES: TEMPLATE_SENTENCES,
    CORPUS: CORPUS,
    HELD_OUT_SAMPLE: HELD_OUT_SAMPLE,
    PLAYGROUND_SAMPLES: PLAYGROUND_SAMPLES,
    CORPUS_DESCRIPTION:
      'Hand-written paragraphs about AI/software plus deterministic ' +
      'template-generated sentences, assembled in data.js. Not scraped, ' +
      'not downloaded. Template repetition makes it compress more ' +
      'easily than natural text.'
  };
});
