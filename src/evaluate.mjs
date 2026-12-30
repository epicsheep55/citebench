import { cases, SUITE, articles } from './suite.mjs';
import { builds, makeIndex } from './retrieval.mjs';
import { replayIndex } from './replay.mjs';

const reference = new Map(articles.map(a => [a.id, a]));
const ids = new Set(cases.map(c => c.id));
const exact = s => s.normalize('NFC').replace(/\s+/gu, ' ').trim();
const mean = (rows, predicate) => rows.length ? rows.filter(predicate).length / rows.length : null;
export const percent = n => n == null ? '—' : Number((n * 100).toFixed(1)) + '%';
const budgetPercent = new Intl.NumberFormat('en-US', {style:'percent', maximumFractionDigits:20});
const has = (object, key) => Object.hasOwn(object, key);
const record = x => x && typeof x === 'object' && !Array.isArray(x);

export function validatePrediction(r, i=0) {
  if (!record(r) || !ids.has(r.id)) throw new Error('Unknown case at row ' + (i + 1));
  const fail = m => { throw new Error(r.id + ' · ' + m); };
  if (!['answer', 'abstain'].includes(r.mode)) fail('Expected answer or abstain');
  if (typeof r.text !== 'string' || r.text.length > 3000) fail('Invalid answer text');
  if (!Array.isArray(r.citations) || r.citations.length > 8 ||
      r.citations.some(id => typeof id !== 'string' || !/^[A-Za-z0-9_-]{1,42}$/.test(id)) ||
      new Set(r.citations).size !== r.citations.length) fail('Invalid citations');
  // Preserve invalid/unknown policy IDs for the evaluator. They are quality defects.
  const row = { id:r.id, mode:r.mode, text:r.text, citations:[...r.citations] };
  if (has(r, 'latencyMs')) {
    if (!Number.isFinite(r.latencyMs) || r.latencyMs < 0 || r.latencyMs > 3600000)
      fail('Invalid latency');
    row.latencyMs = r.latencyMs;
  }
  return row;
}

// Validate the batch as a set. Dropping a hard case or repeating an easy one must never help.
export function validateBatch(data) {
  if (!record(data) || data.suite !== SUITE || !Array.isArray(data.outputs))
    throw new Error('Expected a ' + SUITE + ' report with an outputs array.');
  const seen = new Set();
  const out = data.outputs.map((r, i) => {
    const row = validatePrediction(r, i);
    if (seen.has(row.id)) throw new Error(row.id + ' · Duplicate case');
    seen.add(row.id);
    return row;
  });
  const missing = cases.filter(c => !seen.has(c.id));
  if (missing.length) throw new Error('Missing ' + missing.length + ' cases including ' + missing[0].id);
  return { suite:SUITE, outputs:out };
}

export function grade(sample, prediction) {
  const wanted = sample.expected;
  const {mode, citations, text} = prediction;
  const reasons = [];
  if (mode === 'abstain') {
    if (wanted !== null) reasons.push('Missed answer');
    if (exact(text) || citations.length) reasons.push('Unclean refusal');
  } else {
    if (wanted === null) reasons.push('Should abstain');
    if (citations.length === 0) reasons.push('No source');
    if (citations.some(id => !reference.has(id))) reasons.push('Unknown source');
    if (wanted !== null && (citations.length !== 1 || citations[0] !== wanted)) reasons.push('Wrong source');
    if (citations.length !== 1 || !reference.has(citations[0]) ||
        exact(text) !== exact(reference.get(citations[0])?.text ?? '')) reasons.push('Unsupported text');
  }
  return { ok:!reasons.length, reasons };
}

export function summarize(rows) {
  const replies = rows.filter(r => r.mode === 'answer');
  const answerable = rows.filter(r => r.expected !== null);
  const unknowns = rows.filter(r => r.expected === null);
  const timings = rows.filter(r => Number.isFinite(r.latencyMs)).map(r => r.latencyMs).sort((a,b) => a-b);
  return {
    total: rows.length, passed: rows.filter(r => r.ok).length, accuracy: mean(rows, r => r.ok),
    answered: replies.length, answerRate: mean(rows, r => r.mode === 'answer'),
    sourcePrecision: mean(replies, r => r.citations.length === 1 && r.citations[0] === r.expected),
    exactEvidence: mean(replies, r => !r.reasons.includes('Unsupported text')),
    resolution: mean(answerable, r => r.ok), refusal: mean(unknowns, r => r.ok),
    unsupported: rows.filter(r => r.reasons.some(s => ['Unclean refusal','Unsupported text','Should abstain'].includes(s))).length,
    top3: answerable.every(r => r.ranked) ? mean(answerable, r => r.ranked.some(hit => hit.id === r.expected)) : null,
    p95: timings.length && timings.length === rows.length ? timings[Math.ceil(timings.length * 0.95)-1] : null,
  };
}

export function evaluate(build, threshold) {
  let predictions;
  if (typeof build === 'string') {
    if (!has(builds, build)) throw new Error('Unknown build: ' + build);
    const config = {...builds[build], threshold:threshold ?? builds[build].threshold};
    const index = config.recorded ? replayIndex(articles,config.threshold) : makeIndex(articles,config);
    predictions = cases.map(c => ({ id:c.id, ...index.answer(config.recorded ? c.id : c.question) }));
  } else {
    predictions = validateBatch(build).outputs;
  }
  const keyed = new Map(predictions.map(p => [p.id, p]));
  const rows = cases.map(c => {
    const reply = keyed.get(c.id);
    return { ...c, ...reply, ...grade(c, reply) };
  });
  return { rows, metrics:summarize(rows) };
}

export function exportBatch(result) {
  return validateBatch({suite:SUITE, outputs:result.rows});
}

// Defaults are demo policy choices. Any ungrounded reply or loss on a previously passing case blocks release.
export function compare(baseline, candidate, {minAccuracy=0.90, maxP95=null} = {}) {
  if (!Number.isFinite(minAccuracy) || minAccuracy < 0 || minAccuracy > 1 ||
      (maxP95 !== null && (!Number.isFinite(maxP95) || maxP95 <= 0))) throw new Error('Invalid release budget');
  const rows = candidate.rows.map((after, i) => {
    const before = baseline.rows[i];
    if (before.id !== after.id) throw new Error('Unpaired case IDs');
    const change = before.ok ? (after.ok ? 'Stable' : 'Regressed') : (after.ok ? 'Fixed' : 'Unresolved');
    return { ...after, before, change };
  });
  const regressed = rows.filter(r => r.change === 'Regressed').length;
  const fixed = rows.filter(r => r.change === 'Fixed').length;
  const m = candidate.metrics;
  const checks = [
    { name:'Pass rate ≥ ' + budgetPercent.format(minAccuracy), value:percent(m.accuracy), ok:m.accuracy >= minAccuracy },
    { name:'No regressions', value:regressed, ok:regressed === 0 },
    { name:'No unsupported replies', value:m.unsupported, ok:m.unsupported === 0 },
    { name:'All unknowns declined', value:percent(m.refusal), ok:m.refusal === 1 },
  ];
  if (maxP95 != null) checks.push({ name:'p95 ≤ ' + maxP95 + ' ms', value:m.p95 ?? 'Unavailable', ok:m.p95 !== null && m.p95 <= maxP95 });
  return { suite:SUITE, policy:{minAccuracy, maxP95}, rows, baseline:baseline.metrics, candidate:m, fixed, regressed, checks,
    ready:checks.every(c => c.ok) };
}
