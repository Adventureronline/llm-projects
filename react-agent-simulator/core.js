/*
 * ReAct Agent Simulator — core logic.
 * UMD module: works in the browser (window.ReactCore) and in Node
 * (module.exports), so the exact code the page runs is the code the
 * tests exercise. No dependencies, no network calls, no API keys.
 *
 * HONEST LABEL — READ THIS FIRST:
 * This is a deterministic, RULE-BASED SIMULATION of the ReAct
 * (Thought / Action / Observation) agent loop. There is NO LLM
 * anywhere in this file. The "planner" is hand-written pattern
 * matching over a fixed set of task templates; the "thoughts" are
 * template strings explaining which rule fired. It demonstrates
 * agent-loop and tool-use mechanics — decomposition, tool calls,
 * observations feeding the next step, step budgets, tool errors,
 * and abstention — it does NOT demonstrate reasoning, and it
 * cannot handle phrasings outside its templates. When no rule
 * matches, it abstains instead of inventing an answer.
 *
 * Tools (all implemented from scratch):
 *   1. calculator  — recursive-descent expression parser, no eval.
 *                    + - * / parentheses, decimals, unary minus,
 *                    postfix % (percent). Division by zero is a
 *                    tool error, not Infinity.
 *   2. search      — keyword / TF-IDF-lite ranking over bundled
 *                    documents supplied by the caller (data.js).
 *   3. convert     — length / mass / volume / temperature / time,
 *                    with incompatible-dimension errors.
 *   4. date        — days between dates, add days, day of week.
 *                    Pure functions of the input dates (UTC); the
 *                    tool never reads "today", so every result is
 *                    reproducible.
 */
