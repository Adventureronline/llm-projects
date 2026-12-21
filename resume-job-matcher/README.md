# Resume–Job Matcher

**How well does this resume match this job — measured, not vibes.**

Browser-only **lexical** resume–job matching, built by **Adventurer** — AI & Software Engineer (LLMs, DSA & Machine Learning), open to remote roles and relocation abroad. Project 3 in the [LLM Projects](../) series.

> **Honest label:** there is **no LLM and no semantic model** in this project. Matching is exact-term: a hand-written skill taxonomy with aliases, weighted skill overlap, and TF-IDF cosine similarity. It cannot tell whether you are actually good at the skills you name, it misses synonyms outside the alias list, and the evaluation below shows exactly where that breaks. Nothing you paste leaves the page — there are no network calls.

## What it does

- **Two textareas + sample pickers** — 8 fictional sample resumes (ML engineer, backend, frontend, data analyst, DevOps, mobile, full-stack, data engineer) and 8 sample job descriptions. The page preloads the deliberately ambiguous pair (ML resume vs. "AI Product Engineer" job) so a result — and its limits — are visible immediately. Analysis updates as you type.
- **Skill extraction against a bundled taxonomy** — 87 skills in 8 categories (Languages, Frontend, Backend, Data & ML, Databases, Cloud & DevOps, Mobile, Tools & Practices), each with alias surface forms: JS = JavaScript, k8s = Kubernetes, ML = machine learning, postgres = PostgreSQL, sklearn = scikit-learn. Matching is case-insensitive with strict boundaries, so "Java" never matches inside "JavaScript", "C" never matches inside "C++"/"C#", "JS" never matches inside "Node.js", and tricky names ("C++", "Node.js", "CI/CD", "A/B Testing") match literally. Bare "Go" and "rest" are deliberately *not* matched (ordinary English words); "Golang" and "REST APIs" are.
- **Hybrid match score with breakdown** — `score = 0.65 × weighted skill overlap + 0.35 × TF-IDF cosine similarity`. A job skill's weight is `1 + ln(mentions in the job)`, so repeatedly emphasised skills count more, with saturation. TF-IDF uses sublinear term frequency (`1 + ln tf`), light stemming, stopword/boilerplate removal, and IDF from the bundled sample corpus plus the two documents being compared. Both components, their weights, and their contributions are shown as bars — no single opaque number. If a job mentions no taxonomy skills, the score falls back to text similarity alone and says so.
- **Matched / missing / extra skill chips**, grouped by category with mention counts on each side.
- **Keyword gap suggestions** — the job's highest TF-IDF terms (lightly stemmed, outside the taxonomy) absent from the resume, each with templated honest advice: name it only if it truly describes your experience, with a concrete example; lexical matchers reward the word, interviewers ask about the work.
- **Live labelled evaluation panel** — the 8 sample jobs double as a hand-labelled ranking task (relevant shortlist + expected-best resume per job, labelled from role intent, not tuned to output). Top-1 accuracy, MRR, and Precision@3 are computed in the browser from the same code path as the matcher, failures are listed, and every per-job ranking is tabled.

Preloaded example, as measured: ML-engineer resume vs. AI Product job scores **50.6%** (weighted skill overlap 65.1%, coverage 7 of 11 job skills, TF-IDF cosine 0.237), missing React, TypeScript, Node.js and REST APIs.

## Architecture

Vanilla HTML/CSS/JS. No frameworks, no CDNs, no external fonts, no network calls, no API keys. Everything runs client-side.

| File | Role |
|------|------|
| `index.html` | Page structure: matcher, evaluation, how-it-works, honest limits |
| `styles.css` | Dark smoke theme with red accent (`#e5484d`), responsive, accessible |
| `core.js` | UMD core module (browser + Node): tokenizer/stemmer, boundary-safe skill extraction, IDF/TF-IDF/cosine, hybrid matching, keyword gaps, ranking evaluation |
| `data.js` | UMD data module: 87-skill taxonomy with aliases, 8 sample resumes, 8 hand-labelled sample jobs |
| `app.js` | Browser UI; renders via `textContent`/DOM nodes only (no `innerHTML` with user or sample text) |
| `tests/core.test.js` | 19 Node tests (`node --test tests/core.test.js`) |

Pipeline: resume + job text → taxonomy skill extraction (aliases, boundaries) → weighted skill overlap → TF-IDF vectors (IDF from sample corpus + the pair) → cosine similarity → hybrid score with breakdown → matched/missing/extra chips → keyword gaps → labelled ranking evaluation.

