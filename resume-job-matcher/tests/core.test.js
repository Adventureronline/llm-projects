'use strict';
/* Node tests for the Resume–Job Matcher core. Run: node --test tests/core.test.js */
const test = require('node:test');
const assert = require('node:assert/strict');
const core = require('../core.js');
const data = require('../data.js');

const corpusTexts = data.SAMPLE_RESUMES.map((r) => r.text)
  .concat(data.SAMPLE_JOBS.map((j) => j.text));
const opts = { taxonomy: data.SKILLS, corpusTexts };

function skillNames(text) {
  return core.extractSkills(text, data.SKILLS).map((s) => s.name);
}

test('tokenize removes stopwords and boilerplate, lowercases, and stems', () => {
  assert.deepEqual(core.tokenize('Building Pipelines for the Team'), ['pipeline']);
  assert.deepEqual(core.tokenize('the and of'), []);
  assert.deepEqual(core.tokenize(''), []);
  assert.deepEqual(core.tokenize(null), []);
});

test('stem is conservative and keeps hyphenated terms intact', () => {
  assert.equal(core.stem('fine-tuning'), 'fine-tuning');
  assert.equal(core.stem('pipelines'), 'pipeline');
  assert.equal(core.stem('stopping'), 'stop');
  assert.equal(core.stem('kubernetes'), 'kubernete'); // documented light-stemmer behaviour
});

test('taxonomy is bundled at the promised size with categories and aliases', () => {
  assert.ok(data.SKILLS.length >= 60 && data.SKILLS.length <= 90, `${data.SKILLS.length} skills`);
  assert.ok(data.SAMPLE_RESUMES.length >= 6);
  assert.ok(data.SAMPLE_JOBS.length >= 6 && data.SAMPLE_JOBS.length <= 8);
  for (const skill of data.SKILLS) {
    assert.ok(skill.name && skill.category && Array.isArray(skill.aliases), skill.name);
  }
  const names = new Set(data.SKILLS.map((s) => s.name));
  assert.equal(names.size, data.SKILLS.length, 'skill names are unique');
});

test('alias extraction: JS, k8s, ML and postgres count as their skills', () => {
  const found = core.extractSkills(
    'JS and k8s in production; ML models over postgres.', data.SKILLS);
  const byName = Object.fromEntries(found.map((s) => [s.name, s]));
  assert.deepEqual(byName.JavaScript.forms, ['js']);
  assert.deepEqual(byName.Kubernetes.forms, ['k8s']);
  assert.deepEqual(byName['Machine Learning'].forms, ['ml']);
  assert.deepEqual(byName.PostgreSQL.forms, ['postgres']);
});

test('tricky names match literally: C++, Node.js, CI/CD, A/B Testing', () => {
  const names = skillNames('C++ services, Node.js APIs, CI/CD pipelines, A/B Testing.');
  for (const expected of ['C++', 'Node.js', 'CI/CD', 'A/B Testing']) {
    assert.ok(names.includes(expected), `missing ${expected} in ${names}`);
  }
  // Sentence-final period does not block the match.
  assert.ok(skillNames('We deploy on Node.js.').includes('Node.js'));
});

test('boundary matching avoids false positives', () => {
  // Java must not be extracted from JavaScript.
  assert.deepEqual(skillNames('JavaScript only, no other language.'), ['JavaScript']);
  // C must not be extracted from C++ or C#.
  assert.deepEqual(skillNames('C++ and C# shop.').sort(), ['C#', 'C++']);
  // JS must not be extracted from Node.js.
  assert.deepEqual(skillNames('Node.js runtime.'), ['Node.js']);
  // Ordinary English "go" and "rest" are not skills.
  assert.deepEqual(skillNames('We go fast and rest later.'), []);
  // But the real forms do match.
  assert.ok(skillNames('Golang services with REST APIs.').includes('Go'));
  assert.ok(skillNames('Golang services with REST APIs.').includes('REST APIs'));
});

test('extractSkills counts mentions and does not double-count overlapping forms', () => {
  const found = core.extractSkills(
    'Python, python, PYTHON. Large language models and one large language model.',
    data.SKILLS);
  const byName = Object.fromEntries(found.map((s) => [s.name, s]));
  assert.equal(byName.Python.count, 3);
  assert.equal(byName.LLMs.count, 2);
});

