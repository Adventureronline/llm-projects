# BPE Tokenizer From Scratch

**Train a byte-pair-encoding tokenizer live in your browser — and measure exactly how far a toy vocabulary is from a production one.**

Browser-only byte-level BPE, built by **Adventurer** — AI & Software Engineer (LLMs, DSA & Machine Learning), open to remote roles and relocation abroad. Project 4 in the [LLM Projects](../) series.

**Live demo:** _to be added at deploy_

> **Honest label:** this is the real BPE algorithm at toy scale. The corpus is **22,375 bytes** (12 hand-written paragraphs about AI/software plus 128 deterministic template-generated sentences, assembled in `data.js` — not scraped, not downloaded), and the vocabulary caps at **756 tokens** (256 bytes + 500 merges). Production tokenizers train on gigabytes and ship 50k–200k-token vocabularies. There is **no pre-tokenization regex** (GPT-4 splits text before BPE), so merges cross spaces and punctuation freely. Fertility numbers below are corpus-specific and are reported on held-out text precisely because training-text numbers flatter the tokenizer. Nothing you paste leaves the page — there are no network calls.

## What it proves

- Byte-level BPE implemented from scratch in dependency-free vanilla JS: UTF-8 byte base vocabulary, pair counting, merge learning with deterministic tie-breaking, rank-order encoding, byte-concatenation decoding.
- The core guarantee of byte-level tokenization — `decode(encode(x)) === x` for **any** Unicode string, with no unknown token — verified live in the page and in tests (emoji, ZWJ sequences, flags, CJK, combining marks, CRLF, control characters, empty input).
- Honest measurement discipline: held-out evaluation, character/word baselines, hand-labelled checks with hand-derived expectations, and published failures/limits instead of a single flattering number.

## Features

- **Live training** — merges slider (0–500); training recomputes in the browser (naive recount, O(merges × corpus tokens)) and reports its own measured training time, vocab size, corpus token count, chars/token, and corpus fertility.
- **Merge visualisation** — full merge table in rank order (pair, resulting token with whitespace made visible — `␣` space, `⏎` newline, `⇥` tab, `\xNN` raw byte — new id, pair count at merge time, corpus tokens after), plus vocabulary-growth / corpus-compression bars sampled every 50 merges.
- **Encode/decode playground** — paste any text (4 presets: English, source code, Unicode + emoji, numbers) and see token chips (piece + id, learned merges outlined), token/char/word counts, fertility, chars/token, compression vs the character baseline and the word baseline, the decoded text, and a live exact round-trip ✓/✗ check. Rendering is `textContent`/DOM only.
- **Held-out merges comparison** — token count, chars/token, and fertility on a hand-written sample that is **not in the training corpus**, at 0/50/100/200/400/500 merges (one training run, merge prefixes evaluated — valid because BPE merges are learned sequentially), as a table and bars.
- **Labelled checks panel** — 17 live checks: 10 exact round-trips, hand-verified first/second merges on the tiny corpus `"ababab"` (`"ab"` ×3, then `"abab"` ×2, then training stops), rank-order encoding, determinism, vocab accounting (`256 + merges`), and zero-merges = raw UTF-8 bytes. Failures are listed by name.

## How it works

1. **Bytes first.** Text is UTF-8-encoded (`TextEncoder`); every byte is a token, ids 0–255. Any string in any script is representable before any merge is learned.
2. **Count pairs, merge the winner, repeat.** Training scans the corpus token sequence, counts adjacent pairs, merges the most frequent pair into a new token (id 256, 257, …), and records rank + count. Ties go to the lexicographically smallest pair of ids. Training stops early if no pair occurs at least twice, so actual merges can be below the requested count on tiny inputs. The ranked merge list *is* the tokenizer.
3. **Encode by rank.** New text starts as bytes; the lowest-rank merge present is applied to all its non-overlapping occurrences, then the next, until no known pair remains.
4. **Decode by concatenation.** Token bytes are joined and UTF-8-decoded (`TextDecoder`). Out-of-vocabulary ids throw instead of being silently guessed.
5. **Measure.** Fertility = tokens/word, chars/token over Unicode code points, baselines = 1 token/character and 1 token/word (the word baseline cannot represent unseen words at all — the comparison is about count, not power).

| Operation | Cost |
|---|---|
| Training (naive recount) | O(merges × corpus tokens) |
| Encoding (rank scan per round) | O(merges × input bytes) worst case |
| Decoding | O(input bytes) |
| Memory | O(corpus tokens + vocabulary bytes) |

## Architecture

Vanilla HTML/CSS/JS. No frameworks, no CDNs, no external fonts, no network calls, no API keys. Everything runs client-side.

| File | Role |
|---|---|
| `index.html` | Page structure: training, merges, playground, held-out comparison, checks, how-it-works, honest limits |
| `styles.css` | Dark smoke theme with red accent (`#e5484d`), responsive, accessible |
| `core.js` | UMD core module (browser `window.BPECore` + Node): byte conversion, pair counting, merge training, rank-order encode, decode, readable pieces, stats, merges comparison, labelled checks |
| `data.js` | UMD data module: bundled corpus (hand-written paragraphs + template sentences), held-out sample, playground presets |
| `app.js` | Browser UI; renders via `textContent`/DOM nodes only |
| `tests/core.test.js` | 20 Node tests (`node --test tests/core.test.js`) |