(function (global, factory) {
  'use strict';
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    global.ReactCore = factory();
  }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var DEFAULT_BUDGET = 6;

  /* ---------------------------------------------------------------- */
  /* Small helpers                                                     */
  /* ---------------------------------------------------------------- */

  function formatNumber(value) {
    if (value == null || typeof value !== 'number' || !isFinite(value)) {
      return String(value);
    }
    var rounded = Math.round(value * 1e6) / 1e6;
    if (Object.is(rounded, -0)) rounded = 0;
    var parts = String(rounded).split('.');
    parts[0] = parts[0].replace(/\B(?=(\d{3})+(?!\d))/g, ',');
    return parts.join('.');
  }

  function parseLooseNumber(text) {
    if (typeof text === 'number') return text;
    var n = Number(String(text).replace(/,/g, ''));
    return isFinite(n) ? n : null;
  }

  /* ---------------------------------------------------------------- */
  /* Tool 1: calculator — tokenizer + recursive-descent parser         */
  /* Grammar:                                                          */
  /*   expr   := term (('+' | '-') term)*                              */
  /*   term   := factor (('*' | '/') factor)*                          */
  /*   factor := ('-' | '+') factor | primary ('%')*                   */
  /*   primary:= number | '(' expr ')'                                 */
  /* '%' is postfix percent (50% = 0.5), NOT modulo.                   */
  /* ---------------------------------------------------------------- */

  function tokenizeExpression(expr) {
    var tokens = [];
    var i = 0;
    var s = String(expr).replace(/×/g, '*').replace(/÷/g, '/');
    while (i < s.length) {
      var ch = s[i];
      if (ch === ' ' || ch === '\t' || ch === '\n') { i++; continue; }
      if (/[0-9]/.test(ch) || (ch === '.' && /[0-9]/.test(s[i + 1] || ''))) {
        var start = i;
        var seenDot = false;
        while (i < s.length && /[0-9.,]/.test(s[i])) {
          if (s[i] === '.') {
            if (seenDot) throw new Error('Malformed number near "' + s.slice(start, i + 1) + '"');
            seenDot = true;
          }
          i++;
        }
        var raw = s.slice(start, i);
        var value = Number(raw.replace(/,/g, ''));
        if (!isFinite(value)) throw new Error('Malformed number "' + raw + '"');
        tokens.push({ type: 'number', value: value, raw: raw });
        continue;
      }
      if ('+-*/%()'.indexOf(ch) !== -1) {
        tokens.push({ type: ch });
        i++;
        continue;
      }
      throw new Error('Unexpected character "' + ch + '" in expression');
    }
    return tokens;
  }

  function calculate(expression) {
    try {
      if (expression == null || String(expression).trim() === '') {
        throw new Error('Empty expression');
      }
      var tokens = tokenizeExpression(expression);
      if (!tokens.length) throw new Error('Empty expression');
      var pos = 0;

      function peek() { return tokens[pos] || null; }
      function consume(type) {
        if (peek() && peek().type === type) { pos++; return true; }
        return false;
      }
      function parseExpr() {
        var value = parseTerm();
        while (peek() && (peek().type === '+' || peek().type === '-')) {
          var op = tokens[pos++].type;
          var rhs = parseTerm();
          value = op === '+' ? value + rhs : value - rhs;
        }
        return value;
      }
      function parseTerm() {
        var value = parseFactor();
        while (peek() && (peek().type === '*' || peek().type === '/')) {
          var op = tokens[pos++].type;
          var rhs = parseFactor();
          if (op === '/') {
            if (rhs === 0) throw new Error('Division by zero');
            value = value / rhs;
          } else {
            value = value * rhs;
          }
        }
        return value;
      }
      function parseFactor() {
        if (consume('-')) return -parseFactor();
        if (consume('+')) return parseFactor();
        var value = parsePrimary();
        while (consume('%')) value = value / 100;
        return value;
      }
      function parsePrimary() {
        var tok = peek();
        if (!tok) throw new Error('Unexpected end of expression');
        if (tok.type === 'number') { pos++; return tok.value; }
        if (tok.type === '(') {
          pos++;
          var value = parseExpr();
          if (!consume(')')) throw new Error('Missing closing parenthesis');
          return value;
        }
        throw new Error('Unexpected "' + tok.type + '" in expression');
      }

      var result = parseExpr();
      if (pos !== tokens.length) {
        throw new Error('Unexpected trailing input in expression');
      }
      if (!isFinite(result)) throw new Error('Result is not finite');
      return { ok: true, value: result, expression: String(expression) };
    } catch (err) {
      return { ok: false, error: err.message, expression: String(expression) };
    }
  }

  /* ---------------------------------------------------------------- */
  /* Tool 2: unit converter                                            */
  /* ---------------------------------------------------------------- */

  var UNITS = {
    /* canonical: {dimension, toBase factor, display} */
    km: { dimension: 'length', factor: 1000, display: 'km' },
    m: { dimension: 'length', factor: 1, display: 'm' },
    cm: { dimension: 'length', factor: 0.01, display: 'cm' },
    mi: { dimension: 'length', factor: 1609.344, display: 'mi' },
    ft: { dimension: 'length', factor: 0.3048, display: 'ft' },
    yd: { dimension: 'length', factor: 0.9144, display: 'yd' },
    in: { dimension: 'length', factor: 0.0254, display: 'in' },
    kg: { dimension: 'mass', factor: 1, display: 'kg' },
    g: { dimension: 'mass', factor: 0.001, display: 'g' },
    lb: { dimension: 'mass', factor: 0.45359237, display: 'lb' },
    oz: { dimension: 'mass', factor: 0.028349523125, display: 'oz' },
    t: { dimension: 'mass', factor: 1000, display: 't' },
    l: { dimension: 'volume', factor: 1, display: 'L' },
    ml: { dimension: 'volume', factor: 0.001, display: 'mL' },
    gal: { dimension: 'volume', factor: 3.785411784, display: 'gal' },
    c: { dimension: 'temperature', display: '°C' },
    f: { dimension: 'temperature', display: '°F' },
    k: { dimension: 'temperature', display: 'K' },
    h: { dimension: 'time', factor: 3600, display: 'h' },
    min: { dimension: 'time', factor: 60, display: 'min' },
    s: { dimension: 'time', factor: 1, display: 's' }
  };

  var UNIT_ALIASES = {
    kilometre: 'km', kilometres: 'km', kilometer: 'km', kilometers: 'km', kms: 'km',
    metre: 'm', metres: 'm', meter: 'm', meters: 'm',
    centimetre: 'cm', centimetres: 'cm', centimeter: 'cm', centimeters: 'cm',
    mile: 'mi', miles: 'mi',
    foot: 'ft', feet: 'ft',
    yard: 'yd', yards: 'yd',
    inch: 'in', inches: 'in',
    kilogram: 'kg', kilograms: 'kg', kgs: 'kg',
    gram: 'g', grams: 'g',
    pound: 'lb', pounds: 'lb', lbs: 'lb',
    ounce: 'oz', ounces: 'oz',
    tonne: 't', tonnes: 't', ton: 't', tons: 't',
    litre: 'l', litres: 'l', liter: 'l', liters: 'l',
    millilitre: 'ml', millilitres: 'ml', milliliter: 'ml', milliliters: 'ml',
    gallon: 'gal', gallons: 'gal',
    celsius: 'c', centigrade: 'c',
    fahrenheit: 'f',
    kelvin: 'k',
    hour: 'h', hours: 'h', hr: 'h', hrs: 'h',
    minute: 'min', minutes: 'min', mins: 'min',
    second: 's', seconds: 's', sec: 's', secs: 's'
  };

  function normalizeUnit(unit) {
    if (unit == null) return null;
    var key = String(unit).trim().toLowerCase().replace(/^°/, '');
    if (Object.prototype.hasOwnProperty.call(UNITS, key)) return key;
    if (Object.prototype.hasOwnProperty.call(UNIT_ALIASES, key)) return UNIT_ALIASES[key];
    return null;
  }

  function toCelsius(value, from) {
    if (from === 'c') return value;
    if (from === 'f') return (value - 32) * 5 / 9;
    return value - 273.15; /* kelvin */
  }
  function fromCelsius(value, to) {
    if (to === 'c') return value;
    if (to === 'f') return value * 9 / 5 + 32;
    return value + 273.15;
  }

  function convertUnit(value, fromUnit, toUnit) {
    var from = normalizeUnit(fromUnit);
    var to = normalizeUnit(toUnit);
    var amount = parseLooseNumber(value);
    if (amount == null) return { ok: false, error: 'Not a number: "' + value + '"' };
    if (!from) return { ok: false, error: 'Unknown unit: "' + fromUnit + '"' };
    if (!to) return { ok: false, error: 'Unknown unit: "' + toUnit + '"' };
    if (UNITS[from].dimension !== UNITS[to].dimension) {
      return {
        ok: false,
        error: 'Incompatible units: ' + UNITS[from].display + ' is ' +
          UNITS[from].dimension + ', ' + UNITS[to].display + ' is ' +
          UNITS[to].dimension
      };
    }
    var result;
    if (UNITS[from].dimension === 'temperature') {
      result = fromCelsius(toCelsius(amount, from), to);
    } else {
      result = amount * UNITS[from].factor / UNITS[to].factor;
    }
    return {
      ok: true, value: result, from: from, to: to,
      fromDisplay: UNITS[from].display, toDisplay: UNITS[to].display,
      dimension: UNITS[from].dimension
    };
  }

  /* ---------------------------------------------------------------- */
  /* Tool 3: date tool (UTC, deterministic, never reads "today")       */
  /* ---------------------------------------------------------------- */

  var WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday',
    'Thursday', 'Friday', 'Saturday'];

  function parseDate(text) {
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(text || '').trim());
    if (!m) return null;
    var year = Number(m[1]), month = Number(m[2]), day = Number(m[3]);
    var ms = Date.UTC(year, month - 1, day);
    var d = new Date(ms);
    /* Reject overflow dates like 2026-02-30, which Date.UTC would
     * silently roll into March. */
    if (d.getUTCFullYear() !== year || d.getUTCMonth() !== month - 1 ||
        d.getUTCDate() !== day) {
      return null;
    }
    return { year: year, month: month, day: day, ms: ms, iso: m[0] };
  }

  function isoFromMs(ms) {
    var d = new Date(ms);
    function pad(n) { return (n < 10 ? '0' : '') + n; }
    return d.getUTCFullYear() + '-' + pad(d.getUTCMonth() + 1) + '-' +
      pad(d.getUTCDate());
  }

  var DAY_MS = 86400000;

  function daysBetween(startIso, endIso) {
    var a = parseDate(startIso), b = parseDate(endIso);
    if (!a) return { ok: false, error: 'Invalid date: "' + startIso + '" (want YYYY-MM-DD)' };
    if (!b) return { ok: false, error: 'Invalid date: "' + endIso + '" (want YYYY-MM-DD)' };
    var days = Math.round((b.ms - a.ms) / DAY_MS);
    return { ok: true, value: days, absolute: Math.abs(days), from: a.iso, to: b.iso };
  }

  function addDays(iso, amount) {
    var a = parseDate(iso);
    if (!a) return { ok: false, error: 'Invalid date: "' + iso + '" (want YYYY-MM-DD)' };
    var n = parseLooseNumber(amount);
    if (n == null || Math.floor(n) !== n) {
      return { ok: false, error: 'Day offset must be a whole number: "' + amount + '"' };
    }
    var ms = a.ms + n * DAY_MS;
    return { ok: true, value: isoFromMs(ms), from: a.iso, offset: n };
  }

  function dayOfWeek(iso) {
    var a = parseDate(iso);
    if (!a) return { ok: false, error: 'Invalid date: "' + iso + '" (want YYYY-MM-DD)' };
    return { ok: true, value: WEEKDAYS[new Date(a.ms).getUTCDay()], date: a.iso };
  }

  /* ---------------------------------------------------------------- */
  /* Tool 4: search over bundled docs (keyword / TF-IDF-lite)          */
  /* ---------------------------------------------------------------- */

  var STOPWORDS = {};
  ('a an the of in on at to for and or is are was were be been what ' +
   'which who whom how many much does do did according docs doc ' +
   'document documents figure number say says about from with by ' +
   'it its this that there their').split(' ').forEach(function (w) {
    STOPWORDS[w] = true;
  });

  function tokenizeText(text) {
    return String(text || '').toLowerCase()
      .split(/[^a-z0-9]+/)
      .filter(function (w) { return w.length > 1 && !STOPWORDS[w]; });
  }

  function countTokens(tokens) {
    var counts = {};
    tokens.forEach(function (t) { counts[t] = (counts[t] || 0) + 1; });
    return counts;
  }

  function bestSnippet(text, queryTerms) {
    var sentences = String(text).split(/(?<=[.!?])\s+/).filter(Boolean);
    var best = sentences[0] || String(text);
    var bestScore = -1;
    sentences.forEach(function (sentence) {
      var words = {};
      tokenizeText(sentence).forEach(function (w) { words[w] = true; });
      var score = 0;
      queryTerms.forEach(function (t) { if (words[t]) score++; });
      if (score > bestScore) { bestScore = score; best = sentence; }
    });
    return best.trim();
  }

  /*
   * TF-IDF-lite: score = sum over query terms of
   *   (bodyCount + 3 * titleCount) * idf / sqrt(docTokenCount),
   * idf = log((N + 1) / (df + 1)) + 1. Ties break by document
   * order, so ranking is fully deterministic.
   */
  function searchDocs(query, docs, limit) {
    var list = Array.isArray(docs) ? docs : [];
    var terms = [];
    tokenizeText(query).forEach(function (t) {
      if (terms.indexOf(t) === -1) terms.push(t);
    });
    if (!terms.length || !list.length) return { ok: true, query: String(query), terms: terms, hits: [] };

    var prepared = list.map(function (doc, index) {
      var bodyTokens = tokenizeText(doc.text);
      return {
        doc: doc, index: index,
        body: countTokens(bodyTokens),
        title: countTokens(tokenizeText(doc.title)),
        length: Math.max(1, bodyTokens.length)
      };
    });

    var idf = {};
    terms.forEach(function (term) {
      var df = 0;
      prepared.forEach(function (p) {
        if (p.body[term] || p.title[term]) df++;
      });
      idf[term] = Math.log((list.length + 1) / (df + 1)) + 1;
    });

    var hits = [];
    prepared.forEach(function (p) {
      var score = 0;
      terms.forEach(function (term) {
        var tf = (p.body[term] || 0) + 3 * (p.title[term] || 0);
        if (tf > 0) score += tf * idf[term];
      });
      score = score / Math.sqrt(p.length);
      if (score > 0) {
        hits.push({
          id: p.doc.id, title: p.doc.title, text: p.doc.text,
          score: score, index: p.index,
          snippet: bestSnippet(p.doc.text, terms)
        });
      }
    });
    hits.sort(function (a, b) {
      return (b.score - a.score) || (a.index - b.index);
    });
    var capped = hits.slice(0, limit == null ? 3 : limit);
    capped.forEach(function (h) { delete h.index; });
    return { ok: true, query: String(query), terms: terms, hits: capped };
  }

  /*
   * Extract the number a question is asking about. With a hint word
   * (e.g. "population"), take the number closest to a hint
   * occurrence, within 60 characters — "population of 840,000" and
   * "450,000 visitors" both work. Without a hint, only a document
   * containing exactly one number is unambiguous. Anything else
   * returns null so the agent abstains instead of guessing.
   */
  function extractNumber(text, hint) {
    var numbers = [];
    var re = /-?\d[\d,]*(?:\.\d+)?/g;
    var m;
    while ((m = re.exec(String(text))) !== null) {
      numbers.push({
        value: Number(m[0].replace(/,/g, '')),
        raw: m[0], start: m.index, end: m.index + m[0].length
      });
    }
    if (!numbers.length) return null;
    if (!hint) return numbers.length === 1 ? numbers[0] : null;

    var variants = [hint];
    if (/s$/.test(hint)) variants.push(hint.slice(0, -1));
    else variants.push(hint + 's');
    var hintSpans = [];
    variants.forEach(function (variant) {
      var hre = new RegExp('\\b' + variant + '\\b', 'gi');
      var hm;
      while ((hm = hre.exec(String(text))) !== null) {
        hintSpans.push({ start: hm.index, end: hm.index + hm[0].length });
      }
    });
    if (!hintSpans.length) return null;

    var best = null;
    numbers.forEach(function (num) {
      hintSpans.forEach(function (span) {
        var gap = num.start >= span.end
          ? num.start - span.end
          : span.start - num.end;
        if (gap >= 0 && gap <= 60 && (!best || gap < best.gap)) {
          best = { value: num.value, raw: num.raw, gap: gap };
        }
      });
    });
    return best;
  }

  /* ---------------------------------------------------------------- */
  /* Planner: hand-written rules over task templates                   */
  /*                                                                   */
  /* A plan is a list of serialisable step descriptors. "$prev" in an  */
  /* expression / value slot means "the numeric result of the         */
  /* previous step" — that is how observations feed later actions,    */
  /* exactly the ReAct loop being simulated.                           */
  /* ---------------------------------------------------------------- */

  var HINTS = ['population', 'residents', 'height', 'length', 'area',
    'visitors', 'students', 'faculty', 'capacity', 'servers', 'books',
    'collection', 'trails', 'species', 'runners', 'vehicles', 'cargo',
    'trees', 'panels', 'tributaries', 'artifacts', 'berths', 'routes',
    'stations', 'generators'];

  function detectHint(text) {
    var lower = String(text).toLowerCase();
    for (var i = 0; i < HINTS.length; i++) {
      if (new RegExp('\\b' + HINTS[i] + '\\b').test(lower)) return HINTS[i];
    }
    return null;
  }

  var NUMBER_SRC = '-?\\d[\\d,]*(?:\\.\\d+)?';
  var UNIT_SRC = '°?[a-zA-Z]+';
  var DATE_SRC = '\\d{4}-\\d{2}-\\d{2}';

  /* Split off trailing chain operations:
   * ", then divide by 4", " then convert to ft", " plus 6000",
   * ", divided by 5", " and multiply by 2", ... */
  function splitTrailingOps(text) {
    var re = new RegExp(
      '(?:,?\\s*(?:then|and)\\s+|,\\s*|\\s+)' +
      '(?:(multiply|multiplied|divide|divided|add|subtract|plus|minus)\\s+(?:by\\s+)?(' +
      NUMBER_SRC + ')|convert\\s+(?:it\\s+)?to\\s+(' + UNIT_SRC + '))',
      'gi');
    var ops = [];
    var firstIndex = -1;
    var m;
    while ((m = re.exec(text)) !== null) {
      if (firstIndex === -1) firstIndex = m.index;
      if (m[3] != null) {
        ops.push({ kind: 'convert', to: m[3] });
      } else {
        var verb = m[1].toLowerCase();
        var symbol = (verb === 'multiply' || verb === 'multiplied') ? '*'
          : (verb === 'divide' || verb === 'divided') ? '/'
          : (verb === 'add' || verb === 'plus') ? '+' : '-';
        ops.push({ kind: 'arithmetic', symbol: symbol, operand: m[2] });
      }
    }
    if (!ops.length) return { base: text, ops: [] };
    return { base: text.slice(0, firstIndex).trim(), ops: ops };
  }

  function unsupported(reason) {
    return { supported: false, reason: reason, steps: [] };
  }

  var UNSUPPORTED_REASON =
    'No planner rule matches this task. This simulator only handles: ' +
    'arithmetic ("Calculate (12 + 8) * 3"), unit conversion ' +
    '("Convert 10 km to miles"), date questions with YYYY-MM-DD dates, ' +
    'questions about the bundled docs ("According to the docs, what is ' +
    'the population of Aurora City?"), percentages of a doc figure, and ' +
    'chains of those joined with "then divide by …" / "then convert ' +
    'to …". Rather than invent an answer, the agent abstains.';

  function planTask(taskText) {
    var text = String(taskText == null ? '' : taskText)
      .replace(/\s+/g, ' ').trim().replace(/[?.]\s*$/, '');
    if (!text) return unsupported('Empty task. ' + UNSUPPORTED_REASON);

    var split = splitTrailingOps(text);
    var base = split.base;
    var ops = split.ops;
    var steps = [];
    var answerKind = null;   /* how to phrase the final answer */
    var numeric = false;     /* does the base plan yield a number? */
    var currentUnit = null;  /* unit of $prev, when known */
    var m;

    /* --- percent of a number, or of a figure in the docs --- */
    m = new RegExp('^(?:what is|calculate|compute)?\\s*(' + NUMBER_SRC +
      ')\\s*(?:%|percent)\\s+of\\s+(.+)$', 'i').exec(base);
    if (m) {
      var pct = m[1];
      var rest = m[2].trim();
      if (new RegExp('^' + NUMBER_SRC + '$').test(rest)) {
        steps.push({
          tool: 'calculator',
          thought: 'Rule matched: percent of a plain number, so this is a single calculator call.',
          expression: rest.replace(/,/g, '') + ' * ' + pct + ' / 100'
        });
      } else {
        var pctHint = detectHint(rest);
        steps.push({
          tool: 'search',
          thought: 'Rule matched: percent of a figure in the docs. First I need the figure itself, so I search the bundled docs' +
            (pctHint ? ' and extract the number nearest "' + pctHint + '".' : '.'),
          query: rest, hint: pctHint
        });
        steps.push({
          tool: 'calculator',
          thought: 'Now apply the percentage to the figure from the observation.',
          expression: '$prev * ' + pct + ' / 100'
        });
      }
      answerKind = 'percent';
      numeric = true;
    }

    /* --- convert a figure from the docs --- */
    if (!steps.length) {
      m = new RegExp('convert\\s+the\\s+(.+?)\\s+from\\s+(' + UNIT_SRC +
        ')\\s+to\\s+(' + UNIT_SRC + ')$', 'i').exec(base);
      if (m) {
        var convHint = detectHint(m[1]);
        steps.push({
          tool: 'search',
          thought: 'Rule matched: convert a figure from the docs. First search for the figure' +
            (convHint ? ' (extracting the number nearest "' + convHint + '")' : '') + '.',
          query: m[1], hint: convHint
        });
        steps.push({
          tool: 'convert',
          thought: 'Convert the observed figure to the requested unit.',
          value: '$prev', from: m[2], to: m[3]
        });
        answerKind = 'convert';
        numeric = true;
        currentUnit = normalizeUnit(m[3]);
      }
    }

    /* --- plain unit conversion --- */
    if (!steps.length) {
      m = new RegExp('convert\\s+(' + NUMBER_SRC + ')\\s*(' + UNIT_SRC +
        ')\\s+to\\s+(' + UNIT_SRC + ')', 'i').exec(base) ||
        new RegExp('how many\\s+(' + UNIT_SRC + ')\\s+(?:is|are|in)\\s+(' +
          NUMBER_SRC + ')\\s*(' + UNIT_SRC + ')', 'i').exec(base);
      if (m) {
        var isHowMany = /^how many/i.test(m[0]);
        var value = isHowMany ? m[2] : m[1];
        var from = isHowMany ? m[3] : m[2];
        var to = isHowMany ? m[1] : m[3];
        steps.push({
          tool: 'convert',
          thought: 'Rule matched: unit conversion, one converter call.',
          value: value, from: from, to: to
        });
        answerKind = 'convert';
        numeric = true;
        currentUnit = normalizeUnit(to);
      }
    }

    /* --- date questions --- */
    if (!steps.length) {
      m = new RegExp('(?:day of the week|weekday|what day is).*?(' + DATE_SRC + ')', 'i').exec(base);
      if (m) {
        steps.push({
          tool: 'date', operation: 'dayOfWeek', date: m[1],
          thought: 'Rule matched: day-of-week question, one date-tool call.'
        });
        answerKind = 'weekday';
      }
    }
    if (!steps.length) {
      m = new RegExp('(' + NUMBER_SRC + ')\\s+days?\\s+after\\s+(' + DATE_SRC + ')', 'i').exec(base) ||
        new RegExp('add\\s+(' + NUMBER_SRC + ')\\s+days?\\s+to\\s+(' + DATE_SRC + ')', 'i').exec(base);
      if (m) {
        steps.push({
          tool: 'date', operation: 'addDays', date: m[2], amount: m[1],
          thought: 'Rule matched: date arithmetic, one date-tool call.'
        });
        answerKind = 'addDays';
      }
    }
    if (!steps.length) {
      m = new RegExp('days?\\s+between\\s+(' + DATE_SRC + ')\\s+and\\s+(' + DATE_SRC + ')', 'i').exec(base) ||
        new RegExp('how many days?\\s+from\\s+(' + DATE_SRC + ')\\s+to\\s+(' + DATE_SRC + ')', 'i').exec(base);
      if (m) {
        steps.push({
          tool: 'date', operation: 'daysBetween', from: m[1], to: m[2],
          thought: 'Rule matched: days-between-dates question, one date-tool call.'
        });
        answerKind = 'daysBetween';
        numeric = true;
      }
    }

    /* --- search the bundled docs --- */
    if (!steps.length) {
      var query = null;
      m = /search\s+(?:the\s+)?docs?\s+for\s+(.+)$/i.exec(base) ||
        /what does the docs?\s+say about\s+(.+)$/i.exec(base);
      if (m) {
        query = m[1];
      } else if (/\bdocs?\b/i.test(base)) {
        query = base
          .replace(/according to the docs?,?/i, '')
          .replace(/in the docs?,?/i, '')
          .replace(/from the docs?,?/i, '')
          .trim();
      } else if (detectHint(base) && /^(what|how many|how much)\b/i.test(base)) {
        /* "What is the population of Aurora City?" — a figure
         * question with a known hint word is treated as a docs
         * question. No hint word, no search: that is what keeps
         * "What is the capital of France?" an abstention. */
        query = base;
      }
      if (query) {
        var hint = detectHint(query);
        steps.push({
          tool: 'search',
          thought: 'Rule matched: question about the bundled docs, so I search them' +
            (hint ? ' and extract the number nearest "' + hint + '".'
                  : ' and quote the best-matching passage.'),
          query: query, hint: hint
        });
        answerKind = hint ? 'searchFigure' : 'searchSnippet';
        numeric = !!hint;
      }
    }

    /* --- plain arithmetic --- */
    if (!steps.length) {
      var expr = base.replace(/^(what is|calculate|compute|evaluate)\s+/i, '').trim();
      if (/^[-+0-9.,\s()*/%×÷]+$/.test(expr) && /\d/.test(expr) &&
          /[-+*/%×÷()]/.test(expr)) {
        steps.push({
          tool: 'calculator',
          thought: 'Rule matched: pure arithmetic expression, one calculator call.',
          expression: expr
        });
        answerKind = 'calculator';
        numeric = true;
      }
    }

    if (!steps.length) return unsupported(UNSUPPORTED_REASON);

    /* --- trailing chain operations become extra steps --- */
    for (var i = 0; i < ops.length; i++) {
      var op = ops[i];
      if (!numeric) {
        return unsupported(
          'The first part of this task does not produce a number, so the ' +
          'chained operation after it cannot be applied. ' + UNSUPPORTED_REASON);
      }
      if (op.kind === 'arithmetic') {
        steps.push({
          tool: 'calculator',
          thought: 'Chain rule: apply the next arithmetic operation to the previous observation.',
          expression: '$prev ' + op.symbol + ' ' + op.operand.replace(/,/g, '')
        });
        answerKind = 'chain';
      } else {
        if (!currentUnit) {
          return unsupported(
            'A chained "convert to …" needs a known current unit, and the ' +
            'previous step does not provide one. ' + UNSUPPORTED_REASON);
        }
        steps.push({
          tool: 'convert',
          thought: 'Chain rule: convert the previous observation to the next unit.',
          value: '$prev', from: currentUnit, to: op.to
        });
        currentUnit = normalizeUnit(op.to);
        answerKind = 'chain';
      }
    }

    return {
      supported: true, steps: steps, answerKind: answerKind,
      finalUnit: currentUnit
    };
  }

  /* ---------------------------------------------------------------- */
  /* Agent loop: Thought -> Action -> Observation, with a step budget */
  /* ---------------------------------------------------------------- */

  function actionString(step, state) {
    if (step.tool === 'calculator') {
      return 'calculator("' + resolveExpression(step.expression, state) + '")';
    }
    if (step.tool === 'search') {
      return 'search("' + step.query + '"' +
        (step.hint ? ', hint="' + step.hint + '"' : '') + ')';
    }
    if (step.tool === 'convert') {
      var v = step.value === '$prev' ? state.value : parseLooseNumber(step.value);
      return 'convert(' + formatNumber(v) + ', "' + step.from + '", "' + step.to + '")';
    }
    if (step.tool === 'date') {
      if (step.operation === 'daysBetween') {
        return 'date.daysBetween("' + step.from + '", "' + step.to + '")';
      }
      if (step.operation === 'addDays') {
        return 'date.addDays("' + step.date + '", ' + step.amount + ')';
      }
      return 'date.dayOfWeek("' + step.date + '")';
    }
    return step.tool;
  }

  function resolveExpression(expression, state) {
    return String(expression).replace(/\$prev/g,
      state.value == null ? '$prev' : String(state.value));
  }

  function executeStep(step, state, docs, isLastStep) {
    if (step.tool === 'calculator') {
      var expr = resolveExpression(step.expression, state);
      var calc = calculate(expr);
      if (!calc.ok) {
        return { status: 'error', observation: 'Calculator error: ' + calc.error + '.' };
      }
      state.value = calc.value;
      state.unit = null;
      return {
        status: 'ok',
        observation: expr + ' = ' + formatNumber(calc.value) + '.'
      };
    }

    if (step.tool === 'convert') {
      var amount = step.value === '$prev' ? state.value : parseLooseNumber(step.value);
      var conv = convertUnit(amount, step.from, step.to);
      if (!conv.ok) {
        return { status: 'error', observation: 'Converter error: ' + conv.error + '.' };
      }
      state.value = conv.value;
      state.unit = conv.to;
      state.converted = {
        amount: amount, fromDisplay: conv.fromDisplay, toDisplay: conv.toDisplay
      };
      return {
        status: 'ok',
        observation: formatNumber(amount) + ' ' + conv.fromDisplay + ' = ' +
          formatNumber(conv.value) + ' ' + conv.toDisplay + '.'
      };
    }

    if (step.tool === 'date') {
      var result;
      if (step.operation === 'daysBetween') {
        result = daysBetween(step.from, step.to);
        if (!result.ok) return { status: 'error', observation: 'Date tool error: ' + result.error + '.' };
        state.value = result.value;
        state.unit = null;
        state.dateInfo = result;
        return {
          status: 'ok',
          observation: 'From ' + result.from + ' to ' + result.to + ' is ' +
            formatNumber(result.value) + ' days.'
        };
      }
      if (step.operation === 'addDays') {
        result = addDays(step.date, step.amount);
        if (!result.ok) return { status: 'error', observation: 'Date tool error: ' + result.error + '.' };
        state.dateInfo = result;
        return {
          status: 'ok',
          observation: result.from + ' plus ' + formatNumber(result.offset) +
            ' days is ' + result.value + '.'
        };
      }
      result = dayOfWeek(step.date);
      if (!result.ok) return { status: 'error', observation: 'Date tool error: ' + result.error + '.' };
      state.dateInfo = result;
      return {
        status: 'ok',
        observation: result.date + ' falls on a ' + result.value + '.'
      };
    }

    if (step.tool === 'search') {
      var found = searchDocs(step.query, docs, 3);
      if (!found.hits.length) {
        return {
          status: 'no_hits',
          observation: 'No document matched the query terms (' +
            (found.terms.join(', ') || 'none') + '). The bundled docs ' +
            'contain nothing on this, so there is no figure to use.'
        };
      }
      var top = found.hits[0];
      state.docTitle = top.title;
      state.snippet = top.snippet;
      state.hint = step.hint;
      var lines = found.hits.map(function (hit, idx) {
        return (idx + 1) + '. "' + hit.title + '" (score ' +
          hit.score.toFixed(3) + ') — ' + hit.snippet;
      });
      var extracted = extractNumber(top.text, step.hint);
      if (extracted) {
        state.value = extracted.value;
        state.unit = null;
        lines.push('Extracted figure' +
          (step.hint ? ' nearest "' + step.hint + '"' : '') +
          ': ' + formatNumber(extracted.value) + '.');
        return { status: 'ok', observation: lines.join('\n') };
      }
      if (step.hint || !isLastStep) {
        return {
          status: 'no_figure',
          observation: lines.join('\n') +
            '\nNo unambiguous figure could be extracted from the top ' +
            'document, so the agent stops instead of guessing one.'
        };
      }
      return { status: 'ok', observation: lines.join('\n') };
    }

    return { status: 'error', observation: 'Unknown tool: ' + step.tool };
  }

  function composeAnswer(plan, state) {
    var kind = plan.answerKind;
    if (kind === 'searchFigure') {
      return 'According to "' + state.docTitle + '", the ' + state.hint +
        ' figure is ' + formatNumber(state.value) + '.';
    }
    if (kind === 'searchSnippet') {
      return 'From "' + state.docTitle + '": ' + state.snippet;
    }
    if (kind === 'weekday') {
      return state.dateInfo.date + ' is a ' + state.dateInfo.value + '.';
    }
    if (kind === 'addDays') {
      return formatNumber(state.dateInfo.offset) + ' days after ' +
        state.dateInfo.from + ' is ' + state.dateInfo.value + '.';
    }
    if (kind === 'daysBetween') {
      return 'There are ' + formatNumber(state.dateInfo.absolute) +
        ' days between ' + state.dateInfo.from + ' and ' +
        state.dateInfo.to + '.';
    }
    if (kind === 'convert' && state.converted) {
      return formatNumber(state.converted.amount) + ' ' +
        state.converted.fromDisplay + ' = ' + formatNumber(state.value) +
        ' ' + state.converted.toDisplay + '.';
    }
    var unitSuffix = '';
    if (state.unit && UNITS[state.unit]) {
      unitSuffix = ' ' + UNITS[state.unit].display;
    }
    return 'The answer is ' + formatNumber(state.value) + unitSuffix + '.';
  }

  /*
   * Run one task through the simulated loop.
   * options: { docs: [...], maxSteps: number (default 6) }
   * Returns { status, answer, value, unit, trace, stepsUsed,
   *           plannedSteps, reason }
   * status: answered | abstained | tool_error | budget_exceeded
   */
  function runAgent(taskText, options) {
    var opts = options || {};
    var docs = opts.docs || [];
    var budget = opts.maxSteps == null ? DEFAULT_BUDGET : opts.maxSteps;
    var plan = planTask(taskText);

    if (!plan.supported) {
      return {
        status: 'abstained', answer: null, value: null, unit: null,
        trace: [], stepsUsed: 0, plannedSteps: 0, reason: plan.reason
      };
    }

    var state = { value: null, unit: null };
    var trace = [];
    var stepsToRun = Math.min(plan.steps.length, Math.max(0, budget));

    for (var i = 0; i < stepsToRun; i++) {
      var step = plan.steps[i];
      /* Capture the action BEFORE executing: it must show the inputs
       * as they were (e.g. $prev resolved to the previous value). */
      var action = actionString(step, state);
      var outcome = executeStep(step, state, docs, i === plan.steps.length - 1);
      trace.push({
        step: i + 1,
        thought: step.thought,
        tool: step.tool,
        action: action,
        observation: outcome.observation,
        status: outcome.status
      });
      if (outcome.status === 'error') {
        return {
          status: 'tool_error', answer: null, value: null, unit: null,
          trace: trace, stepsUsed: trace.length,
          plannedSteps: plan.steps.length,
          reason: 'A tool returned an error (see the trace). The agent ' +
            'reports the failure instead of inventing a result.'
        };
      }
      if (outcome.status === 'no_hits' || outcome.status === 'no_figure') {
        return {
          status: 'abstained', answer: null, value: null, unit: null,
          trace: trace, stepsUsed: trace.length,
          plannedSteps: plan.steps.length,
          reason: 'The search observation did not provide what the task ' +
            'needs, so the agent abstains rather than guessing.'
        };
      }
    }

    if (plan.steps.length > budget) {
      return {
        status: 'budget_exceeded', answer: null, value: null, unit: null,
        trace: trace, stepsUsed: trace.length,
        plannedSteps: plan.steps.length,
        reason: 'Step budget exceeded: this plan needs ' + plan.steps.length +
          ' tool calls but the budget is ' + budget + '. The agent stops ' +
          'with no answer — raise the budget to let it finish.'
      };
    }

    return {
      status: 'answered',
      answer: composeAnswer(plan, state),
      value: state.value,
      unit: state.unit,
      trace: trace, stepsUsed: trace.length,
      plannedSteps: plan.steps.length,
      reason: null
    };
  }

  /* ---------------------------------------------------------------- */
  /* Labelled evaluation suite                                         */
  /* ---------------------------------------------------------------- */

  function evaluateSuite(tasks, docs) {
    var results = (tasks || []).map(function (task) {
      var run = runAgent(task.task, {
        docs: docs,
        maxSteps: task.maxSteps == null ? DEFAULT_BUDGET : task.maxSteps
      });
      var pass = run.status === task.expectedStatus;
      var detail = '';
      if (pass && task.expectedValue != null) {
        var tol = task.tolerance == null ? 1e-9 : task.tolerance;
        pass = run.value != null &&
          Math.abs(run.value - task.expectedValue) <= tol;
        if (!pass) {
          detail = 'expected value ' + task.expectedValue + ' ± ' + tol +
            ', got ' + run.value;
        }
      }
      if (pass && task.expectedContains != null) {
        pass = !!run.answer && run.answer.indexOf(task.expectedContains) !== -1;
        if (!pass) {
          detail = 'expected answer containing "' + task.expectedContains +
            '", got "' + run.answer + '"';
        }
      }
      if (!pass && !detail) {
        detail = 'expected status ' + task.expectedStatus + ', got ' + run.status;
      }
      return {
        id: task.id, category: task.category, task: task.task,
        maxSteps: task.maxSteps == null ? DEFAULT_BUDGET : task.maxSteps,
        expectedStatus: task.expectedStatus,
        expectedValue: task.expectedValue == null ? null : task.expectedValue,
        expectedContains: task.expectedContains || null,
        status: run.status, answer: run.answer, value: run.value,
        stepsUsed: run.stepsUsed, plannedSteps: run.plannedSteps,
        pass: pass, detail: detail
      };
    });

    var passed = results.filter(function (r) { return r.pass; }).length;
    var byCategory = {};
    results.forEach(function (r) {
      if (!byCategory[r.category]) byCategory[r.category] = { total: 0, passed: 0 };
      byCategory[r.category].total++;
      if (r.pass) byCategory[r.category].passed++;
    });

    return {
      total: results.length,
      passed: passed,
      failed: results.length - passed,
      successRate: results.length ? passed / results.length : 0,
      byCategory: byCategory,
      failures: results.filter(function (r) { return !r.pass; }),
      results: results
    };
  }

  return {
    DEFAULT_BUDGET: DEFAULT_BUDGET,
    calculate: calculate,
    convertUnit: convertUnit,
    normalizeUnit: normalizeUnit,
    parseDate: parseDate,
    daysBetween: daysBetween,
    addDays: addDays,
    dayOfWeek: dayOfWeek,
    searchDocs: searchDocs,
    extractNumber: extractNumber,
    tokenizeText: tokenizeText,
    detectHint: detectHint,
    planTask: planTask,
    runAgent: runAgent,
    evaluateSuite: evaluateSuite,
    formatNumber: formatNumber,
    HINTS: HINTS.slice(),
    TOOLS: [
      { name: 'calculator', description: 'Safe expression parser (+ - * / parentheses, decimals, postfix %). No eval.' },
      { name: 'search', description: 'Keyword / TF-IDF-lite ranking over the bundled fictional docs, with figure extraction.' },
      { name: 'convert', description: 'Unit conversion: length, mass, volume, temperature, time.' },
      { name: 'date', description: 'Days between dates, add days, day of week. Deterministic; never reads today.' }
    ]
  };
});
