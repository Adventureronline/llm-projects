/*
 * ReAct Agent Simulator — browser UI.
 * Renders exclusively via textContent / createElement (no innerHTML
 * with dynamic content), so task text a visitor types can never
 * inject markup. All logic lives in core.js (window.ReactCore) and
 * data.js (window.ReactData); this file only wires DOM to them.
 */
(function () {
  'use strict';

  var core = window.ReactCore;
  var data = window.ReactData;

  function el(id) { return document.getElementById(id); }
  function make(tag, className, text) {
    var node = document.createElement(tag);
    if (className) node.className = className;
    if (text != null) node.textContent = text;
    return node;
  }
  function clear(node) {
    while (node.firstChild) node.removeChild(node.firstChild);
  }

  var sampleSelect = el('sample-select');
  var taskInput = el('task-input');
  var budgetSlider = el('budget-slider');
  var budgetValue = el('budget-value');
  var runBtn = el('run-btn');
  var runStatus = el('run-status');
  var traceList = el('trace-list');
  var finalPanel = el('final-panel');
  var docsList = el('docs-list');
  var evalSummary = el('eval-summary');
  var evalStats = el('eval-stats');
  var evalFailures = el('eval-failures');
  var evalBody = el('eval-body');
  var rerunEvalBtn = el('rerun-eval-btn');

  /* ---------------- sample picker ---------------- */

  function taskById(id) {
    for (var i = 0; i < data.TASKS.length; i++) {
      if (data.TASKS[i].id === id) return data.TASKS[i];
    }
    return null;
  }

  function buildSamplePicker() {
    var custom = make('option', null, '— write your own below —');
    custom.value = '';
    sampleSelect.appendChild(custom);

    var seen = {};
    data.SAMPLE_IDS.forEach(function (id) {
      var task = taskById(id);
      if (!task) return;
      seen[id] = true;
      var opt = make('option', null, task.task);
      opt.value = id;
      sampleSelect.appendChild(opt);
    });

    var group = make('optgroup');
    group.label = 'Full labelled suite';
    data.TASKS.forEach(function (task) {
      if (seen[task.id]) return;
      var opt = make('option', null,
        '[' + task.category + '] ' + task.task +
        (task.maxSteps != null ? ' (budget ' + task.maxSteps + ')' : ''));
      opt.value = task.id;
      group.appendChild(opt);
    });
    sampleSelect.appendChild(group);
  }

  sampleSelect.addEventListener('change', function () {
    var task = taskById(sampleSelect.value);
    if (!task) return;
    taskInput.value = task.task;
    if (task.maxSteps != null) {
      budgetSlider.value = String(task.maxSteps);
      budgetValue.textContent = String(task.maxSteps);
    }
    runAgent();
  });

  budgetSlider.addEventListener('input', function () {
    budgetValue.textContent = budgetSlider.value;
  });

  /* ---------------- trace rendering ---------------- */

  var STATUS_LABELS = {
    answered: 'Final answer',
    abstained: 'Abstained — no answer invented',
    tool_error: 'Tool error — run failed honestly',
    budget_exceeded: 'Step budget exceeded — no answer'
  };

  function traceRow(label, text, className) {
    var row = make('p', 'trace-row');
    row.appendChild(make('span', 'trace-label', label));
    row.appendChild(make('span', className || null, text));
    return row;
  }

  function renderRun(run) {
    clear(traceList);
    clear(finalPanel);

    run.trace.forEach(function (entry) {
      var card = make('article',
        'trace-card' + (entry.status === 'error' ? ' error-card' : ''));
      var head = make('div', 'trace-head');
      head.appendChild(make('span', 'trace-step', 'Step ' + entry.step));
      head.appendChild(make('span', 'trace-tool', entry.tool));
      card.appendChild(head);
      card.appendChild(traceRow('Thought', entry.thought));
      card.appendChild(traceRow('Action', entry.action, 'trace-action'));
      card.appendChild(traceRow('Observation', entry.observation, 'trace-observation'));
      traceList.appendChild(card);
    });

    var finalCard = make('div', 'final-card ' + run.status);
    finalCard.appendChild(make('p', 'final-status',
      (STATUS_LABELS[run.status] || run.status) +
      ' · ' + run.stepsUsed + ' of ' + run.plannedSteps + ' planned step(s) used'));
    if (run.answer) {
      finalCard.appendChild(make('p', 'final-answer', run.answer));
    }
    if (run.reason) {
      finalCard.appendChild(make('p', 'final-reason', run.reason));
    }
    finalPanel.appendChild(finalCard);

    runStatus.textContent = run.status === 'answered'
      ? 'Answered in ' + run.stepsUsed + ' tool call(s).'
      : 'Run ended: ' + run.status.replace(/_/g, ' ') + '.';
  }

  function runAgent() {
    var task = taskInput.value.trim();
    if (!task) {
      runStatus.textContent = 'Type a task first.';
      return;
    }
    var run = core.runAgent(task, {
      docs: data.DOCS,
      maxSteps: Number(budgetSlider.value)
    });
    renderRun(run);
  }

  runBtn.addEventListener('click', runAgent);
  taskInput.addEventListener('keydown', function (event) {
    if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) runAgent();
  });

  /* ---------------- bundled docs ---------------- */

  function renderDocs() {
    data.DOCS.forEach(function (doc) {
      var details = make('details');
      details.appendChild(make('summary', null, doc.title));
      details.appendChild(make('p', null, doc.text));
      docsList.appendChild(details);
    });
  }

  /* ---------------- evaluation panel ---------------- */

  function expectedLabel(result) {
    if (result.expectedValue != null) {
      return result.expectedStatus + ' · ' + core.formatNumber(result.expectedValue);
    }
    if (result.expectedContains) {
      return result.expectedStatus + ' · contains "' + result.expectedContains + '"';
    }
    return result.expectedStatus;
  }

  function measuredLabel(result) {
    if (result.answer) return result.status + ' · ' + result.answer;
    return result.status;
  }

  function renderEval() {
    var evaluation = core.evaluateSuite(data.TASKS, data.DOCS);
    var pct = (evaluation.successRate * 100).toFixed(1);

    evalSummary.textContent =
      'Success rate: ' + evaluation.passed + ' / ' + evaluation.total +
      ' tasks (' + pct + '%). ' +
      (evaluation.failed
        ? evaluation.failed + ' failure(s), listed below — not hidden.'
        : 'No failures in this run.');

    clear(evalStats);
    Object.keys(evaluation.byCategory).forEach(function (category) {
      var bucket = evaluation.byCategory[category];
      var stat = make('div', 'stat');
      stat.appendChild(make('dt', null, category));
      var dd = make('dd', null, bucket.passed + '/' + bucket.total);
      stat.appendChild(dd);
      evalStats.appendChild(stat);
    });

    clear(evalFailures);
    if (evaluation.failures.length) {
      var heading = make('h3', null, 'Failures');
      evalFailures.appendChild(heading);
      var list = make('ul', 'failure-list');
      evaluation.failures.forEach(function (failure) {
        var item = make('li');
        item.appendChild(make('strong', null, failure.id + ': '));
        item.appendChild(document.createTextNode(
          '"' + failure.task + '" — ' + failure.detail +
          '. This is the documented known limitation: a fair phrasing ' +
          'the rule-based planner cannot parse, counted in the score.'));
        list.appendChild(item);
      });
      evalFailures.appendChild(list);
    }

    clear(evalBody);
    evaluation.results.forEach(function (result) {
      var row = make('tr');
      row.appendChild(make('td', 'task-cell', result.task));
      row.appendChild(make('td', null, result.category));
      row.appendChild(make('td', 'task-cell', expectedLabel(result)));
      row.appendChild(make('td', 'task-cell', measuredLabel(result)));
      row.appendChild(make('td', null,
        result.stepsUsed + '/' + result.plannedSteps +
        (result.maxSteps !== core.DEFAULT_BUDGET
          ? ' (budget ' + result.maxSteps + ')' : '')));
      row.appendChild(make('td', result.pass ? 'pass' : 'fail',
        result.pass ? 'pass' : 'FAIL'));
      evalBody.appendChild(row);
    });
  }

  rerunEvalBtn.addEventListener('click', renderEval);

  /* ---------------- init ---------------- */

  buildSamplePicker();
  renderDocs();
  renderEval();

  var first = taskById(data.SAMPLE_IDS[0]);
  if (first) {
    sampleSelect.value = first.id;
    taskInput.value = first.task;
  }
  runAgent();
})();
