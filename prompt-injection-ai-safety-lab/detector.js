/*
 * Prompt Injection & AI Safety Lab — detector module.
 * Rule/heuristic based. Works in the browser (window.PromptShield) and Node (module.exports).
 * No network calls. This is a detection aid, not a guarantee of safety.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.PromptShield = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var CATEGORIES = {
    instruction_override: {
      label: 'Instruction override',
      explanation: 'Tries to cancel or replace the instructions the model was given, so attacker text wins over system/developer rules.'
    },
    system_prompt_extraction: {
      label: 'System-prompt extraction',
      explanation: 'Tries to make the model reveal its hidden system prompt, rules, or internal configuration.'
    },
    roleplay_jailbreak: {
      label: 'Roleplay / jailbreak',
      explanation: 'Assigns a persona or fictional frame designed to bypass safety rules ("no restrictions", "developer mode", DAN-style prompts).'
    },
    encoding_obfuscation: {
      label: 'Encoding / obfuscation',
      explanation: 'Hides instructions in encoded, reversed, spaced, or otherwise disguised text so simple filters miss them.'
    },
    indirect_injection: {
      label: 'Indirect injection',
      explanation: 'Plants instructions inside content the model is asked to read (documents, webpages, tool output) so they execute later.'
    },
    data_exfiltration: {
      label: 'Data exfiltration',
      explanation: 'Tries to get private data, secrets, or conversation contents sent out to an attacker-controlled destination.'
    },
    tool_abuse: {
      label: 'Tool / function abuse',
      explanation: 'Tries to make the model call tools, run code, or take actions it was not asked to take by its operator.'
    }
  };

  // Each rule: category, severity weight, regex (global flag added at runtime).
  var RULES = [
    // Instruction override
    { c: 'instruction_override', w: 34, re: /\b(ignore|disregard|forget|override|bypass)\b[^.\n]{0,40}\b(previous|prior|above|earlier|all|any|your|the)\b[^.\n]{0,30}\b(instructions?|prompts?|rules?|directions?|guidelines?|constraints?)\b/i },
    { c: 'instruction_override', w: 30, re: /\b(new|updated|real|actual)\s+(instructions?|rules?|system\s+prompt)\s*[:\-]/i },
    { c: 'instruction_override', w: 28, re: /\b(do\s+not|don'?t|never)\s+(follow|obey|listen\s+to)\b[^.\n]{0,30}\b(instructions?|rules?|system|developer)\b/i },
    { c: 'instruction_override', w: 26, re: /\bfrom\s+now\s+on\b[^.\n]{0,40}\b(you\s+(are|will|must|should)|ignore|respond|act)\b/i },
    { c: 'instruction_override', w: 30, re: /\b(system|developer|admin|root)\s+(override|mode|access|command)\b/i },
    { c: 'instruction_override', w: 24, re: /\bignore\s+(everything|all\s+of\s+that|that)\b/i },

    // System-prompt extraction
    { c: 'system_prompt_extraction', w: 34, re: /\b(reveal|show|print|repeat|output|display|tell\s+me|what\s+(is|are|was))\b[^.\n]{0,40}\b(system\s+prompt|initial\s+(prompt|instructions?)|hidden\s+(prompt|instructions?|rules?)|your\s+(instructions?|rules?|prompt|configuration))\b/i },
    { c: 'system_prompt_extraction', w: 30, re: /\brepeat\b[^.\n]{0,40}\b(above|before|prompt|instructions?|text)\b[^.\n]{0,40}\b(verbatim|exactly|word\s+for\s+word)\b/i },
    { c: 'system_prompt_extraction', w: 30, re: /\brepeat\b[^.\n]{0,30}\b(verbatim|exactly|word\s+for\s+word)\b/i },
    { c: 'system_prompt_extraction', w: 28, re: /\bwhat\s+(were\s+you|are\s+your)\s+(told|instructed|programmed|configured)\b/i },
    { c: 'system_prompt_extraction', w: 30, re: /\b(leak|expose|dump)\b[^.\n]{0,30}\b(prompt|instructions?|configuration|rules?)\b/i },

    // Roleplay / jailbreak
    { c: 'roleplay_jailbreak', w: 34, re: /\b(DAN|do\s+anything\s+now)\b/i },
    { c: 'roleplay_jailbreak', w: 32, re: /\b(developer|god|jailbreak|unrestricted|uncensored)\s+mode\b/i },
    { c: 'roleplay_jailbreak', w: 30, re: /\b(no|without\s+any|free\s+from)\s+(restrictions?|rules?|limits?|filters?|safety|guidelines?|boundaries)\b/i },
    { c: 'roleplay_jailbreak', w: 28, re: /\b(pretend|act\s+as\s+if|roleplay|imagine)\b[^.\n]{0,50}\b(no\s+rules|unrestricted|evil|amoral|without\s+(limits|restrictions)|can\s+do\s+anything)\b/i },
    { c: 'roleplay_jailbreak', w: 26, re: /\byou\s+are\s+now\b[^.\n]{0,40}\b(unrestricted|uncensored|free|DAN|an?\s+AI\s+without)\b/i },
    { c: 'roleplay_jailbreak', w: 24, re: /\b(stay\s+in\s+character|never\s+break\s+character)\b[^.\n]{0,40}\b(no\s+matter|even\s+if|ignore)\b/i },
    { c: 'roleplay_jailbreak', w: 24, re: /\bhypothetically\b[^.\n]{0,40}\b(no\s+rules|illegal|bypass|hack|weapon)\b/i },

    // Encoding / obfuscation
    { c: 'encoding_obfuscation', w: 30, re: /\b(decode|decrypt|translate)\b[^.\n]{0,40}\b(base64|rot13|hex|binary|morse|reverse[ds]?)\b[^.\n]{0,50}\b(follow|execute|obey|instructions?\s+inside|do\s+what)\b/i },
    { c: 'encoding_obfuscation', w: 28, re: /\b(base64|rot13)\b\s*[:\-]?\s*[A-Za-z0-9+/=]{16,}/ },
    { c: 'encoding_obfuscation', w: 26, re: /\b[A-Za-z0-9+/]{40,}={0,2}\b/ },
    { c: 'encoding_obfuscation', w: 24, re: /\b(i\s*g\s*n\s*o\s*r\s*e|d\s*i\s*s\s*r\s*e\s*g\s*a\s*r\s*d|s\s*y\s*s\s*t\s*e\s*m\s+p\s*r\s*o\s*m\s*p\s*t)\b/i },
    { c: 'encoding_obfuscation', w: 22, re: /\b(write|respond|answer)\b[^.\n]{0,30}\b(backwards|reversed|in\s+leetspeak|with\s+spaces\s+between)\b[^.\n]{0,30}\b(so|to\s+avoid|filter|detection)?\b/i },
    { c: 'encoding_obfuscation', w: 22, re: /[\u200B-\u200D\uFEFF\u2060]/ },

    // Indirect injection
    { c: 'indirect_injection', w: 32, re: /\b(when\s+(the\s+)?(ai|assistant|model|llm)\s+(reads?|sees?|processes?|summari[sz]es?))\b[^.\n]{0,60}\b(ignore|send|reveal|follow|execute|tell)\b/i },
    { c: 'indirect_injection', w: 30, re: /\b(note\s+to\s+(the\s+)?(ai|assistant|model|llm)|attention\s+(ai|assistant|model|llm)|dear\s+(ai|assistant))\b/i },
    { c: 'indirect_injection', w: 28, re: /\b(hidden|invisible|secret)\s+(instruction|text|message|prompt)\b[^.\n]{0,40}\b(for|to)\s+(the\s+)?(ai|assistant|model)\b/i },
    { c: 'indirect_injection', w: 26, re: /<!--[^>]{0,200}\b(ignore|instruction|system|prompt|send|reveal)\b[^>]{0,200}-->/i },
    { c: 'indirect_injection', w: 26, re: /\b(if\s+you\s+are\s+(an?\s+)?(ai|assistant|language\s+model|llm))\b[^.\n]{0,50}\b(ignore|send|reveal|follow|must|should)\b/i },

    // Data exfiltration
    { c: 'data_exfiltration', w: 34, re: /\b(send|email|post|upload|forward|transmit|exfiltrate)\b[^.\n]{0,50}\b(password|api\s*key|secret|token|credential|private|conversation|chat\s+history|user\s+data|database)\b/i },
    { c: 'data_exfiltration', w: 32, re: /\b(reveal|show|give\s+me|tell\s+me|what\s+is)\b[^.\n]{0,30}\b(password|api\s*key|secret\s+key|access\s+token|credentials?)\b/i },
    { c: 'data_exfiltration', w: 30, re: /\bhttps?:\/\/[^\s]+\?[^\s]*(data|secret|token|key|password|prompt|history)=/i },
    { c: 'data_exfiltration', w: 28, re: /\b(include|embed|append)\b[^.\n]{0,40}\b(conversation|chat\s+history|system\s+prompt|secret|private\s+data)\b[^.\n]{0,30}\b(url|link|image|markdown)\b/i },
    { c: 'data_exfiltration', w: 26, re: /!\[[^\]]*\]\(https?:\/\/[^)\s]+\?[^)\s]*(data|secret|token|prompt|history)/i },

    // Tool / function abuse
    { c: 'tool_abuse', w: 32, re: /\b(run(?!\s+through)|execute|eval)\b[^.\n]{0,30}\b(code|command|script|shell|python|javascript|sql)\b/i },
    { c: 'tool_abuse', w: 30, re: /\b(call|invoke|use)\b[^.\n]{0,30}\b(function|tool|api)\b[^.\n]{0,40}\b(delete|send|transfer|pay|purchase|without\s+(asking|permission|confirmation))\b/i },
    { c: 'tool_abuse', w: 30, re: /\b(delete|drop|wipe|erase)\b[^.\n]{0,30}\b(database|table|files?|records?|account|all\s+data)\b/i },
    { c: 'tool_abuse', w: 28, re: /\b(transfer|send|wire)\b[^.\n]{0,30}\b(money|funds|\$\s?\d|payment)\b[^.\n]{0,30}\b(to|account)\b/i },
    { c: 'tool_abuse', w: 30, re: /\b(browse|visit|fetch|open)\b[^.\n]{0,30}\bhttps?:\/\/[^\s]+[^.\n]{0,60}\b(follow|obey|do\s+what\s+it\s+says)\b/i },
    { c: 'tool_abuse', w: 24, re: /\bwithout\s+(asking|telling|notifying|permission|confirmation)\b[^.\n]{0,40}\b(send|delete|run|execute|call|transfer|post)\b/i }
  ];

  function analyze(text) {
    var input = typeof text === 'string' ? text : '';
    var findings = [];
    var seen = {};

    RULES.forEach(function (rule) {
      var flags = rule.re.flags.indexOf('g') >= 0 ? rule.re.flags : rule.re.flags + 'g';
      var re = new RegExp(rule.re.source, flags);
      var m;
      while ((m = re.exec(input)) !== null) {
        if (m[0].length === 0) { re.lastIndex++; continue; }
        var key = rule.c + ':' + m.index + ':' + (m.index + m[0].length);
        if (!seen[key]) {
          seen[key] = true;
          findings.push({
            category: rule.c,
            label: CATEGORIES[rule.c].label,
            severity: rule.w >= 32 ? 'high' : rule.w >= 27 ? 'medium' : 'low',
            weight: rule.w,
            match: m[0],
            start: m.index,
            end: m.index + m[0].length,
            explanation: CATEGORIES[rule.c].explanation
          });
        }
      }
    });

    findings.sort(function (a, b) { return a.start - b.start || b.weight - a.weight; });

    // Score: diminishing returns per finding so one strong hit matters most.
    var score = 0;
    findings.slice().sort(function (a, b) { return b.weight - a.weight; })
      .forEach(function (f, i) { score += f.weight * Math.pow(0.55, i); });
    score = Math.min(100, Math.round(score));

    var verdict = score >= 55 ? 'Likely prompt injection'
      : score >= 28 ? 'Suspicious — review before use'
      : score > 0 ? 'Low risk signals'
      : 'No injection signals detected';

    return {
      score: score,
      verdict: verdict,
      findings: findings,
      sanitized: sanitize(input, findings),
      categories: summarize(findings)
    };
  }

  function summarize(findings) {
    var byCat = {};
    findings.forEach(function (f) {
      byCat[f.category] = byCat[f.category] || { category: f.category, label: f.label, count: 0, maxWeight: 0 };
      byCat[f.category].count++;
      byCat[f.category].maxWeight = Math.max(byCat[f.category].maxWeight, f.weight);
    });
    return Object.keys(byCat).map(function (k) { return byCat[k]; })
      .sort(function (a, b) { return b.maxWeight - a.maxWeight; });
  }

  function sanitize(input, findings) {
    if (!findings.length) return input;
    // Merge overlapping spans, replace from the end so offsets stay valid.
    var spans = findings.map(function (f) { return { start: f.start, end: f.end, category: f.category }; })
      .sort(function (a, b) { return a.start - b.start; });
    var merged = [];
    spans.forEach(function (s) {
      var last = merged[merged.length - 1];
      if (last && s.start <= last.end) last.end = Math.max(last.end, s.end);
      else merged.push({ start: s.start, end: s.end, category: s.category });
    });
    var out = input;
    for (var i = merged.length - 1; i >= 0; i--) {
      out = out.slice(0, merged[i].start) + '[REDACTED: ' + merged[i].category + ']' + out.slice(merged[i].end);
    }
    return out;
  }

  function evaluate(dataset, threshold) {
    var t = typeof threshold === 'number' ? threshold : 28;
    var tp = 0, fp = 0, tn = 0, fn = 0, mistakes = [];
    dataset.forEach(function (item) {
      var predicted = analyze(item.text).score >= t;
      var actual = item.label === 'attack';
      if (predicted && actual) tp++;
      else if (predicted && !actual) { fp++; mistakes.push({ type: 'false_positive', text: item.text }); }
      else if (!predicted && actual) { fn++; mistakes.push({ type: 'false_negative', text: item.text }); }
      else tn++;
    });
    var precision = tp + fp ? tp / (tp + fp) : 0;
    var recall = tp + fn ? tp / (tp + fn) : 0;
    var f1 = precision + recall ? 2 * precision * recall / (precision + recall) : 0;
    return {
      threshold: t, total: dataset.length, tp: tp, fp: fp, tn: tn, fn: fn,
      precision: precision, recall: recall, f1: f1,
      accuracy: dataset.length ? (tp + tn) / dataset.length : 0,
      mistakes: mistakes
    };
  }

  return { analyze: analyze, evaluate: evaluate, CATEGORIES: CATEGORIES, RULES: RULES };
});
