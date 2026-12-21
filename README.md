# LLM Projects

Live LLM engineering projects by **Adventurer** — AI & Software Engineer (LLMs, DSA & Machine Learning), open to remote roles and relocation abroad.

One live project per day, each with a working demo, source code, measured evaluation, and an honest statement of limits.

## Projects

| # | Project | What it proves | Live demo |
|---|---------|----------------|-----------|
| 1 | [Prompt Injection & AI Safety Lab](prompt-injection-ai-safety-lab/) | LLM security engineering: attack detection across 7 categories, highlighted findings, risk scoring, sanitization, measured evaluation (85.7% F1 on 56 labeled examples) | [Live demo](https://llm-projects-phi.vercel.app/prompt-injection-ai-safety-lab/) |
| 2 | [Cited-QA Document Intelligence](cited-qa-document-intelligence/) | RAG retrieval core without generation: chunking with overlap, BM25 over an 18-document bundled corpus, verbatim cited answers, abstention, measured evaluation (100% recall, MRR 1.00, 96.7% answer-span hit rate on 30 labeled questions) | Demo in repo (not deployed yet) |

| 3 | [Resume–Job Matcher](resume-job-matcher/) | Lexical resume–job matching without an LLM: 87-skill taxonomy with aliases and boundary-safe extraction, hybrid weighted skill-overlap + TF-IDF cosine score with breakdown, keyword gaps, hand-labelled ranking evaluation (87.5% top-1, MRR 0.938, precision@3 79.2% on 8 labelled jobs) | https://resume-job-matcher-flame.vercel.app/ |

| 4 | [BPE Tokenizer From Scratch](bpe-tokenizer/) | Byte-level BPE trained live in-browser on a 22,375-byte bundled corpus: merge table in rank order, vocab growth, encode/decode round-trip, fertility/compression vs char and word baselines, held-out comparison (500 merges: 2.115 chars/token, fertility 3.125 held-out vs 1.216 on-corpus), 17 labelled checks | https://bpe-tokenizer-woad.vercel.app/ |
| 5 | [ReAct Agent Simulator](react-agent-simulator/) | Deterministic rule-based simulation of the ReAct agent loop (no LLM): Thought/Action/Observation trace, 4 from-scratch tools, step budgets, abstention, measured evaluation (96.0%, 24/25 hand-labelled tasks, failure shown) | https://react-agent-simulator.vercel.app/ |
| 6 | [Naive Bayes Sentiment Classifier](sentiment-classifier/) | Multinomial Naive Bayes from scratch: tokenizer, Laplace smoothing with live alpha control, log-space scoring, per-word contribution explanations, seeded stratified split, confusion matrix + per-class/macro P/R/F1 + majority baseline + alpha sweep + failures shown; trained on a bundled synthetic template-generated dataset of 240 reviews (labelled as such, accuracy inflated vs real reviews), measured 85.4% accuracy / 0.854 macro F1 at alpha=1 on 48 held-out reviews vs 50.0% baseline, best alpha 0.01–0.1 at 95.8% | https://sentiment-classifier-eight.vercel.app/ |

## Connect

- GitHub: https://github.com/Adventureronline
- LinkedIn: https://www.linkedin.com/in/adventurer-b86841457/
