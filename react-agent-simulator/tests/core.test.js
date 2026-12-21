'use strict';
/* Node tests for the ReAct Agent Simulator core.
 * Run: node --test tests/core.test.js
 * The simulator is rule-based (no LLM); these tests pin the tool
 * semantics, the planner templates, abstention, budgets, and the
 * exact measured evaluation result. */
const test = require('node:test');
const assert = require('node:assert/strict');
const core = require('../core.js');
const data = require('../data.js');

const DOCS = data.DOCS;
const run = (task, maxSteps) =>
  core.runAgent(task, { docs: DOCS, maxSteps });

/* ---------------- calculator parser ---------------- */

test('calculator: precedence, parentheses, decimals', () => {
  assert.equal(core.calculate('2 + 3 * 4').value, 14);
  assert.equal(core.calculate('(2 + 3) * 4').value, 20);
  assert.equal(core.calculate('48 / 6 + 2.5 * 4').value, 18);
  assert.equal(core.calculate('10 - 2 - 3').value, 5); // left-assoc
  assert.equal(core.calculate('100 / 10 / 2').value, 5);
  assert.equal(core.calculate('1,000 + 234').value, 1234);
  assert.equal(core.calculate('.5 + .25').value, 0.75);
});

test('calculator: unary minus and postfix percent', () => {
  assert.equal(core.calculate('-5 + 3').value, -2);
  assert.equal(core.calculate('-(2 + 3)').value, -5);
  assert.equal(core.calculate('4 * -2').value, -8);
  assert.equal(core.calculate('50%').value, 0.5);
  assert.equal(core.calculate('200 * 10%').value, 20);
});

test('calculator: errors are reported, never Infinity or eval', () => {
  for (const expr of ['10 / 0', '10 / (5 - 5)', '', '2 +', '(2 + 3',
                      '2 3', '2 + abc', 'alert(1)', '2; 3', '()']) {
    const result = core.calculate(expr);
    assert.equal(result.ok, false, JSON.stringify(expr));
    assert.equal(typeof result.error, 'string');
  }
  assert.match(core.calculate('10 / 0').error, /Division by zero/);
});

/* ---------------- unit converter ---------------- */

test('converter: length, mass, volume with exact factors', () => {
  assert.ok(Math.abs(core.convertUnit(10, 'km', 'mi').value -
    6.2137119223733395) < 1e-12);
  assert.equal(core.convertUnit(1, 'mi', 'm').value, 1609.344);
  assert.ok(Math.abs(core.convertUnit(1, 'ft', 'in').value - 12) < 1e-12);
  assert.ok(Math.abs(core.convertUnit(5, 'kg', 'lb').value -
    11.023113109243878) < 1e-12);
  assert.ok(Math.abs(core.convertUnit(1, 'gal', 'l').value -
    3.785411784) < 1e-12);
  assert.equal(core.convertUnit(2, 'h', 'min').value, 120);
});

test('converter: temperature is affine, not a ratio', () => {
  assert.equal(core.convertUnit(0, 'C', 'F').value, 32);
  assert.equal(core.convertUnit(100, 'celsius', 'fahrenheit').value, 212);
  assert.ok(Math.abs(core.convertUnit(72, 'F', 'C').value -
    22.22222222222222) < 1e-12);
  assert.equal(core.convertUnit(273.15, 'K', 'C').value, 0);
  assert.equal(core.convertUnit(-40, 'C', 'F').value, -40);
});

test('converter: aliases normalise; bad units error', () => {
  assert.equal(core.normalizeUnit('Kilometres'), 'km');
  assert.equal(core.normalizeUnit('°F'), 'f');
  assert.equal(core.normalizeUnit('pounds'), 'lb');
  assert.equal(core.normalizeUnit('furlongs'), null);
  assert.equal(core.convertUnit(10, 'km', 'kg').ok, false);
  assert.match(core.convertUnit(10, 'km', 'kg').error, /Incompatible/);
  assert.equal(core.convertUnit(10, 'km', 'furlongs').ok, false);
  assert.equal(core.convertUnit('abc', 'km', 'mi').ok, false);
});

/* ---------------- date tool ---------------- */

test('date: days between, including leap years and sign', () => {
  assert.equal(core.daysBetween('2026-01-01', '2026-03-01').value, 59);
  assert.equal(core.daysBetween('2024-02-01', '2024-03-01').value, 29); // leap
  assert.equal(core.daysBetween('2026-03-01', '2026-01-01').value, -59);
  assert.equal(core.daysBetween('2026-03-01', '2026-01-01').absolute, 59);
  assert.equal(core.daysBetween('2026-12-21', '2026-12-21').value, 0);
});