test('cosine similarity properties: identity, disjoint, symmetry, bounds', () => {
  const idf = core.buildIdf(corpusTexts);
  const a = core.tfidfVector('python docker kubernetes', idf);
  const b = core.tfidfVector('react typescript css', idf);
  assert.ok(Math.abs(core.cosineSimilarity(a, a) - 1) < 1e-9);
  assert.equal(core.cosineSimilarity(a, b), 0);
  assert.equal(core.cosineSimilarity(a, b), core.cosineSimilarity(b, a));
  assert.equal(core.cosineSimilarity({}, a), 0);
  const partial = core.cosineSimilarity(a, core.tfidfVector('python react', idf));
  assert.ok(partial > 0 && partial < 1);
});

test('IDF rewards rare terms over ubiquitous ones', () => {
  const idf = core.buildIdf(['python docker', 'python react', 'python css']);
  assert.ok(idf.weights.docker > idf.weights.python);
  assert.ok(idf.defaultIdf >= idf.weights.docker);
  assert.equal(idf.docCount, 3);
});

test('hybrid score is bounded and breakdown contributions sum to the score', () => {
  for (const resume of data.SAMPLE_RESUMES) {
    for (const job of data.SAMPLE_JOBS) {
      const m = core.matchResume(resume.text, job.text, opts);
      assert.ok(m.score >= 0 && m.score <= 1, `${resume.id}/${job.id}: ${m.score}`);
      assert.ok(m.textSimilarity >= 0 && m.textSimilarity <= 1);
      assert.ok(Math.abs(m.contributions.skill + m.contributions.text - m.score) < 1e-9);
      assert.ok(Math.abs(m.weights.skill + m.weights.text - 1) < 1e-9);
    }
  }
  const identical = core.matchResume(data.SAMPLE_JOBS[0].text, data.SAMPLE_JOBS[0].text, opts);
  assert.ok(identical.score > 0.99, `identical texts score ${identical.score}`);
  const empty = core.matchResume('', '', opts);
  assert.equal(empty.score, 0);
  assert.equal(empty.skillScore, null);
});

test('job with no taxonomy skills falls back to text similarity alone', () => {
  const m = core.matchResume('gardening pruning roses', 'gardening pruning tulips', opts);
  assert.equal(m.skillScore, null);
  assert.deepEqual(m.weights, { skill: 0, text: 1 });
  assert.equal(m.score, m.textSimilarity);
  assert.ok(m.score > 0);
});

test('mention frequency weights skill overlap with saturation', () => {
  const job = 'Python Python Python Python. Docker.';
  const onlyDocker = core.matchResume('Docker', job, opts);
  const onlyPython = core.matchResume('Python', job, opts);
  // Python is emphasised 4x, so matching only Python beats only Docker,
  // but by less than 4x because weights are 1 + ln(mentions).
  assert.ok(onlyPython.skillScore > onlyDocker.skillScore);
  assert.ok(onlyPython.skillScore < 4 * onlyDocker.skillScore);
  assert.equal(onlyPython.skillCoverage, 0.5);
});

test('matched, missing, and extra skills partition the job and resume skills', () => {
  const m = core.matchResume(
    'Python and Docker in production. Some React.',
    'Python and Kubernetes required.',
    opts);
  assert.deepEqual(m.matched.map((s) => s.name), ['Python']);
  assert.deepEqual(m.missing.map((s) => s.name), ['Kubernetes']);
  assert.deepEqual(m.extra.map((s) => s.name).sort(), ['Docker', 'React']);
  assert.equal(m.matched.length + m.missing.length, m.jobSkills.length);
});

test('keyword gaps are job terms absent from the resume, with honest advice', () => {
  const gaps = core.keywordGaps(
    'Python developer building dashboards.',
    'Python role: latency, latency, latency budgets and observability for inference serving.',
    { taxonomy: data.SKILLS, idf: core.buildIdf(corpusTexts) });
  const terms = gaps.map((g) => g.term);
  assert.ok(terms.includes('latency'));
  assert.ok(!terms.includes('python'), 'skill terms and present terms are excluded');
  assert.ok(!terms.includes('dashboard'));
  for (const gap of gaps) {
    assert.match(gap.suggestion, /only|honestly/);
    assert.ok(gap.jobCount >= 1);
  }
  // Ranked by TF-IDF weight, most emphasised first.
  assert.equal(gaps[0].term, 'latency');
});

