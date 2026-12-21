/* Resume–Job Matcher — browser UI.
 * All rendering uses textContent / DOM nodes, never innerHTML with
 * user or sample text. No network calls; pasted text stays on the page. */
(function () {
  'use strict';

  var core = window.ResumeMatcher;
  var data = window.ResumeMatcherData;
  var corpusTexts = data.SAMPLE_RESUMES.map(function (r) { return r.text; })
    .concat(data.SAMPLE_JOBS.map(function (j) { return j.text; }));

  function el(tag, className, text) {
    var node = document.createElement(tag);
    if (className) node.className = className;
    if (text != null) node.textContent = text;
    return node;
  }

  function pct(value) { return (value * 100).toFixed(1) + '%'; }

  function resumeLabel(id) {
    for (var i = 0; i < data.SAMPLE_RESUMES.length; i++) {
      if (data.SAMPLE_RESUMES[i].id === id) {
        return data.SAMPLE_RESUMES[i].name + ' (' + data.SAMPLE_RESUMES[i].role + ')';
      }
    }
    return id;
  }

  /* Hero / how-it-works stats, computed from the bundled data. */
  var categories = {};
  data.SKILLS.forEach(function (s) { categories[s.category] = true; });
  document.getElementById('corpus-stats').textContent =
    data.SKILLS.length + ' taxonomy skills in ' + Object.keys(categories).length +
    ' categories · ' + data.SAMPLE_RESUMES.length + ' sample resumes · ' +
    data.SAMPLE_JOBS.length + ' labelled sample jobs — all computed in your browser.';
  document.getElementById('skill-count').textContent = String(data.SKILLS.length);

  /* Sample pickers. */
  var resumeSelect = document.getElementById('resume-sample');
  var jobSelect = document.getElementById('job-sample');
  var resumeText = document.getElementById('resume-text');
  var jobText = document.getElementById('job-text');

  data.SAMPLE_RESUMES.forEach(function (r) {
    var option = el('option', null, r.name + ' — ' + r.role);
    option.value = r.id;
    resumeSelect.appendChild(option);
  });
  data.SAMPLE_JOBS.forEach(function (j) {
    var option = el('option', null, j.title);
    option.value = j.id;
    jobSelect.appendChild(option);
  });

  function findById(list, id) {
    for (var i = 0; i < list.length; i++) if (list[i].id === id) return list[i];
    return null;
  }

  function loadSamplePair() {
    var resume = findById(data.SAMPLE_RESUMES, resumeSelect.value);
    var job = findById(data.SAMPLE_JOBS, jobSelect.value);
    if (resume) resumeText.value = resume.text;
    if (job) jobText.value = job.text;
    analyze();
  }

  /* Breakdown bars: component value, weight, and contribution. */
  function bar(label, value, weight, contribution, className) {
    var row = el('div', 'bar-row');
    row.appendChild(el('span', 'bar-label',
      label + ' (weight ' + weight.toFixed(2) + ', contributes ' + pct(contribution) + ')'));
    var track = el('div', 'bar-track');
    track.setAttribute('role', 'progressbar');
    track.setAttribute('aria-label', label);
    track.setAttribute('aria-valuemin', '0');
    track.setAttribute('aria-valuemax', '100');
    track.setAttribute('aria-valuenow', String(Math.round(value * 100)));
    var fill = el('div', 'bar-fill' + (className ? ' ' + className : ''));
    fill.style.width = (value * 100).toFixed(1) + '%';
    track.appendChild(fill);
    row.appendChild(track);
    row.appendChild(el('span', 'bar-value', pct(value)));
    return row;
  }

  /* Skill chips grouped by category. */
  function renderChips(container, skills, className, emptyText, countLabel) {
    container.textContent = '';
    if (!skills.length) {
      container.appendChild(el('p', 'empty-note', emptyText));
      return;
    }
    core.groupByCategory(skills).forEach(function (group) {
      var row = el('div', 'chip-group');
      row.appendChild(el('span', 'chip-category', group.category));
      group.skills.forEach(function (skill) {
        var chip = el('span', 'chip ' + className);
        chip.appendChild(document.createTextNode(skill.name));
        var count = countLabel(skill);
        if (count) chip.appendChild(el('span', 'count', ' ' + count));
        row.appendChild(chip);
      });
      container.appendChild(row);
    });
  }

  function analyze() {
    var result = core.matchResume(resumeText.value, jobText.value, {
      taxonomy: data.SKILLS,
      corpusTexts: corpusTexts
    });

    document.getElementById('resume-meta').textContent =
      result.resumeWordCount + ' words · ' + result.resumeSkills.length + ' taxonomy skills found';
    document.getElementById('job-meta').textContent =
      result.jobWordCount + ' words · ' + result.jobSkills.length + ' taxonomy skills found';

    document.getElementById('score-value').textContent = pct(result.score);
    var note = document.getElementById('score-note');
    if (result.skillScore == null) {
      note.textContent = 'The job text mentions no taxonomy skills, so the score is TF-IDF text similarity alone. ' +
        'Paste a fuller job description for the hybrid score.';
    } else {
      note.textContent = 'Skill coverage ' + result.matched.length + ' of ' + result.jobSkills.length +
        ' job skills (' + pct(result.skillCoverage) + ' unweighted); weighted by job mention frequency it is ' +
        pct(result.skillScore) + '. Text similarity is TF-IDF cosine over stemmed terms.';
    }

    var breakdown = document.getElementById('breakdown');
    breakdown.textContent = '';
    if (result.skillScore != null) {
      breakdown.appendChild(bar('Weighted skill overlap', result.skillScore,
        result.weights.skill, result.contributions.skill, ''));
    }
    breakdown.appendChild(bar('TF-IDF cosine similarity', result.textSimilarity,
      result.weights.text, result.contributions.text, 'text-sim'));

    document.getElementById('matched-count').textContent =
      '(' + result.matched.length + ' of ' + result.jobSkills.length + ' job skills)';
    document.getElementById('missing-count').textContent = '(' + result.missing.length + ')';
    document.getElementById('extra-count').textContent = '(' + result.extra.length + ')';

    renderChips(document.getElementById('matched'), result.matched, 'matched',
      'No job skills matched yet.', function (s) {
        return 'job ×' + s.jobCount + ' · resume ×' + s.resumeCount;
      });
    renderChips(document.getElementById('missing'), result.missing, 'missing',
      'Nothing missing — every taxonomy skill in the job appears in the resume.', function (s) {
        return 'job ×' + s.jobCount;
      });
    renderChips(document.getElementById('extra'), result.extra, 'extra',
      'No extra taxonomy skills in the resume.', function (s) {
        return 'resume ×' + s.resumeCount;
      });

    var gaps = document.getElementById('gaps');
    gaps.textContent = '';
    if (!result.keywordGaps.length) {
      gaps.appendChild(el('li', 'empty-note',
        'No keyword gaps: every high-weight job term already appears in the resume.'));
    }
    result.keywordGaps.forEach(function (gap) {
      var item = el('li');
      item.appendChild(el('span', 'term', gap.term));
      item.appendChild(document.createTextNode(' — ' + gap.suggestion));
      gaps.appendChild(item);
    });
  }

  resumeSelect.addEventListener('change', loadSamplePair);
  jobSelect.addEventListener('change', loadSamplePair);
  resumeText.addEventListener('input', analyze);
  jobText.addEventListener('input', analyze);
  document.getElementById('analyze').addEventListener('click', analyze);
  document.getElementById('clear').addEventListener('click', function () {
    resumeText.value = '';
    jobText.value = '';
    analyze();
    resumeText.focus();
  });

  /* Preload the ambiguous pair so a result (and its limits) show at once. */
  resumeSelect.value = 'ml-engineer';
  jobSelect.value = 'job-ai-product';
  loadSamplePair();

  /* Live labelled evaluation. */
  var evaluation = core.evaluate(data.SAMPLE_RESUMES, data.LABELLED_JOBS, {
    taxonomy: data.SKILLS,
    corpusTexts: corpusTexts
  });
  document.getElementById('eval-job-count').textContent = String(evaluation.jobCount);
  document.getElementById('eval-resume-count').textContent = String(evaluation.resumeCount);

  var metrics = document.getElementById('metrics');
  [
    [pct(evaluation.top1Accuracy), 'Top-1 accuracy (' +
      evaluation.perJob.filter(function (j) { return j.top1; }).length +
      '/' + evaluation.jobCount + ' jobs)'],
    [evaluation.mrr.toFixed(3), 'MRR (expected best)'],
    [pct(evaluation.precisionAt3), 'Precision@3']
  ].forEach(function (pair) {
    var card = el('div', 'metric');
    card.appendChild(el('span', 'value', pair[0]));
    card.appendChild(el('span', 'name', pair[1]));
    metrics.appendChild(card);
  });

  var failures = document.getElementById('failures');
  if (!evaluation.failures.length) {
    failures.appendChild(el('li', null,
      'No failures on this small labelled set — the expected-best resume ranked first for every job. ' +
      'That is a statement about these ' + evaluation.jobCount + ' jobs, not about resumes in general.'));
  }
  evaluation.failures.forEach(function (failure) {
    var item = el('li');
    item.appendChild(el('span', 'q', failure.title));
    item.appendChild(document.createTextNode(
      ' — expected best ' + resumeLabel(failure.expectedBestId) + ' ranked #' + failure.expectedRank +
      '; ' + resumeLabel(failure.rankedIds[0]) + ' ranked first (score ' + pct(failure.scores[0]) +
      ' vs ' + pct(failure.scores[failure.expectedRank - 1]) + ').'));
    if (failure.labelNote) {
      item.appendChild(document.createTextNode(' ' + failure.labelNote));
    }
    failures.appendChild(item);
  });

  var tbody = document.querySelector('#eval-table tbody');
  evaluation.perJob.forEach(function (job) {
    var row = document.createElement('tr');
    row.appendChild(el('td', null, job.title));
    row.appendChild(el('td', null, resumeLabel(job.expectedBestId)));
    var first = el('td');
    first.appendChild(document.createTextNode(resumeLabel(job.rankedIds[0]) + ' '));
    first.appendChild(el('span', job.top1 ? 'pass-badge' : 'fail-badge', job.top1 ? '✓' : '✗'));
    row.appendChild(first);
    row.appendChild(el('td', 'num', String(job.expectedRank)));
    row.appendChild(el('td', 'num', pct(job.precisionAt3)));
    row.appendChild(el('td', null, job.rankedIds.slice(0, 3).map(resumeLabel).join(' · ')));
    tbody.appendChild(row);
  });
})();