## Measured metrics

All numbers below were produced by running this exact `core.js`/`data.js` in Node (the same code the page runs). Corpus: **22,375 chars/bytes** (pure ASCII by construction), **3,376 words**. Held-out sample: **423 chars, 64 words**, not present in the corpus (a test asserts this). Training 500 merges took **~340–380 ms** in Node on the build machine; the page measures and displays its own training time in your browser.

Held-out sample vs training corpus, by merges learned:

| Merges | Vocab | Held-out tokens | Held-out chars/token | Held-out fertility | Corpus tokens | Corpus chars/token | Corpus fertility |
|---:|---:|---:|---:|---:|---:|---:|---:|
| 0 | 256 | 423 | 1.000 | 6.609 | 22,375 | 1.000 | 6.628 |
| 50 | 306 | 292 | 1.449 | 4.563 | 13,657 | 1.638 | 4.045 |
| 100 | 356 | 255 | 1.659 | 3.984 | 11,185 | 2.000 | 3.313 |
| 200 | 456 | 225 | 1.880 | 3.516 | 8,627 | 2.594 | 2.555 |
| 400 | 656 | 209 | 2.024 | 3.266 | 5,363 | 4.172 | 1.589 |
| 500 | 756 | 200 | 2.115 | 3.125 | 4,106 | 5.449 | 1.216 |

Read the two fertility columns against each other: at 500 merges the tokenizer looks production-grade on its own training text (1.216 tokens/word, near the ~1.3 of a real English tokenizer) and is nowhere near it on held-out text (**3.125**). That gap — memorised merges plus template repetition — is why this project measures on held-out text, and it is the single most instructive number on the page.

Baselines on the held-out sample: character baseline **423 tokens**, word baseline **64 tokens** (but a word vocabulary cannot encode a word it has never seen). At 500 merges BPE uses 200 tokens: **52.7% fewer** than the character baseline, **3.125×** the word baseline.

First merges learned (rank order, count at merge time): `e␣` (690), `␣t` (542), `in` (476), `er` (429), `he␣` (390), `en` (345), `␣the␣` (325), `s␣` (304), `an` (274), `d␣` (253). Note merges crossing word boundaries (`e␣`, `␣the␣`) — a direct consequence of having no pre-tokenization. The 100th merge is `beh` (36), the 200th `use␣` (19), the 500th `ext␣` (10): returns diminish exactly as BPE theory predicts.

Playground presets at 200 merges (the page default):

| Preset | Tokens | Chars | Chars/token | Fertility |
|---|---:|---:|---:|---:|
| English paragraph | 83 | 148 | 1.78 | 3.19 |
| Source code | 103 | 138 | 1.34 | 5.42 |
| Unicode + emoji | 122 | 74 | 0.61 | 7.63 |
| Numbers + dates | 84 | 107 | 1.27 | 4.42 |

The Unicode preset needs **more tokens than characters** (122 tokens for 74 code points): scripts and emoji absent from the ASCII corpus fragment into individual UTF-8 bytes. That is the real cost/fairness issue tokenizers pose for underrepresented languages, visible here in miniature — and the round-trip is still exact.

Labelled checks: **17/17 pass** under both the 500-merge model and the zero-merge byte model (asserted in tests, shown live in the page).

## Honest limits

- **Toy scale.** ~22 KB of corpus and at most 756 tokens vs gigabytes and 50k–200k tokens for GPT-scale tokenizers. Held-out fertility of 3.125 at 500 merges vs ~1.3 for production English shows the gap; closing it needs orders of magnitude more data and vocabulary, not a better slider.
- **No pre-tokenization.** GPT-4 splits text with a regex before BPE so merges never cross certain boundaries (letters/digits/punctuation, contractions). Here merges cross spaces and punctuation freely — simpler and fully general, but visibly different token shapes (`e␣`, `,␣`, `␣the␣`).
- **Naive training.** Recounting every pair after every merge is O(merges × corpus). Production trainers (SentencePiece, Hugging Face `tokenizers`, tiktoken's trainer) maintain pair counts incrementally and stream data this page could not hold in memory.
- **Corpus-specific numbers.** Hand-written plus template-generated English about AI/software. Template repetition compresses unusually well; absent scripts fragment into bytes. Fertility here describes this corpus and sample, not English in general.
- **No special tokens.** No BOS/EOS/padding/chat-template ids; a real deployment reserves those outside BPE.
- **Deterministic tie-breaking is a choice**, documented in `core.js` (highest count, then smallest id pair). Other trainers break ties differently and learn slightly different vocabularies from the same data.

## Run it

Open `index.html` directly in a browser, or serve the folder statically:

```sh
python3 -m http.server 8000
# then visit http://localhost:8000/
```

Run the tests (Node 18+, no dependencies to install):

```sh
node --test tests/core.test.js
```

20 tests cover: hand-verified merge learning on tiny corpora, deterministic tie-breaking, early stopping, vocab accounting, zero-merge byte behaviour, rank-order encoding, exact round-trips (ASCII, whitespace/newlines, Unicode/emoji/ZWJ/flags/combining marks/control characters, 200 seeded fuzz-ish samples), determinism, out-of-vocabulary rejection, readable-piece escaping, stats math and empty/whitespace edge cases, held-out token counts pinned to the measured values above, the merge-prefix property, and corpus/held-out separation.