test('rankResumes orders best first and is deterministic', () => {
  const job = data.SAMPLE_JOBS.find((j) => j.id === 'job-ml');
  const ranked = core.rankResumes(job.text, data.SAMPLE_RESUMES, opts);
  assert.equal(ranked.length, data.SAMPLE_RESUMES.length);
  assert.equal(ranked[0].id, 'ml-engineer');
  for (let i = 1; i < ranked.length; i++) {
    assert.ok(ranked[i - 1].score >= ranked[i].score);
  }
  const again = core.rankResumes(job.text, data.SAMPLE_RESUMES, opts);
  assert.deepEqual(again.map((r) => r.id), ranked.map((r) => r.id));
});

test('evaluation math on a toy labelled set', () => {
  const resumes = [
    { id: 'py', name: 'Py', role: 'Python', text: 'Python Docker Kubernetes AWS' },
    { id: 'fe', name: 'Fe', role: 'Frontend', text: 'React TypeScript CSS HTML' },
    { id: 'be', name: 'Be', role: 'Backend', text: 'Java Spring Boot PostgreSQL' }
  ];
  const jobs = [
    { id: 'j1', title: 'Python role', text: 'Python Docker AWS', expectedBestId: 'py', relevantIds: ['py'] },
    // Deliberately wrong label: frontend resume cannot win a Java job.
    { id: 'j2', title: 'Java role', text: 'Java Spring Boot PostgreSQL', expectedBestId: 'fe', relevantIds: ['be', 'fe'] }
  ];
  const ev = core.evaluate(resumes, jobs, { taxonomy: data.SKILLS });
  assert.equal(ev.jobCount, 2);
  assert.equal(ev.top1Accuracy, 0.5);
  assert.ok(ev.mrr > 0.5 && ev.mrr < 1);
  assert.equal(ev.failures.length, 1);
  assert.equal(ev.failures[0].jobId, 'j2');
  assert.equal(ev.perJob[0].precisionAt3, 1 / 3);
});

test('measured evaluation on the bundled labelled set (regression guard)', () => {
  const ev = core.evaluate(data.SAMPLE_RESUMES, data.LABELLED_JOBS, opts);
  assert.equal(ev.jobCount, 8);
  assert.equal(ev.resumeCount, 8);
  // Measured at build time by running this core in Node; the README and
  // the live panel report these exact numbers. If data or scoring
  // changes, re-measure and update all three together — never tune the
  // labels to make the numbers look better.
  assert.equal(ev.top1Accuracy, 0.875);
  assert.equal(ev.mrr, 0.9375);
  assert.ok(Math.abs(ev.precisionAt3 - 0.7916666666666666) < 1e-9, `P@3 ${ev.precisionAt3}`);
  // The one failure is the deliberately ambiguous AI Product job: the ML
  // resume outranks the labelled product-engineering best fit.
  assert.equal(ev.failures.length, 1);
  assert.equal(ev.failures[0].jobId, 'job-ai-product');
  assert.equal(ev.failures[0].rankedIds[0], 'ml-engineer');
  assert.equal(ev.failures[0].expectedBestId, 'fullstack-engineer');
  assert.equal(ev.failures[0].expectedRank, 2);
});

test('every labelled job references real resumes', () => {
  const ids = new Set(data.SAMPLE_RESUMES.map((r) => r.id));
  for (const job of data.LABELLED_JOBS) {
    assert.ok(ids.has(job.expectedBestId), job.id);
    assert.ok(job.relevantIds.includes(job.expectedBestId), job.id);
    for (const id of job.relevantIds) assert.ok(ids.has(id), `${job.id}:${id}`);
  }
});

test('groupByCategory preserves category order for chip rendering', () => {
  const groups = core.groupByCategory([
    { name: 'Python', category: 'Languages' },
    { name: 'Docker', category: 'Cloud & DevOps' },
    { name: 'Java', category: 'Languages' }
  ]);
  assert.deepEqual(groups.map((g) => g.category), ['Languages', 'Cloud & DevOps']);
  assert.deepEqual(groups[0].skills.map((s) => s.name), ['Python', 'Java']);
});
