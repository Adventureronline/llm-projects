/*
 * Resume–Job Matcher — core module.
 * Lexical resume/job matching: skill extraction against a bundled
 * taxonomy (with aliases), a hybrid score blending weighted skill
 * overlap with TF-IDF cosine similarity, keyword-gap suggestions, and
 * a hand-labelled ranking evaluation.
 *
 * There is NO LLM and no semantic model here. Matching is exact-term
 * and taxonomy-bound; the UI and README say so plainly.
 *
 * Works in the browser (window.ResumeMatcher) and Node (module.exports).
 * No network calls, no dependencies.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.ResumeMatcher = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var SKILL_WEIGHT = 0.65;
  var TEXT_WEIGHT = 0.35;

  var STOPWORDS = {};
  ('a an the and or but if then else when while of at by for with about against between into ' +
   'through during before after above below to from up down in out on off over under again ' +
   'further once here there all any both each few more most other some such no nor not only ' +
   'own same so than too very can will just should now instead rather is are was were be been being have has ' +
   'had having do does did doing would shall may might must i you he she it we they them his ' +
   'her its our their this that these those am as what which who whom how why where ' +
   /* Resume/job boilerplate: present in nearly every document, so it
    * carries no matching signal and would pollute keyword gaps. */
   'experience years year team teams work working role roles job jobs candidate candidates ' +
   'required requirements responsibilities skills skill strong ability able including include ' +
   'includes across within using used use new help build building built day plus welcome ' +
   'expected value values culture company business product products customers customer ' +
   'actually whether hiring hire helps helping ship shipping apply deciding decide ensure ensures'
  ).split(' ').forEach(function (w) { STOPWORDS[w] = true; });

  /* Light suffix stemmer, shared convention with the other projects in
   * this series: enough to match "pipelines/pipeline", deliberately
   * conservative. Hyphenated terms stay intact. */
  function stem(word) {
    var w = word;
    if (w.indexOf('-') !== -1) return w;
    if (w.length > 5 && /ies$/.test(w)) w = w.slice(0, -3) + 'y';
    else if (w.length > 6 && /ing$/.test(w)) w = w.slice(0, -3);
    else if (w.length > 5 && /ed$/.test(w)) w = w.slice(0, -2);
    else if (w.length > 4 && /(ses|xes|zes|ches|shes)$/.test(w)) w = w.slice(0, -2);
    else if (w.length > 3 && /s$/.test(w) && !/ss$/.test(w)) w = w.slice(0, -1);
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

  function escapeRegExp(s) {
    return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  }

  /*
   * Count boundary-safe occurrences of one surface form in text.
   * A match must not be glued to other word characters on either side,
   * where "glued" also includes '+', '#' and a preceding '.', so:
   *   "Java"   does not match inside "JavaScript"
   *   "C"      does not match inside "C++" or "C#"
   *   "JS"     does not match inside "Node.js"
   *   "Node.js", "C++", "CI/CD", "A/B Testing" match literally.
   * A trailing '.' (sentence end) is allowed, e.g. "...in Node.js."
   */
  function countForm(text, form) {
    var pattern = new RegExp(
      '(?<![A-Za-z0-9+#.])' + escapeRegExp(form) + '(?![A-Za-z0-9+#])',
      'gi'
    );
    var matches = String(text || '').match(pattern);
    return matches ? matches.length : 0;
  }

  /*
   * Extract taxonomy skills mentioned in text.
   * Returns [{ name, category, count, forms }] sorted by count desc,
   * then name. `forms` lists which surface forms actually matched
   * (e.g. ["k8s"] for Kubernetes), so alias hits are auditable.
   * Longer forms are counted first and their spans are not double
   * counted for a shorter form of the same skill ("rest api" vs
   * "restful" cannot overlap, but "large language models" vs
   * "large language model" would).
   */
  function extractSkills(text, taxonomy) {
    var src = String(text || '');
    var found = [];
    (taxonomy || []).forEach(function (skill) {
      var forms = skill.aliasesOnly
        ? (skill.aliases || []).slice()
        : [skill.name].concat(skill.aliases || []);
      /* Dedupe case-insensitively, longest first. */
      var seen = {};
      forms = forms.filter(function (f) {
        var key = String(f).toLowerCase();
        if (seen[key]) return false;
        seen[key] = true;
        return true;
      }).sort(function (a, b) { return b.length - a.length; });

      var masked = src;
      var count = 0;
      var matchedForms = [];
      forms.forEach(function (form) {
        var pattern = new RegExp(
          '(?<![A-Za-z0-9+#.])' + escapeRegExp(form) + '(?![A-Za-z0-9+#])',
          'gi'
        );
        var hits = 0;
        masked = masked.replace(pattern, function (m) {
          hits += 1;
          return new Array(m.length + 1).join(' ');
        });
        if (hits > 0) {
          count += hits;
          matchedForms.push(form);
        }
      });
      if (count > 0) {
        found.push({ name: skill.name, category: skill.category, count: count, forms: matchedForms });
      }
    });
    found.sort(function (a, b) {
      return b.count - a.count || a.name.localeCompare(b.name);
    });
    return found;
  }

  /* Smoothed IDF over a corpus of raw texts:
   * idf(t) = ln((1 + N) / (1 + df(t))) + 1. Terms unseen in the corpus
   * get defaultIdf = ln(1 + N) + 1 (treated as maximally rare). */
  function buildIdf(corpusTexts) {
    var texts = corpusTexts || [];
    var df = {};
    texts.forEach(function (text) {
      var seen = {};
      tokenize(text).forEach(function (t) {
        if (!seen[t]) { seen[t] = true; df[t] = (df[t] || 0) + 1; }
      });
    });
    var n = texts.length;
    var weights = {};
    Object.keys(df).forEach(function (t) {
      weights[t] = Math.log((1 + n) / (1 + df[t])) + 1;
    });
    return {
      docCount: n,
      weights: weights,
      defaultIdf: Math.log(1 + n) + 1,
      vocabularySize: Object.keys(weights).length
    };
  }

  /* TF-IDF vector as a plain object { term: weight } with sublinear
   * term frequency (1 + ln tf) so keyword stuffing saturates. */
  function tfidfVector(text, idf) {
    var tf = {};
    tokenize(text).forEach(function (t) { tf[t] = (tf[t] || 0) + 1; });
    var vector = {};
    Object.keys(tf).forEach(function (t) {
      var idfWeight = idf && idf.weights[t] != null ? idf.weights[t] : (idf ? idf.defaultIdf : 1);
      vector[t] = (1 + Math.log(tf[t])) * idfWeight;
    });
    return vector;
  }

  function cosineSimilarity(a, b) {
    var dot = 0;
    var normA = 0;
    var normB = 0;
    Object.keys(a).forEach(function (t) {
      normA += a[t] * a[t];
      if (b[t] != null) dot += a[t] * b[t];
    });
    Object.keys(b).forEach(function (t) { normB += b[t] * b[t]; });
    if (normA === 0 || normB === 0) return 0;
    var cos = dot / (Math.sqrt(normA) * Math.sqrt(normB));
    return Math.max(0, Math.min(1, cos));
  }

  /* Stems that belong to some skill name/alias, so keyword gaps can
   * focus on non-skill vocabulary (missing skills are reported as
   * their own chips). */
  function skillTermStems(taxonomy) {
    var stems = {};
    (taxonomy || []).forEach(function (skill) {
      [skill.name].concat(skill.aliases || []).forEach(function (form) {
        tokenize(form).forEach(function (t) { stems[t] = true; });
        /* Also raw parts, e.g. "node" from "Node.js", "ci"/"cd". */
        String(form).toLowerCase().split(/[^a-z0-9]+/).forEach(function (part) {
          if (part && !STOPWORDS[part]) stems[stem(part)] = true;
        });
      });
    });
    return stems;
  }

  /*
   * Keyword gaps: the job's highest TF-IDF content terms that never
   * appear (stemmed) in the resume and are not taxonomy skill terms.
   * Each carries honest templated advice — these are lexical signals,
   * not instructions to stuff keywords.
   */
  function keywordGaps(resumeText, jobText, options) {
    var opts = options || {};
    var limit = opts.limit != null ? opts.limit : 10;
    var idf = opts.idf || buildIdf([resumeText, jobText]);
    var skillStems = skillTermStems(opts.taxonomy || []);
    var resumeTerms = {};
    tokenize(resumeText).forEach(function (t) { resumeTerms[t] = true; });

    var jobVector = tfidfVector(jobText, idf);
    var jobCounts = {};
    tokenize(jobText).forEach(function (t) { jobCounts[t] = (jobCounts[t] || 0) + 1; });

    return Object.keys(jobVector)
      .filter(function (t) {
        return !resumeTerms[t] && !skillStems[t] && !/^\d+$/.test(t) && t.length > 2;
      })
      .sort(function (a, b) { return jobVector[b] - jobVector[a] || a.localeCompare(b); })
      .slice(0, limit)
      .map(function (t) {
        return {
          term: t,
          score: jobVector[t],
          jobCount: jobCounts[t],
          suggestion: 'The job emphasises "' + t + '" (' + jobCounts[t] +
            (jobCounts[t] === 1 ? ' mention' : ' mentions') +
            ') and your resume never uses it. If it honestly describes your ' +
            'experience, name it explicitly with a concrete example; if not, ' +
            'leave it out — lexical matchers reward the word, but interviewers ' +
            'will ask about the work behind it.'
        };
      });
  }

  /*
   * Match one resume against one job description.
   * options: { taxonomy, corpusTexts, idf, skillWeight, textWeight }
   * IDF comes from corpusTexts (the bundled samples) plus the two
   * documents being compared, unless a prebuilt idf is supplied.
   *
   * Score = skillWeight * weightedSkillOverlap + textWeight * cosine,
   * where a job skill's weight is 1 + ln(mentions in the job), so
   * repeatedly emphasised skills count more, with saturation.
   * If the job mentions no taxonomy skills, the score falls back to
   * text similarity alone and the returned weights say so.
   */
  function matchResume(resumeText, jobText, options) {
    var opts = options || {};
    var taxonomy = opts.taxonomy || [];
    var skillWeight = opts.skillWeight != null ? opts.skillWeight : SKILL_WEIGHT;
    var textWeight = opts.textWeight != null ? opts.textWeight : TEXT_WEIGHT;
    var idf = opts.idf || buildIdf((opts.corpusTexts || []).concat([resumeText, jobText]));

    var resumeSkills = extractSkills(resumeText, taxonomy);
    var jobSkills = extractSkills(jobText, taxonomy);
    var resumeByName = {};
    resumeSkills.forEach(function (s) { resumeByName[s.name] = s; });
    var jobByName = {};
    jobSkills.forEach(function (s) { jobByName[s.name] = s; });

    var matched = [];
    var missing = [];
    var totalWeight = 0;
    var matchedWeight = 0;
    jobSkills.forEach(function (s) {
      var weight = 1 + Math.log(s.count);
      totalWeight += weight;
      var entry = {
        name: s.name, category: s.category, jobCount: s.count,
        resumeCount: resumeByName[s.name] ? resumeByName[s.name].count : 0,
        weight: weight
      };
      if (resumeByName[s.name]) { matched.push(entry); matchedWeight += weight; }
      else missing.push(entry);
    });
    var extra = resumeSkills
      .filter(function (s) { return !jobByName[s.name]; })
      .map(function (s) {
        return { name: s.name, category: s.category, jobCount: 0, resumeCount: s.count, weight: 0 };
      });

    var skillScore = totalWeight > 0 ? matchedWeight / totalWeight : null;
    var skillCoverage = jobSkills.length > 0 ? matched.length / jobSkills.length : null;
    var textSimilarity = cosineSimilarity(tfidfVector(resumeText, idf), tfidfVector(jobText, idf));

    var weights;
    var score;
    if (skillScore == null) {
      weights = { skill: 0, text: 1 };
      score = textSimilarity;
    } else {
      var sum = skillWeight + textWeight;
      weights = { skill: skillWeight / sum, text: textWeight / sum };
      score = weights.skill * skillScore + weights.text * textSimilarity;
    }

    return {
      score: score,
      skillScore: skillScore,
      skillCoverage: skillCoverage,
      textSimilarity: textSimilarity,
      weights: weights,
      contributions: {
        skill: skillScore == null ? 0 : weights.skill * skillScore,
        text: weights.text * textSimilarity
      },
      matched: matched,
      missing: missing,
      extra: extra,
      resumeSkills: resumeSkills,
      jobSkills: jobSkills,
      keywordGaps: keywordGaps(resumeText, jobText, { taxonomy: taxonomy, idf: idf, limit: opts.gapLimit }),
      resumeWordCount: wordCount(resumeText),
      jobWordCount: wordCount(jobText)
    };
  }

  /* Rank resumes against one job, best first. Ties break by resume id
   * so results are deterministic. */
  function rankResumes(jobText, resumes, options) {
    var opts = options || {};
    var idf = opts.idf || buildIdf(
      (opts.corpusTexts || []).concat([jobText], resumes.map(function (r) { return r.text; }))
    );
    return resumes.map(function (resume) {
      var result = matchResume(resume.text, jobText, {
        taxonomy: opts.taxonomy, idf: idf,
        skillWeight: opts.skillWeight, textWeight: opts.textWeight
      });
      return { id: resume.id, name: resume.name, role: resume.role, score: result.score, result: result };
    }).sort(function (a, b) {
      return b.score - a.score || String(a.id).localeCompare(String(b.id));
    });
  }

  /*
   * Hand-labelled ranking evaluation. For each labelled job, rank all
   * resumes and measure:
   *   Top-1 accuracy  — expected-best resume ranked first
   *   MRR             — mean reciprocal rank of the expected-best resume
   *   Precision@3     — labelled-relevant resumes in the top 3, over 3
   * Failures are jobs where the expected best was not ranked first.
   */
  function evaluate(resumes, labelledJobs, options) {
    var opts = options || {};
    var corpusTexts = opts.corpusTexts ||
      resumes.map(function (r) { return r.text; }).concat(labelledJobs.map(function (j) { return j.text; }));
    var idf = opts.idf || buildIdf(corpusTexts);

    var perJob = labelledJobs.map(function (job) {
      var ranked = rankResumes(job.text, resumes, {
        taxonomy: opts.taxonomy, idf: idf,
        skillWeight: opts.skillWeight, textWeight: opts.textWeight
      });
      var rankedIds = ranked.map(function (r) { return r.id; });
      var expectedRank = rankedIds.indexOf(job.expectedBestId) + 1;
      var relevant = {};
      (job.relevantIds || []).forEach(function (id) { relevant[id] = true; });
      var hitsAt3 = rankedIds.slice(0, 3).filter(function (id) { return relevant[id]; }).length;
      return {
        jobId: job.id,
        title: job.title,
        expectedBestId: job.expectedBestId,
        relevantIds: (job.relevantIds || []).slice(),
        labelNote: job.labelNote || null,
        rankedIds: rankedIds,
        scores: ranked.map(function (r) { return r.score; }),
        expectedRank: expectedRank,
        top1: expectedRank === 1,
        reciprocalRank: expectedRank > 0 ? 1 / expectedRank : 0,
        precisionAt3: hitsAt3 / 3,
        failed: expectedRank !== 1
      };
    });

    function mean(fn) {
      if (!perJob.length) return 0;
      return perJob.reduce(function (sum, j) { return sum + fn(j); }, 0) / perJob.length;
    }

    return {
      jobCount: perJob.length,
      resumeCount: resumes.length,
      top1Accuracy: mean(function (j) { return j.top1 ? 1 : 0; }),
      mrr: mean(function (j) { return j.reciprocalRank; }),
      precisionAt3: mean(function (j) { return j.precisionAt3; }),
      failures: perJob.filter(function (j) { return j.failed; }),
      perJob: perJob
    };
  }

  /* Group skill entries by category, preserving first-seen category
   * order, for chip rendering. */
  function groupByCategory(skills) {
    var groups = [];
    var byCategory = {};
    (skills || []).forEach(function (s) {
      if (!byCategory[s.category]) {
        byCategory[s.category] = { category: s.category, skills: [] };
        groups.push(byCategory[s.category]);
      }
      byCategory[s.category].skills.push(s);
    });
    return groups;
  }

  return {
    tokenize: tokenize,
    stem: stem,
    wordCount: wordCount,
    countForm: countForm,
    extractSkills: extractSkills,
    buildIdf: buildIdf,
    tfidfVector: tfidfVector,
    cosineSimilarity: cosineSimilarity,
    keywordGaps: keywordGaps,
    matchResume: matchResume,
    rankResumes: rankResumes,
    evaluate: evaluate,
    groupByCategory: groupByCategory,
    SKILL_WEIGHT: SKILL_WEIGHT,
    TEXT_WEIGHT: TEXT_WEIGHT
  };
});