test('date: add days across month and year boundaries', () => {
  assert.equal(core.addDays('2026-01-15', 45).value, '2026-03-01');
  assert.equal(core.addDays('2026-12-31', 1).value, '2027-01-01');
  assert.equal(core.addDays('2026-01-01', -1).value, '2025-12-31');
  assert.equal(core.addDays('2024-02-28', 1).value, '2024-02-29');
});

test('date: day of week is deterministic', () => {
  assert.equal(core.dayOfWeek('2026-12-21').value, 'Monday');
  assert.equal(core.dayOfWeek('2026-01-01').value, 'Thursday');
  assert.equal(core.dayOfWeek('1970-01-01').value, 'Thursday');
});

test('date: impossible dates are tool errors, not rollovers', () => {
  for (const bad of ['2026-02-30', '2026-13-01', '21-12-2026',
                     '2026/12/21', 'tomorrow', '']) {
    assert.equal(core.dayOfWeek(bad).ok, false, bad);
    assert.equal(core.parseDate(bad), null, bad);
  }
  assert.equal(core.addDays('2026-01-01', 1.5).ok, false);
});

/* ---------------- search + extraction ---------------- */

test('search: TF-IDF-lite ranks the right document first', () => {
  const aurora = core.searchDocs('population of Aurora City', DOCS);
  assert.equal(aurora.hits[0].id, 'aurora-city');
  assert.match(aurora.hits[0].snippet, /840,000/);
  const river = core.searchDocs('Kestrel River length tributaries', DOCS);
  assert.equal(river.hits[0].id, 'kestrel-river');
  const museum = core.searchDocs('museum visitors collection', DOCS);
  assert.equal(museum.hits[0].id, 'museum');
  // Deterministic: same query, same ranking and scores.
  assert.deepEqual(core.searchDocs('population of Aurora City', DOCS), aurora);
});

test('search: no matching terms means no hits (abstention path)', () => {
  assert.equal(core.searchDocs('quantum teleportation experiments', DOCS).hits.length, 0);
  assert.equal(core.searchDocs('the of and', DOCS).hits.length, 0);
  assert.equal(core.searchDocs('', DOCS).hits.length, 0);
});

test('extractNumber: nearest number to the hint word wins', () => {
  const aurora = DOCS[0].text;
  assert.equal(core.extractNumber(aurora, 'population').value, 840000);
  assert.equal(core.extractNumber(aurora, 'area').value, 210);
  assert.equal(core.extractNumber(aurora, 'books').value, 96000);
  const museum = DOCS.find((d) => d.id === 'museum').text;
  assert.equal(core.extractNumber(museum, 'visitors').value, 450000);
  assert.equal(core.extractNumber(museum, 'collection').value, 32000);
});

test('extractNumber: ambiguous or absent figures return null', () => {
  assert.equal(core.extractNumber(DOCS[0].text, null), null); // many numbers
  assert.equal(core.extractNumber('Exactly 42 things.', null).value, 42);
  assert.equal(core.extractNumber('No numbers here.', 'population'), null);
  assert.equal(core.extractNumber(DOCS[0].text, 'servers'), null);
});

/* ---------------- planner + agent loop ---------------- */

test('agent: search -> extract -> calculate chain with trace', () => {
  const result = run('What is 15% of the population of Aurora City according to the docs?');
  assert.equal(result.status, 'answered');
  assert.equal(result.value, 126000);
  assert.equal(result.stepsUsed, 2);
  assert.deepEqual(result.trace.map((s) => s.tool), ['search', 'calculator']);
  // $prev must be resolved to the observed figure in the action.
  assert.match(result.trace[1].action, /840000 \* 15 \/ 100/);
  assert.match(result.trace[0].observation, /Aurora City Profile/);
  for (const step of result.trace) {
    assert.ok(step.thought && step.action && step.observation);
  }
});

test('agent: convert-then-calculate and date-then-divide chains', () => {
  const conv = run('Convert 120 km to miles, then divide by 4');
  assert.equal(conv.status, 'answered');
  assert.ok(Math.abs(conv.value - 18.64113576712002) < 1e-12);
  assert.deepEqual(conv.trace.map((s) => s.tool), ['convert', 'calculator']);

  const date = run('How many days between 2026-01-01 and 2026-01-31, divided by 5?');
  assert.equal(date.value, 6);
  assert.deepEqual(date.trace.map((s) => s.tool), ['date', 'calculator']);
});

test('agent: search-then-convert and convert chain keep units', () => {
  const bridge = run('According to the docs, convert the length of Kestrel Bridge from metres to kilometres');
  assert.equal(bridge.value, 2.4);
  assert.equal(bridge.unit, 'km');
  const chain = run('Convert 2 km to m, then convert to ft');
  assert.ok(Math.abs(chain.value - 6561.679790026246) < 1e-9);
  assert.equal(chain.unit, 'ft');
  assert.match(chain.answer, /ft/);
});