## Measured evaluation

Computed from the 8 hand-labelled jobs in `data.js`, each ranking all 8 sample resumes (same code path as the live panel; verified by running the core in Node):

| Metric | Value | Definition |
|--------|-------|------------|
| Top-1 accuracy | **87.5%** (7/8) | Expected-best resume ranked first |
| MRR | **0.938** (0.9375) | Mean reciprocal rank of the expected-best resume |
| Precision@3 | **79.2%** (0.7917) | Labelled-relevant resumes among the top 3, averaged per job |

Per-job results (scores are the hybrid score):

| Job | Expected best | Ranked first | Expected rank | Precision@3 |
|-----|---------------|--------------|---------------|-------------|
| Machine Learning Engineer — NLP Platform | ML engineer | ML engineer (0.884) | 1 | 100% |
| Senior Backend Engineer — Payments | Backend | Backend (0.810) | 1 | 66.7% |
| Frontend Engineer — Design Systems | Frontend | Frontend (0.838) | 1 | 66.7% |
| Data Analyst — Product Analytics | Data analyst | Data analyst (0.820) | 1 | 100% |
| DevOps Engineer — Cloud Platform | DevOps | DevOps (0.793) | 1 | 66.7% |
| Mobile Engineer — Consumer App | Mobile | Mobile (0.864) | 1 | 33.3% |
| Full-Stack Engineer — SaaS Product | Full-stack | Full-stack (0.903) | 1 | 100% |
| AI Product Engineer — LLM Features (ambiguous) | Full-stack | **ML engineer (0.510)** | **2** | 100% |

Precision@3 needs context: several jobs label only 2 relevant resumes, so a perfect top-3 still caps at 66.7% (and the mobile job's labelled-relevant frontend resume ranked 4th, giving 33.3%). It is reported as measured rather than redefined to look better.

**The one failure is the deliberately ambiguous job.** "AI Product Engineer" is labelled for the full-stack resume — the hiring intent in the text is a product engineer shipping LLM features in React/TypeScript/Node.js — but the description repeats LLM/RAG/prompt vocabulary heavily, and lexical matching overweights that repetition: the ML resume ranks first (0.510) ahead of the full-stack resume (0.369). A human reads the emphasis ("most of your shipped code is product code"); a term counter cannot. That is the known ceiling of lexical matching, shown rather than tuned away — the labels were not adjusted after measuring.

Corpus size: 87 taxonomy skills · 8 resumes (78–92 words each) · 8 jobs (59–107 words each) · 374 indexed terms in the sample-corpus IDF.

## Honest limits

- **Lexical only.** No embeddings, no LLM, no semantic understanding. "Built recommendation systems" will not match "ranking models" unless they share terms or taxonomy skills. Synonyms outside the alias list are invisible.
- **Taxonomy-bound.** Skills outside the bundled 87 are not extracted at all, and alias choices are judgement calls (e.g. "React" is also extracted from "React Native"; bare "Go"/"rest" are not matched).
- **Presence ≠ proficiency.** Mentions are counted; depth, recency, seniority, and truth are not verified. The score can be gamed by keyword stuffing — sublinear TF and mention-weight saturation blunt it, they do not stop it. Hence the gap advice: only add a term if it is true, with evidence.
- **Emphasis is crude.** Repetition is the only importance signal, as the ambiguous-job failure demonstrates.
- **Small labelled set.** 8 jobs × 8 fictional resumes measure this demo, not hiring quality. Real evaluation needs many real, consented resume–job pairs with outcome labels; these metrics would not transfer without re-labelling.
- **Not a hiring tool.** A score like this should never screen people in or out on its own — at best it is a checklist for a human conversation.

A production system would keep this explainable core (taxonomy, breakdown, gaps, labelled evaluation) and add embedding-based semantic matching, proficiency/recency signals, and fairness auditing on real data.

## Run locally

No build step. Either open `index.html` in a browser, or serve the folder:

```bash
cd resume-job-matcher
python3 -m http.server 8000
# then visit http://localhost:8000
```

Run the tests (Node 18+):

```bash
node --test tests/core.test.js
# 19 tests: tokenize/stem, alias extraction incl. C++/Node.js boundaries
# and false-positive avoidance, cosine properties, hybrid score bounds
# and breakdown sums, matched/missing/extra partition, keyword gaps,
# evaluation math and measured-metric regression guards
```

## Connect

- GitHub: https://github.com/Adventureronline (repository: https://github.com/Adventureronline/llm-projects)
- LinkedIn: https://www.linkedin.com/in/adventurer-b86841457/
