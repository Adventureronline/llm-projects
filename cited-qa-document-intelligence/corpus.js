/*
 * Bundled corpus for Cited-QA Document Intelligence.
 * 18 short documents on AI and software engineering, written for this
 * demo. They are the entire knowledge base: the system can only quote
 * from these texts, and it abstains when a question is out of scope.
 * Works in the browser (window.CitedQACorpus) and Node.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.CitedQACorpus = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var DOCUMENTS = [
    {
      id: 'rag-overview',
      title: 'Retrieval-Augmented Generation (RAG)',
      topic: 'LLM systems',
      text: 'Retrieval-augmented generation, or RAG, combines a retriever with a language model so answers can draw on documents outside the model weights. At query time the system searches a corpus for passages relevant to the question, then places those passages into the prompt as context. The model is instructed to answer from the supplied context rather than from memory, which makes updating knowledge as simple as updating the corpus. RAG is widely used for support bots, internal search, and document question answering because it grounds responses in sources an organisation controls.\n\nA typical RAG pipeline has an offline indexing stage and an online answering stage. During indexing, documents are split into chunks, converted into searchable representations, and stored in an index. During answering, the question is matched against the index, the best chunks are retrieved, and the model generates a response conditioned on them. Each stage can fail independently: poor chunking loses context, weak retrieval returns irrelevant passages, and the model may still ignore good context.\n\nThe main advantage of RAG over fine-tuning is freshness and auditability. New documents can be indexed in minutes without retraining, and retrieved passages can be shown to the user as evidence. The trade-off is operational complexity: someone must own the corpus, the index, and the evaluation of retrieval quality. Teams that skip retrieval evaluation usually discover quality problems from users instead of from metrics.'
    },
    {
      id: 'bm25-tfidf',
      title: 'BM25 and TF-IDF: Lexical Retrieval',
      topic: 'Information retrieval',
      text: 'TF-IDF scores a term by how often it appears in a document, discounted by how many documents contain it. A word that appears in nearly every document, such as "the", carries little information, while a rare word is a strong signal of topic. Classic TF-IDF retrieval ranks documents by the sum of these weights for the query terms they contain. It is simple, fast, and surprisingly hard to beat on keyword-heavy queries.\n\nBM25 refines TF-IDF with two ideas. First, term frequency saturates: the tenth occurrence of a word matters far less than the second, so repeated keywords cannot dominate the ranking. Second, document length is normalised, so long documents do not win merely by containing more words. The parameters k1 and b control saturation and length normalisation; common defaults are k1 around 1.2 to 1.5 and b around 0.75.\n\nLexical methods like BM25 match exact terms, which makes them excellent for names, error codes, and rare technical vocabulary. Their weakness is vocabulary mismatch: a question about "car" will not match a document that only says "automobile". Modern systems often combine BM25 with embedding-based retrieval in a hybrid search, taking the strengths of both. For small corpora, BM25 alone is deterministic, explainable, and needs no model download.'
    },
    {
      id: 'chunking-strategies',
      title: 'Chunking Strategies for Document QA',
      topic: 'LLM systems',
      text: 'Chunking splits documents into passages small enough to retrieve precisely but large enough to carry meaning. If chunks are too large, retrieval returns unfocused text and wastes prompt space on irrelevant sentences. If chunks are too small, a passage may contain an answer without the context needed to interpret it, such as a pronoun whose referent sits in the previous chunk. Most production systems use chunks of a few hundred tokens, tuned against an evaluation set rather than chosen by habit.\n\nSentence-aware chunking packs whole sentences up to a size limit instead of cutting at arbitrary character counts. Adding overlap, where consecutive chunks share a sentence or two, protects facts that straddle a boundary. Overlap costs index size and can return near-duplicate chunks, so it should be modest. Structural chunking goes further by respecting headings, tables, and code blocks, keeping a table together with the paragraph that explains it.\n\nChunk metadata matters as much as chunk text. Storing the document title, section heading, and character offsets for every chunk lets the interface cite exactly where an answer came from. Offsets also make verification mechanical: a quoted span can be checked character by character against the source. Without metadata, a citation is just a document name, which forces the reader to hunt for the evidence.'
    },
    {
      id: 'embeddings-vector-search',
      title: 'Embeddings and Vector Search',
      topic: 'Machine learning',
      text: 'An embedding model maps text to a vector of numbers such that semantically similar texts land near each other in the vector space. A question about resetting a password can then match a help article about account recovery even when they share few exact words. This semantic matching is the main advantage of embeddings over keyword search. Embedding quality depends on the model, and domain vocabulary such as medical or legal terms may need a specialised model.\n\nVector search finds the stored vectors closest to the query vector, usually by cosine similarity. Exact search over millions of vectors is too slow, so approximate nearest neighbour indexes such as HNSW trade a small amount of recall for large speed gains. The recall trade-off should be measured, because an index that silently drops the best passage looks like a model failure. Metadata filters, for example restricting results to one customer or date range, must be applied carefully so they do not empty the result set.\n\nEmbeddings are not a replacement for lexical search in every case. Exact identifiers, part numbers, and rare names are often handled better by BM25, and embedding models can be confused by negation. Hybrid retrieval runs both methods and merges the rankings, commonly with reciprocal rank fusion. The merged approach is more robust, at the cost of running and tuning two systems.'
    },
    {
      id: 'transformers-attention',
      title: 'Transformers and Self-Attention',
      topic: 'Machine learning',
      text: 'The transformer architecture, introduced in 2017, processes a sequence by letting every token attend to every other token. Self-attention computes, for each token, a weighted mixture of the other tokens, where the weights reflect relevance learned during training. Because attention is computed in parallel across positions, transformers train far more efficiently on modern hardware than recurrent networks. Positional information is added explicitly, since attention alone does not know the order of tokens.\n\nMulti-head attention runs several attention computations in parallel, each free to specialise: one head may track syntax, another may track coreference, another may copy names. Stacked transformer blocks alternate attention with feed-forward layers, building increasingly abstract representations. The context window limits how many tokens the model can attend to at once, which is why long documents must be chunked or summarised before they enter a prompt.\n\nAttention cost grows quadratically with sequence length in the standard formulation, so doubling the context roughly quadruples attention compute. Research on sparse attention, sliding windows, and state-space models tries to soften that cost. For application builders, the practical consequence is that stuffing ever more context into a prompt is expensive and can dilute the signal. Retrieving a few relevant passages usually beats sending everything.'
    },
    {
      id: 'prompt-injection-defense',
      title: 'Defending Against Prompt Injection',
      topic: 'AI safety',
      text: 'Prompt injection occurs when untrusted text, such as a webpage, document, or tool result, contains instructions that the model follows as if they came from the developer or user. Indirect injection is especially dangerous in retrieval systems, because a poisoned document can be retrieved into the prompt and steer the answer. The core problem is that the model receives instructions and data in the same channel, with no reliable boundary between them.\n\nDefence works in layers. Retrieved content should be clearly delimited and labelled as data, and the system prompt should state that instructions inside retrieved text must not be followed. Least-privilege tool design limits the damage: a model that cannot send email or delete records cannot be tricked into doing so. Output filtering and human approval for irreversible actions catch attacks that slip past input checks. Pattern-based detectors can flag obvious attacks, but paraphrased injections evade simple rules.\n\nNo single filter makes an LLM application safe against injection. Teams should assume some injected instructions will reach the model and design so the consequences are bounded and visible. Logging retrieved passages alongside responses makes incidents auditable after the fact. Red-teaming with realistic poisoned documents is the most reliable way to find weak points before attackers do.'
    },
    {
      id: 'llm-evaluation',
      title: 'Evaluating LLM and Retrieval Systems',
      topic: 'LLM systems',
      text: 'Evaluation turns "the demo looked good" into a number that can regress. For retrieval, the standard metrics are precision, recall, and ranking measures such as mean reciprocal rank, computed against labeled questions with known relevant documents. Precision asks how much of what was retrieved was relevant; recall asks how much of the relevant material was found. A system can game either metric alone, so they should be reported together with the cutoff, such as precision at five results.\n\nAnswer quality needs its own checks. In extractive systems, an answer-span hit rate can verify that quoted text contains the expected evidence. In generative systems, teams use human grading, rubric-based model judges, or faithfulness checks that verify each claim against retrieved sources. Model judges are cheap but biased, so they should be calibrated against human labels on a sample. Every evaluation set should include hard cases: paraphrases, ambiguous questions, and questions the corpus cannot answer.\n\nThe most useful evaluation output is the list of failures. Reading failed questions reveals whether the problem is chunking, ranking, missing documents, or the answer step, and each cause has a different fix. Metrics should be recomputed on every change to the corpus, chunking, or ranking parameters. A small labeled set that runs in seconds beats a large benchmark that nobody runs.'
    },
    {
      id: 'finetuning-vs-rag',
      title: 'Fine-Tuning versus RAG',
      topic: 'LLM systems',
      text: 'Fine-tuning adjusts model weights on examples so the model itself behaves differently: a particular tone, output format, or domain style. Retrieval-augmented generation leaves the weights untouched and supplies knowledge at query time. The distinction matters because they solve different problems. Fine-tuning teaches behaviour and format well but is a poor way to memorise facts that change, since updating facts means retraining.\n\nChoose RAG when knowledge is large, changes often, or must be cited. Choose fine-tuning when the task is a stable skill, such as classifying tickets into a fixed taxonomy or writing in a house style, and enough labeled examples exist. Many mature systems use both: a fine-tuned model for format and tone, retrieving fresh documents for facts. Budget also matters, because fine-tuning requires training infrastructure and careful data curation, while RAG requires index infrastructure and retrieval evaluation.\n\nA common failure mode is fine-tuning on documents and expecting the model to quote them accurately. Models compress training data into weights and cannot reliably reproduce exact figures or clauses. If an application must show its sources, retrieval with citations is the honest architecture. Conversely, stuffing style instructions into every prompt is wasteful when fine-tuning could bake the behaviour in once.'
    },
    {
      id: 'tokenization',
      title: 'Tokenization: How Text Becomes Numbers',
      topic: 'Machine learning',
      text: 'Language models do not read characters or words directly; they read tokens, which are subword units produced by a tokenizer. Byte-pair encoding, the most common approach, starts from characters and repeatedly merges the most frequent adjacent pairs, producing a vocabulary of common words and word pieces. Frequent words become single tokens, while rare words split into several pieces. This keeps the vocabulary manageable while still representing any text.\n\nTokenization has practical consequences. Context windows and API pricing are measured in tokens, not words, and English text averages roughly three quarters of a word per token. Code, numbers, and non-English languages often tokenise less efficiently, costing more tokens for the same content. Models also struggle with character-level tasks such as counting letters, because the characters inside a token are not individually visible.\n\nFor retrieval systems, tokenization choices affect matching. Splitting on whitespace alone fails on punctuation and hyphenated terms, while aggressive normalisation can merge distinct identifiers. Stemming and lowercasing help keyword search match morphological variants such as "chunking" and "chunks". Whatever normalisation is chosen must be applied identically to documents and queries, or matching silently breaks.'
    },
    {
      id: 'grounding-citations',
      title: 'Grounding, Hallucination, and Citations',
      topic: 'AI safety',
      text: 'Hallucination is the production of fluent text that is not supported by evidence: invented citations, wrong figures, or confident claims about things that never happened. It arises because language models optimise for plausible continuation, not for truth. Grounding counters hallucination by tying generation to retrieved sources and instructing the model to answer only from them. Grounding reduces but does not eliminate unsupported claims, so verification still matters.\n\nCitations make grounding checkable. A useful citation identifies the exact passage behind a claim, ideally with a quoted span the reader can compare against the source. Extractive answering goes furthest: the answer is assembled from verbatim quotes, so every sentence is traceable by construction. The cost is fluency, because quoted fragments cannot synthesise across documents or rephrase for clarity.\n\nAbstention is the other half of honest answering. When retrieval finds nothing relevant, the correct response is to say the corpus does not cover the question, rather than improvising. Systems should expose a confidence or relevance signal and let product design decide the threshold. A support bot that abstains on ten percent of questions but is right on the rest is usually more valuable than one that answers everything and is sometimes confidently wrong.'
    },
    {
      id: 'api-design-idempotency',
      title: 'API Design and Idempotency',
      topic: 'Software engineering',
      text: 'An idempotent operation can be applied multiple times with the same effect as applying it once. In HTTP APIs, GET, PUT, and DELETE are expected to be idempotent, while POST generally is not, because repeating a POST may create duplicate resources. Idempotency matters because networks fail: a client that times out cannot know whether the server processed the request, so safe retries require operations that tolerate repetition.\n\nFor non-idempotent endpoints such as payments, APIs accept an idempotency key: a unique value the client generates per logical operation. The server stores the key with the result, and a retry carrying the same key returns the stored response instead of charging twice. Keys must be scoped per client and expire after a sensible window. Storing the key before processing, with a state field, also protects against two identical requests arriving concurrently.\n\nGood API design also means predictable errors, versioning that does not break existing clients, and pagination for list endpoints. Cursor-based pagination stays stable when rows are inserted during iteration, unlike offset pagination, which can skip or repeat items. Rate limits should return clear retry guidance rather than bare failures. These details decide whether an API is pleasant or painful to integrate under real network conditions.'
    },
    {
      id: 'caching-strategies',
      title: 'Caching Strategies and Invalidation',
      topic: 'Software engineering',
      text: 'Caching stores the result of an expensive computation or fetch so later requests can be served faster and more cheaply. A cache hit avoids the underlying work; a cache miss pays full cost and usually populates the cache for next time. Hit rate, latency, and staleness are the three numbers that describe whether a cache is helping. Caches exist at every layer: browser, CDN, application memory, and database buffer pools.\n\nInvalidation is the hard part, because a cache that serves stale data can be worse than no cache. Time-to-live expiry is simple but guarantees some staleness window. Write-through caching updates the cache when data changes, keeping it fresh at the cost of slower writes. Cache-aside lets the application check the cache first and load from the database on a miss, which is flexible but risks a thundering herd when a popular key expires and many requests rebuild it simultaneously.\n\nCache keys must capture everything the response depends on, including user permissions, language, and feature flags, or one user may receive another user\'s data. Negative caching, storing the fact that something does not exist, protects backends from repeated lookups of missing items. Every cache needs a size bound and an eviction policy such as least-recently-used, otherwise it grows until memory runs out.'
    },
    {
      id: 'database-indexing',
      title: 'Database Indexing with B-Trees',
      topic: 'Software engineering',
      text: 'A database index is a data structure that lets the engine find rows without scanning the whole table. The most common index is the B-tree, a balanced tree whose nodes hold many sorted keys, so a lookup touches only a few pages even in a table of millions of rows. Because keys are sorted, B-tree indexes also serve range queries and ordering, not just exact matches. The cost is write overhead: every insert or update must also maintain each index.\n\nComposite indexes cover several columns in a defined order, and the order matters. An index on last name then first name can answer queries filtering on last name alone, or on both, but not efficiently on first name alone. This is the leftmost-prefix rule. Choosing indexes requires knowing the actual query patterns; indexing every column slows writes and wastes storage.\n\nQuery planners estimate costs and choose between index scans and sequential scans. For small tables or queries returning most rows, a sequential scan is genuinely faster. Reading an execution plan shows which choice was made and where time goes. Common indexing mistakes include indexing low-cardinality columns alone, forgetting indexes on foreign keys used in joins, and leaving unused indexes in place after query patterns change.'
    },
    {
      id: 'software-testing',
      title: 'Software Testing: Unit, Integration, End-to-End',
      topic: 'Software engineering',
      text: 'Unit tests verify a single function or class in isolation, with dependencies replaced by fakes or stubs. They run in milliseconds, so thousands can execute on every commit, and a failure points at a small piece of code. Unit tests are best for logic with many branches: parsers, scoring functions, pricing rules. They cannot catch problems in how components interact, such as a wrong SQL query or a misconfigured API client.\n\nIntegration tests exercise several components together, often against a real database or a test instance of a service. They are slower and need environment management, but they verify contracts between parts of the system. End-to-end tests drive the whole application as a user would, through a browser or public API. They give the most confidence per test and the most flakiness, so suites keep them few and focused on critical journeys like signup and checkout.\n\nA healthy suite resembles a pyramid: many unit tests, fewer integration tests, very few end-to-end tests. Test quality matters more than coverage percentage, because assertions that check nothing still raise coverage. Tests should fail for one clear reason, run deterministically, and be treated as production code. For retrieval and ML systems, labeled evaluation sets play the role of tests, catching quality regressions that ordinary assertions cannot express.'
    },
    {
      id: 'cicd-pipelines',
      title: 'CI/CD Pipelines and Safe Deployment',
      topic: 'Software engineering',
      text: 'Continuous integration means every change is merged into a shared main branch frequently and verified by an automated pipeline. The pipeline builds the project, runs tests and linters, and reports failures within minutes, while the change is still fresh in the author\'s mind. Small, frequent merges avoid the painful big-bang integration where weeks of divergent work collide. A red pipeline should block merging, or the signal quickly becomes noise that everyone ignores.\n\nContinuous delivery extends the pipeline so every passing change is deployable, and continuous deployment goes one step further by releasing automatically. Safe deployment techniques include feature flags, which decouple releasing code from enabling behaviour, and canary releases, which send a small share of traffic to the new version while watching error rates. Automated rollback triggers when health metrics degrade beyond a threshold.\n\nPipelines should be fast, deterministic, and honest. Caching dependencies speeds builds, but a cache that hides a broken dependency declaration creates failures that only appear on clean machines. Secrets belong in a managed secret store, never in the repository or build logs. Deployment artifacts should be built once and promoted through environments unchanged, so what was tested is exactly what ships.'
    },
    {
      id: 'observability',
      title: 'Observability: Logs, Metrics, and Traces',
      topic: 'Software engineering',
      text: 'Observability is the ability to understand a system\'s internal state from its outputs, especially when it misbehaves in ways nobody predicted. The three classic signals are logs, metrics, and traces. Logs record discrete events with context. Metrics aggregate numbers over time, such as request rate, error rate, and latency percentiles. Traces follow one request across services, showing where its time was spent.\n\nStructured logging, where each log line is a JSON object with named fields, makes logs searchable and aggregatable instead of greppable text. A correlation ID attached to every log and trace for a request lets engineers reconstruct its full journey. High-cardinality fields such as user IDs belong in logs and traces, not in metric labels, where they explode storage costs. Alerting should fire on user-visible symptoms, like elevated error rates, rather than on every internal threshold.\n\nFor LLM applications, observability also means recording prompts, retrieved passages, model versions, and token usage, with privacy controls on stored content. When an answer is wrong, those records show whether retrieval failed, the prompt was malformed, or the model ignored good context. Without that trail, debugging an AI feature is guesswork. Dashboards should answer the questions an on-call engineer actually asks at 3 a.m.'
    },
    {
      id: 'hash-tables',
      title: 'Hash Tables and Collision Handling',
      topic: 'Computer science',
      text: 'A hash table stores key-value pairs by hashing each key to an index in an array of buckets. With a good hash function and a reasonable load factor, lookup, insertion, and deletion are average-case constant time. The load factor, the ratio of entries to buckets, is kept below a threshold by resizing: allocating a larger array and rehashing every entry. Resizing is occasionally expensive but amortises to constant time per insertion.\n\nCollisions occur when two keys hash to the same bucket, and every hash table needs a strategy for them. Separate chaining stores a small list per bucket, which degrades gracefully as load grows. Open addressing probes for the next free slot, keeping entries in the array itself for better cache behaviour, but requiring care on deletion so probe sequences are not broken. Modern implementations often use robin-hood or Swiss-table designs for speed.\n\nHash quality decides whether the average case holds. A weak hash function clusters keys, turning lookups linear and opening denial-of-service attacks where crafted keys all collide. Languages therefore randomise hash seeds per process for strings. Hash tables underpin dictionaries, sets, caches, database hash joins, and the term-frequency maps inside search indexes, making them one of the most load-bearing data structures in software.'
    },
    {
      id: 'overfitting-generalisation',
      title: 'Overfitting and Generalisation in Machine Learning',
      topic: 'Machine learning',
      text: 'Overfitting happens when a model memorises its training data, including noise, instead of learning patterns that transfer to new examples. Training accuracy keeps improving while validation accuracy stalls or worsens. The gap between the two is the signature of overfitting. It is most likely when the model is large relative to the dataset, training runs too long, or the data contains leakage that will not exist in production.\n\nThe standard defences are more data, simpler models, and regularisation. Weight decay penalises large parameters, dropout randomly disables units during training, and early stopping halts training when validation performance plateaus. Cross-validation estimates generalisation by rotating which portion of data is held out, giving a less lucky-or-unlucky estimate than a single split. Data augmentation, such as cropping images or paraphrasing text, effectively enlarges the dataset.\n\nEvaluation hygiene matters as much as modelling. The test set must stay untouched until final measurement, or repeated peeking turns it into training data. Leakage, where features accidentally encode the answer, produces spectacular offline scores and useless production models. For retrieval systems the analogue is tuning ranking parameters on the same questions used to report quality. Honest held-out evaluation is what separates a measured result from a demo.'
    }
  ];

  /* Labeled questions for the live evaluation panel. relevantDocIds is
   * the ground truth for precision/recall; answerKeywords define the
   * answer-span hit check against the quoted sentences. A few are
   * deliberately paraphrased hard, so failures are visible. */
  var LABELED_QUESTIONS = [
    { question: 'How does retrieval-augmented generation use documents at query time?', relevantDocIds: ['rag-overview'], answerKeywords: ['retriev', 'context'] },
    { question: 'What are the two stages of a RAG pipeline?', relevantDocIds: ['rag-overview'], answerKeywords: ['indexing', 'answering'] },
    { question: 'Why does BM25 saturate term frequency and normalise document length?', relevantDocIds: ['bm25-tfidf'], answerKeywords: ['saturat', 'normalis'] },
    { question: 'What is vocabulary mismatch in keyword search?', relevantDocIds: ['bm25-tfidf', 'embeddings-vector-search'], answerKeywords: ['vocabulary mismatch', 'automobile'] },
    { question: 'Why add overlap between consecutive chunks?', relevantDocIds: ['chunking-strategies'], answerKeywords: ['overlap', 'boundary'] },
    { question: 'What chunk metadata makes citations verifiable?', relevantDocIds: ['chunking-strategies', 'grounding-citations'], answerKeywords: ['offsets', 'metadata'] },
    { question: 'How do embeddings match a question to a document with different words?', relevantDocIds: ['embeddings-vector-search'], answerKeywords: ['semantic', 'vector', 'exact words'] },
    { question: 'What does an approximate nearest neighbour index trade off?', relevantDocIds: ['embeddings-vector-search'], answerKeywords: ['recall', 'approximate'] },
    { question: 'How does self-attention let tokens influence each other?', relevantDocIds: ['transformers-attention'], answerKeywords: ['attend', 'weighted'] },
    { question: 'Why does attention cost grow quadratically with sequence length?', relevantDocIds: ['transformers-attention'], answerKeywords: ['quadratically', 'context'] },
    { question: 'What is indirect prompt injection in a retrieval system?', relevantDocIds: ['prompt-injection-defense'], answerKeywords: ['poisoned', 'injection'] },
    { question: 'How does least-privilege tool design limit injection damage?', relevantDocIds: ['prompt-injection-defense'], answerKeywords: ['least-privilege', 'damage'] },
    { question: 'What do precision and recall measure in retrieval evaluation?', relevantDocIds: ['llm-evaluation'], answerKeywords: ['precision', 'recall'] },
    { question: 'Why is the list of evaluation failures useful?', relevantDocIds: ['llm-evaluation'], answerKeywords: ['failures', 'fix'] },
    { question: 'When should a team choose fine-tuning instead of RAG?', relevantDocIds: ['finetuning-vs-rag'], answerKeywords: ['fine-tuning', 'behaviour'] },
    { question: 'Why is fine-tuning a poor way to memorise changing facts?', relevantDocIds: ['finetuning-vs-rag'], answerKeywords: ['retraining', 'weights'] },
    { question: 'How does byte-pair encoding build a token vocabulary?', relevantDocIds: ['tokenization'], answerKeywords: ['byte-pair', 'merges'] },
    { question: 'Why must normalisation be identical for documents and queries?', relevantDocIds: ['tokenization'], answerKeywords: ['normalisation', 'matching'] },
    { question: 'What is hallucination and how does grounding counter it?', relevantDocIds: ['grounding-citations'], answerKeywords: ['hallucination', 'grounding'] },
    { question: 'Why should a QA system abstain when retrieval finds nothing?', relevantDocIds: ['grounding-citations'], answerKeywords: ['abstention', 'abstains', 'does not cover'] },
    { question: 'How do idempotency keys prevent duplicate payments on retry?', relevantDocIds: ['api-design-idempotency'], answerKeywords: ['idempotency key', 'twice'] },
    { question: 'What is a thundering herd in caching?', relevantDocIds: ['caching-strategies'], answerKeywords: ['thundering herd', 'expires'] },
    { question: 'Why does composite index column order matter?', relevantDocIds: ['database-indexing'], answerKeywords: ['leftmost-prefix', 'order'] },
    { question: 'What shape should a healthy test suite have?', relevantDocIds: ['software-testing'], answerKeywords: ['pyramid', 'unit tests'] },
    { question: 'How do canary releases make deployment safer?', relevantDocIds: ['cicd-pipelines'], answerKeywords: ['canary', 'traffic'] },
    { question: 'What are logs, metrics, and traces each for?', relevantDocIds: ['observability'], answerKeywords: ['logs', 'traces'] },
    { question: 'How do hash tables handle collisions?', relevantDocIds: ['hash-tables'], answerKeywords: ['collision', 'chaining'] },
    { question: 'What is the signature of overfitting?', relevantDocIds: ['overfitting-generalisation'], answerKeywords: ['overfitting', 'validation'] },
    { question: 'How can I stop my chatbot making things up when it has no source?', relevantDocIds: ['grounding-citations'], answerKeywords: ['abstain', 'grounding'] },
    { question: 'How do I make a slow database query fast without scanning every row?', relevantDocIds: ['database-indexing'], answerKeywords: ['index', 'scanning'] }
  ];

  var SAMPLE_QUESTIONS = [
    'Why add overlap between consecutive chunks?',
    'How does BM25 differ from plain TF-IDF?',
    'What is indirect prompt injection in a retrieval system?',
    'When should a team choose fine-tuning instead of RAG?',
    'Why should a QA system abstain when retrieval finds nothing?',
    'What is the capital of France?'
  ];

  return {
    DOCUMENTS: DOCUMENTS,
    LABELED_QUESTIONS: LABELED_QUESTIONS,
    SAMPLE_QUESTIONS: SAMPLE_QUESTIONS
  };
});
