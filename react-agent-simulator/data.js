/*
 * Bundled data for ReAct Agent Simulator.
 * Works in the browser (window.ReactData) and Node (module.exports).
 *
 * HONEST LABEL: the documents below are hand-written, fictional
 * reference notes created for this simulation. They are NOT scraped,
 * NOT real-world facts, and the search tool can only ever find what
 * is written here. The task suite is hand-labelled by the author;
 * its expected answers were computed by hand / by the tool
 * definitions, and one task is a deliberately included known
 * limitation (a phrasing the rule-based planner cannot parse), so
 * the measured success rate is not a flattering 100%.
 */
(function (root, factory) {
  'use strict';
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.ReactData = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var DOCS = [
    {
      id: 'aurora-city',
      title: 'Aurora City Profile',
      text: 'Aurora City has a population of 840,000 residents. Its land area is 210 square kilometres. The central library holds 96,000 books and the city tram network carries passengers across 14 routes.'
    },
    {
      id: 'kestrel-river',
      title: 'Kestrel River Facts',
      text: 'The Kestrel River has a length of 1,240 kilometres from its mountain source to the sea. It is joined by 18 tributaries along the way. The river basin covers 95,000 square kilometres of farmland and forest.'
    },
    {
      id: 'mount-veyra',
      title: 'Mount Veyra Survey',
      text: 'Mount Veyra rises to a height of 4,820 metres above sea level. The summit weather station records an average temperature well below freezing. Climbers usually need 6 days for the standard ascent route.'
    },
    {
      id: 'solar-farm',
      title: 'Helios Solar Farm',
      text: 'The Helios Solar Farm has a generating capacity of 350 megawatts. The site contains 900,000 solar panels spread over dry grassland. A battery hall stores energy for the evening peak.'
    },
    {
      id: 'kestrel-bridge',
      title: 'Kestrel Bridge Record',
      text: 'Kestrel Bridge has a length of 2,400 metres between its two anchorages. It opened in 1998 and now carries 60,000 vehicles per day. Two towers support the main cables above the shipping channel.'
    },
    {
      id: 'museum',
      title: 'Northgate Museum Report',
      text: 'The Northgate Museum welcomes 450,000 visitors each year. Its permanent collection holds 32,000 artifacts from five centuries of trade. School groups visit free on weekday mornings.'
    },
    {
      id: 'national-park',
      title: 'Alderwood National Park',
      text: 'Alderwood National Park protects an area of 1,500 square kilometres of old-growth forest. Rangers maintain 320 kilometres of marked trails. Surveys have recorded 210 bird species inside the park boundary.'
    },
    {
      id: 'university',
      title: 'Westfield University Overview',
      text: 'Westfield University teaches 24,000 students across nine faculties. It employs 1,800 faculty members in teaching and research roles. The university was founded in 1962 on a former orchard site.'
    },
    {
      id: 'harbour',
      title: 'Port Sable Harbour',
      text: 'Port Sable handles a cargo volume of 12,000,000 tonnes every year. The harbour has 26 berths for container and bulk ships. A new breakwater was completed after four winters of construction.'
    },
    {
      id: 'forest',
      title: 'Emberpine Forest Census',
      text: 'The Emberpine Forest census counted 2,400,000 trees above ten metres tall. Foresters estimate the oldest pines are 380 years old. Controlled burns clear undergrowth on a rotating schedule.'
    },
    {
      id: 'marathon',
      title: 'Aurora Marathon Brief',
      text: 'The Aurora Marathon expects 18,500 runners at the start line. The route follows the river for most of its course before finishing in the stadium. Volunteers staff 24 water stations along the way.'
    },
    {
      id: 'data-centre',
      title: 'Meridian Data Centre',
      text: 'The Meridian Data Centre runs 4,800 servers in four halls. Its backup generators can supply the whole site for 72 hours. Cooling uses river water in a closed loop.'
    }
  ];

  /*
   * Hand-labelled task suite. expectedStatus is one of:
   *   answered | abstained | tool_error | budget_exceeded
   * Numeric expectations carry an absolute tolerance because unit
   * conversions and percentages produce long decimals; the tolerance
   * is stated per task, not hidden. maxSteps is only set on the
   * budget cases (default budget is 6).
   */
  var TASKS = [
    /* --- single tool --- */
    { id: 'calc-1', category: 'single-tool', task: 'Calculate (12 + 8) * 3 - 5',
      expectedStatus: 'answered', expectedValue: 55, tolerance: 1e-9 },
    { id: 'calc-2', category: 'single-tool', task: 'What is 48 / 6 + 2.5 * 4?',
      expectedStatus: 'answered', expectedValue: 18, tolerance: 1e-9 },
    { id: 'convert-1', category: 'single-tool', task: 'Convert 10 km to miles',
      expectedStatus: 'answered', expectedValue: 6.2137119223733395, tolerance: 1e-9 },
    { id: 'convert-2', category: 'single-tool', task: 'Convert 72 F to C',
      expectedStatus: 'answered', expectedValue: 22.22222222222222, tolerance: 1e-9 },
    { id: 'date-1', category: 'single-tool',
      task: 'How many days between 2026-01-01 and 2026-03-01?',
      expectedStatus: 'answered', expectedValue: 59, tolerance: 0 },
    { id: 'date-2', category: 'single-tool',
      task: 'What date is 45 days after 2026-01-15?',
      expectedStatus: 'answered', expectedContains: '2026-03-01' },
    { id: 'date-3', category: 'single-tool',
      task: 'What day of the week is 2026-12-21?',
      expectedStatus: 'answered', expectedContains: 'Monday' },
    { id: 'search-1', category: 'single-tool',
      task: 'According to the docs, what is the population of Aurora City?',
      expectedStatus: 'answered', expectedValue: 840000, tolerance: 0 },

    /* --- multi-step chains --- */
    { id: 'chain-1', category: 'multi-step',
      task: 'What is 15% of the population of Aurora City according to the docs?',
      expectedStatus: 'answered', expectedValue: 126000, tolerance: 1e-9 },
    { id: 'chain-2', category: 'multi-step',
      task: 'According to the docs, what is the height of Mount Veyra divided by 2?',
      expectedStatus: 'answered', expectedValue: 2410, tolerance: 1e-9 },
    { id: 'chain-3', category: 'multi-step',
      task: 'Convert 120 km to miles, then divide by 4',
      expectedStatus: 'answered', expectedValue: 18.64113576712002, tolerance: 1e-9 },
    { id: 'chain-4', category: 'multi-step',
      task: 'How many days between 2026-01-01 and 2026-01-31, divided by 5?',
      expectedStatus: 'answered', expectedValue: 6, tolerance: 1e-9 },
    { id: 'chain-5', category: 'multi-step',
      task: 'What is 10 percent of the visitors figure for the Northgate Museum in the docs?',
      expectedStatus: 'answered', expectedValue: 45000, tolerance: 1e-9 },
    { id: 'chain-6', category: 'multi-step',
      task: 'According to the docs, convert the length of Kestrel Bridge from metres to kilometres',
      expectedStatus: 'answered', expectedValue: 2.4, tolerance: 1e-9 },
    { id: 'chain-7', category: 'multi-step',
      task: 'Convert 2 km to m, then convert to ft',
      expectedStatus: 'answered', expectedValue: 6561.679790026246, tolerance: 1e-6 },
    { id: 'chain-8', category: 'multi-step',
      task: 'According to the docs, what is the number of students at Westfield University plus 6000?',
      expectedStatus: 'answered', expectedValue: 30000, tolerance: 1e-9 },

    /* --- abstention: no rule matches / nothing in the docs --- */
    { id: 'abstain-1', category: 'abstention',
      task: 'Write a poem about the moon',
      expectedStatus: 'abstained' },
    { id: 'abstain-2', category: 'abstention',
      task: 'What is the capital of France?',
      expectedStatus: 'abstained' },
    { id: 'abstain-3', category: 'abstention',
      task: 'Search the docs for quantum teleportation experiments',
      expectedStatus: 'abstained' },

    /* --- tool errors surfaced in the trace --- */
    { id: 'error-1', category: 'tool-error', task: 'Calculate 10 / 0',
      expectedStatus: 'tool_error' },
    { id: 'error-2', category: 'tool-error', task: 'Convert 10 km to kg',
      expectedStatus: 'tool_error' },
    { id: 'error-3', category: 'tool-error',
      task: 'What day of the week is 2026-02-30?',
      expectedStatus: 'tool_error' },

    /* --- step budget --- */
    { id: 'budget-1', category: 'budget',
      task: 'What is 15% of the population of Aurora City according to the docs?',
      maxSteps: 1, expectedStatus: 'budget_exceeded' },
    { id: 'budget-2', category: 'budget',
      task: 'Convert 120 km to miles, then divide by 4, then multiply by 2',
      maxSteps: 2, expectedStatus: 'budget_exceeded' },

    /* --- known limitation: a fair question the rules cannot parse.
       Expected answer is labelled honestly, so this counts as a
       measured failure, not a hidden one. --- */
    { id: 'limit-1', category: 'known-limitation',
      task: 'If Aurora City grows by a fifth, how many residents will there be?',
      expectedStatus: 'answered', expectedValue: 1008000, tolerance: 1e-9 }
  ];

  /* Sample tasks offered in the picker first (ids into TASKS). */
  var SAMPLE_IDS = ['chain-1', 'chain-3', 'chain-4', 'search-1',
    'convert-2', 'date-3', 'error-1', 'abstain-2', 'limit-1'];

  return { DOCS: DOCS, TASKS: TASKS, SAMPLE_IDS: SAMPLE_IDS };
});
