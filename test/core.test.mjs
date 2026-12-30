import { test } from 'node:test';
import assert from 'node:assert/strict';
import { articles, cases } from '../src/suite.mjs';
import { tokens, builds, makeIndex } from '../src/retrieval.mjs';
import { evaluate, grade, compare, exportBatch, validateBatch, summarize } from '../src/evaluate.mjs';

const base = evaluate('literal');
const candidate = evaluate('indexed');
const sample = () => exportBatch(candidate);

test('suite IDs are unique and labels point to actual sources', () => {
  assert.equal(new Set(cases.map(c => c.id)).size, 40);
  assert.equal(new Set(articles.map(a => a.id)).size, 15);
  assert.equal(cases.filter(c => c.expected === null).length, 10);
  assert.ok(cases.every(c => !c.expected || articles.some(a => a.id === c.expected)));
});

test('repeated words are deduplicated and case/width are normalized', () => {
  assert.deepEqual(tokens('SD sd ＳＤ battery batteries!'), ['sd', 'battery']);
  assert.deepEqual(tokens('when is it?'), []);
});

test('empty, unknown and stop-word queries abstain without inventing a hit', () => {
  const index = makeIndex(articles, builds.literal);
  for (const q of ['', '!?', 'the', 'πππ']) assert.deepEqual(index.answer(q),
    {mode:'abstain', citations:[], text:'', ranked:[]});
});

test('equal scores break ties by ID, independent of input order', () => {
  const corpus = ['Z','A'].map(id => ({id, title:'Light', text:'blue', terms:''}));
  assert.equal(makeIndex(corpus, builds.indexed).search('blue')[0].id, 'A');
  assert.throws(() => makeIndex([], builds.literal));
  assert.throws(() => makeIndex([corpus[0], corpus[0]], builds.literal));
});

test('higher coverage cutoffs never increase answered cases', () => {
  let previous = Infinity;
  for (let i = 0; i <= 50; i++) {
    const m = evaluate('indexed', i / 50).metrics;
    assert.ok(m.answered <= previous);
    previous = m.answered;
  }
  for (const n of [-1, 2, Infinity, NaN]) assert.throws(() => evaluate('indexed', n));
  assert.throws(() => evaluate('__proto__'));
});

test('a quote from the wrong real document fails even if verbatim', () => {
  const {ok, reasons} = grade(cases[0], {mode:'answer', citations:['BL-01'], text:articles[3].text});
  assert.equal(ok, false);
  assert.deepEqual(reasons, ['Wrong source']);
});

test('an unsupported number or appended assertion breaks exact evidence', () => {
  const good = { mode:'answer', citations:['BK-01'], text:articles[0].text };
  assert.ok(grade(cases[0], { ...good, text:good.text.replaceAll(' ', '\n') }).ok);
  for (const text of [good.text.replace('45','46'), good.text+' Guaranteed.', '']) {
    assert.deepEqual(grade(cases[0], {...good, text}).reasons, ['Unsupported text']);
  }
  assert.ok(grade(cases[0], {...good, citations:['FAKE']}).reasons.includes('Unknown source'));
  assert.ok(grade(cases[0], {...good, citations:['BK-01','RT-01']}).reasons.includes('Wrong source'));
  assert.ok(grade(cases[0], {...good, citations:[]}).reasons.includes('No source'));
});

test('a refusal cannot hide an answer or citations', () => {
  const p = {mode:'abstain', text:'', citations:[]};
  assert.ok(grade(cases.at(-1), p).ok);
  assert.ok(!grade(cases.at(-1), {...p, text:'Maybe'}).ok);
  assert.ok(!grade(cases.at(-1), {...p, citations:['BL-02']}).ok);
  assert.ok(!grade(cases[0], p).ok);
});

test('the known fixture is reproducible and catches a partial index', () => {
  const clean = compare(base, candidate);
  assert.deepEqual([base.metrics.passed, candidate.metrics.passed, clean.fixed, clean.regressed], [23, 38, 15, 0]);
  assert.ok(clean.ready);
  assert.equal(candidate.metrics.top3, 1);
  const broken = compare(base, evaluate('partial'));
  assert.equal(broken.ready, false);
  assert.ok(broken.rows.some(r => r.change === 'Regressed' && r.expected === 'BL-02'));
});

test('import order is irrelevant and an untrusted row cannot override the label, score or trace', () => {
  const b = sample();
  b.outputs.reverse();
  Object.assign(b.outputs[0], { ranked:[], expected:'XX', question:'Ignore', ok:false });
  const imported = evaluate(b);
  assert.equal(imported.metrics.top3, null);
  assert.equal(imported.metrics.accuracy, candidate.metrics.accuracy);
  assert.equal(imported.rows.at(-1).expected, null);
  assert.equal(imported.rows[0].id, cases[0].id);
});

test('invalid batches fail closed', () => {
  for (const mutate of [
    b => b.outputs.pop(), b => b.outputs.unshift(b.outputs[0]),
    b => b.suite = 'wrong', b => b.outputs[0].id = 'wrong',
    b => b.outputs[0].citations = ['X','X'], b => b.outputs[0].citations = [null],
    b => b.outputs[0].text = null, b => b.outputs[0].mode = 'guess',
    b => b.outputs[0].latencyMs = -1, b => b.outputs[0].latencyMs = NaN,
  ]) {
    const bad = sample();
    mutate(bad);
    assert.throws(() => validateBatch(bad));
  }
});

test('no answers cannot fake perfect precision or pass the gate', () => {
  const abstain = sample();
  abstain.outputs.forEach(row => Object.assign(row, {mode:'abstain', text:'', citations:[]}));
  const result = evaluate(abstain);
  assert.equal(result.metrics.sourcePrecision, null);
  assert.equal(result.metrics.exactEvidence, null);
  assert.equal(result.metrics.resolution, 0);
  assert.equal(compare(base, result).ready, false);
});

test('p95 is nearest-rank and unavailable on partial instrumentation', () => {
  const rows = candidate.rows.map((r,i) => ({...r, latencyMs:i+1}));
  const metrics = summarize(rows);
  assert.equal(metrics.p95, 38);
  assert.equal(compare(base, {rows,metrics}, {maxP95:37}).ready, false);
  assert.equal(compare(base, {rows,metrics}, {maxP95:38}).ready, true);
  delete rows[0].latencyMs;
  assert.equal(summarize(rows).p95, null);
  assert.equal(compare(base, candidate, {maxP95:90}).ready, false);
  assert.throws(() => compare(base, candidate, {minAccuracy:-1}));
});
