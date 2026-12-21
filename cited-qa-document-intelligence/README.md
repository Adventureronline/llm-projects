# Cited-QA Document Intelligence

**Ask documents. Get answers with receipts.**

Browser-only **extractive** question answering over a bundled corpus, built by **Adventurer** — AI & Software Engineer (LLMs, DSA & Machine Learning), open to remote roles and relocation abroad. Project 2 in the [LLM Projects](../) series.

> **Honest label:** there is **no LLM generation** in this project. The answer is assembled from verbatim quotes retrieved from the bundled documents, each with a citation. It is the retrieval-and-grounding core of a RAG system, demonstrated without a generative model — so it can never state a claim its source did not make, and it abstains when the corpus has no answer.

## What it does

- **Bundled corpus** — 18 short documents on AI and software engineering (RAG, BM25, chunking, embeddings, transformers, prompt injection, evaluation, fine-tuning, tokenization, grounding, API idempotency, caching, database indexing, testing, CI/CD, observability, hash tables, overfitting), written for this demo: 3,715 words total.
- **Chunking with overlap** — sentence-aware chunks of up to 70 words; consecutive chunks share trailing sentences (up to 18 words of overlap) so facts that straddle a boundary stay retrievable. 75 chunks, each with document title, chunk index, and exact character offsets. Chunk text is always a verbatim slice of the source.
- **BM25 retrieval** — lexical ranking (k1 = 1.5, b = 0.75) over stemmed, stopword-filtered terms, with a small title boost. Retrieved chunks are shown ranked, with BM25 scores, matched terms, and term highlighting.
- **Extractive cited answers** — sentences inside retrieved chunks are scored by idf-weighted query-term overlap (requiring at least two matched terms when available, deduplicating spans shared by overlapping chunks). The best sentences are quoted verbatim, each cited as `[Document title, chunk N]` and linked to the source passage. Character offsets let anyone verify a quote mechanically.
- **Abstention** — a question with no matching passage (try *"What is the capital of France?"*) returns an explicit "no supporting passage" instead of an invented answer.
- **Live evaluation panel** — precision, recall, MRR, and answer-span hit rate computed in the browser from 30 hand-labeled questions, with failures listed and per-question results tabled.

## Architecture

Vanilla HTML/CSS/JS. No frameworks, no CDNs, no external fonts, no network calls, no API keys. Everything runs client-side; nothing leaves the page.

| File | Role |
|------|------|
| `index.html` | Page structure: ask, evaluation, corpus, how-it-works |
| `styles.css` | Dark smoke theme with red accent, responsive, accessible |
| `core.js` | UMD core module (browser + Node): tokenizer/stemmer, sentence splitting, chunking, BM25 index/search, extractive answering, evaluation, highlighting |
| `corpus.js` | UMD data module: 18 documents, 30 labeled questions, sample questions |
| `app.js` | Browser UI; renders via `textContent`/DOM nodes only (no `innerHTML` with user or corpus text) |
| `tests/core.test.js` | 15 Node tests (`node --test tests/core.test.js`) |

Pipeline: documents → sentence-aware chunks (overlap, offsets) → BM25 index → top-k chunks → sentence scoring → verbatim quoted answer with citations → evaluation against labeled questions.

## Measured evaluation

Computed from the 30 labeled questions in `corpus.js`, retrieving the top 5 chunks per question (same code path as the live panel; verified by running the core in Node):

| Metric | Value | Definition |
|--------|-------|------------|
| Precision (document-level) | **52.4%** | Relevant documents ÷ unique documents among the top-5 chunks, averaged per question |
| Recall | **100%** | Labeled relevant documents retrieved ÷ total labeled relevant |
| MRR | **1.00** | Mean reciprocal rank of the first relevant chunk — the top chunk was relevant for every labeled question |
| Answer-span hit rate | **96.7%** (29/30) | A quoted answer sentence contains at least one expected evidence keyword |

Precision needs context: most labeled questions have exactly one relevant document, while the top-5 chunks typically span two or more documents, so precision is capped well below 100% even when ranking is perfect (MRR 1.00, recall 100%). It is reported as measured rather than redefined to look better.

**The one failure** is deliberate and instructive: *"How can I stop my chatbot making things up when it has no source?"* retrieves the right document first, but the quoted sentences miss the expected abstention evidence because the paraphrase shares few terms with the source wording. That is the known ceiling of lexical retrieval — vocabulary mismatch — and exactly what embedding-based or hybrid retrieval exists to fix.

Corpus/index size: 18 documents · 3,715 words · 75 chunks · 1,064 indexed terms.

## Honest limits

- **Extractive, not generative.** Answers are quoted fragments. There is no synthesis across documents, no rephrasing, and no reasoning beyond term matching.
- **Bundled corpus only.** No document upload; the system knows only the 18 included documents and abstains outside them.
- **Lexical matching.** BM25 with light stemming misses paraphrases and synonyms ("car" vs "automobile"). No embeddings, no reranking.
- **Small labeled set.** 30 hand-written questions measure this corpus, not general QA quality. Metrics would not transfer to a different corpus without re-labeling.
- A production RAG system would keep this retrieval/citation/evaluation core and add hybrid (lexical + embedding) search, a reranker, and a generative model constrained to the retrieved passages.

## Run locally

No build step. Either open `index.html` in a browser, or serve the folder:

```bash
cd cited-qa-document-intelligence
python3 -m http.server 8000
# then visit http://localhost:8000
```

Run the tests (Node 18+):

```bash
node --test tests/core.test.js
# 15 tests: chunking, overlap, offsets, BM25 ranking, citation spans,
# abstention, highlighting, evaluation math and measured-metric guards
```

## Connect

- GitHub: https://github.com/Adventureronline (repository: https://github.com/Adventureronline/llm-projects)
- LinkedIn: https://www.linkedin.com/in/adventurer-b86841457/