test('agent: single-tool tasks of every kind', () => {
  assert.equal(run('Calculate (12 + 8) * 3 - 5').value, 55);
  assert.equal(run('What is 15% of 200?').value, 30);
  assert.ok(Math.abs(run('How many miles is 10 km?').value -
    6.2137119223733395) < 1e-12);
  assert.match(run('What day of the week is 2026-12-21?').answer, /Monday/);
  assert.match(run('What date is 45 days after 2026-01-15?').answer, /2026-03-01/);
  const search = run('According to the docs, what is the population of Aurora City?');
  assert.equal(search.value, 840000);
  assert.match(search.answer, /Aurora City Profile/);
});

test('agent: unparseable tasks abstain with an explanation', () => {
  for (const task of ['Write a poem about the moon',
                      'What is the capital of France?',
                      'If Aurora City grows by a fifth, how many residents will there be?',
                      '']) {
    const result = run(task);
    assert.equal(result.status, 'abstained', task);
    assert.equal(result.answer, null);
    assert.equal(result.stepsUsed, 0);
    assert.ok(result.reason.length > 20);
  }
});

test('agent: empty search abstains after showing the observation', () => {
  const result = run('Search the docs for quantum teleportation experiments');
  assert.equal(result.status, 'abstained');
  assert.equal(result.stepsUsed, 1);
  assert.match(result.trace[0].observation, /No document matched/);
});

test('agent: tool errors end the run and are shown in the trace', () => {
  const div = run('Calculate 10 / 0');
  assert.equal(div.status, 'tool_error');
  assert.match(div.trace[0].observation, /Division by zero/);
  assert.equal(run('Convert 10 km to kg').status, 'tool_error');
  assert.equal(run('What day of the week is 2026-02-30?').status, 'tool_error');
  // Error mid-chain: convert succeeds, then divide by zero.
  const mid = run('Convert 10 km to miles, then divide by 0');
  assert.equal(mid.status, 'tool_error');
  assert.equal(mid.stepsUsed, 2);
});

test('agent: step budget stops the loop with no answer', () => {
  const task = 'What is 15% of the population of Aurora City according to the docs?';
  const starved = run(task, 1);
  assert.equal(starved.status, 'budget_exceeded');
  assert.equal(starved.stepsUsed, 1);
  assert.equal(starved.plannedSteps, 2);
  assert.equal(starved.answer, null);
  assert.equal(run(task, 2).status, 'answered');
  assert.equal(run(task, 0).status, 'budget_exceeded');
  assert.equal(run(task).status, 'answered'); // default budget 6
  assert.equal(core.DEFAULT_BUDGET, 6);
});

test('planner: plans are inspectable step descriptors', () => {
  const plan = core.planTask('Convert 120 km to miles, then divide by 4, then multiply by 2');
  assert.equal(plan.supported, true);
  assert.equal(plan.steps.length, 3);
  assert.equal(core.planTask('Tell me a joke').supported, false);
});

/* ---------------- labelled evaluation suite ---------------- */

test('eval suite: exact measured result is 24/25 (96.0%)', () => {
  const evaluation = core.evaluateSuite(data.TASKS, DOCS);
  assert.equal(evaluation.total, 25);
  assert.equal(evaluation.passed, 24);
  assert.equal(evaluation.failed, 1);
  assert.equal(evaluation.successRate, 24 / 25);
  // The single failure is the deliberate known-limitation task.
  assert.equal(evaluation.failures[0].id, 'limit-1');
  assert.equal(evaluation.failures[0].status, 'abstained');
});

test('eval suite: per-category breakdown', () => {
  const { byCategory } = core.evaluateSuite(data.TASKS, DOCS);
  assert.deepEqual(byCategory['single-tool'], { total: 8, passed: 8 });
  assert.deepEqual(byCategory['multi-step'], { total: 8, passed: 8 });
  assert.deepEqual(byCategory.abstention, { total: 3, passed: 3 });
  assert.deepEqual(byCategory['tool-error'], { total: 3, passed: 3 });
  assert.deepEqual(byCategory.budget, { total: 2, passed: 2 });
  assert.deepEqual(byCategory['known-limitation'], { total: 1, passed: 0 });
});

test('data: 12 docs, 25 labelled tasks, samples resolve', () => {
  assert.equal(data.DOCS.length, 12);
  assert.equal(data.TASKS.length, 25);
  const ids = new Set(data.TASKS.map((t) => t.id));
  assert.equal(ids.size, 25);
  for (const id of data.SAMPLE_IDS) assert.ok(ids.has(id), id);
});
