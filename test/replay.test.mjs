import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {inputs} from '../experiments/inputs.mjs';
import {articles, cases, SUITE} from '../src/suite.mjs';
import {semanticRun} from '../src/recording.mjs';
import {replayIndex} from '../src/replay.mjs';
import {evaluate, compare, exportBatch} from '../src/evaluate.mjs';
import {makeIndex, builds} from '../src/retrieval.mjs';

test('the MiniLM recording covers the current unlabeled text, without aliases or labels', () => {
  const {documents, queries} = JSON.parse(inputs);
  assert.deepEqual(documents, articles.map(a => ({id:a.id,content:a.title+'. '+a.text})));
  assert.deepEqual(queries, cases.map(c => ({id:c.id,content:c.question})));
  assert.equal(semanticRun.inputSha256, createHash('sha256').update(inputs).digest('hex'));
  assert.equal(semanticRun.suite, SUITE);
  assert.deepEqual(Object.keys(semanticRun.scores), cases.map(c => c.id));
  assert.deepEqual(semanticRun.columns, articles.map(a => a.id));
  assert.throws(() => makeIndex(articles,builds.minilm), /replay/);
});

test('replaying cosine scores preserves the gift-card error and refuses unsupported releases', () => {
  const run = evaluate('minilm');
  assert.equal(run.metrics.passed,28);
  assert.equal(run.metrics.refusal,0.8);
  assert.equal(run.metrics.p95,null);
  const row = run.rows.find(r => r.id === 'Q35');
  assert.deepEqual(row.citations,['BL-01']);
  assert.ok(row.reasons.includes('Should abstain'));
  assert.equal(row.ranked[0].metric,'cosine');
  assert.equal(compare(evaluate('literal'),run).ready,false);
  assert.equal(evaluate(exportBatch(run)).metrics.passed,28);
  assert.equal(evaluate('minilm',0.50).metrics.refusal,1);
});

test('threshold equality accepts a hit, and score columns are associated by ID', () => {
  const docs = [{id:'Z',text:'later'}, {id:'A',text:'earlier'}];
  const table = {columns:['A','Z'],scores:{T:[0.4,0.4]}};
  const idx = replayIndex(docs,0.4,table);
  assert.equal(idx.answer('T').text,'earlier');
  assert.equal(replayIndex(docs,0.401,table).answer('T').mode,'abstain');
  assert.throws(() => idx.answer('toString'));
  assert.throws(() => replayIndex(docs,1.1,table));
  assert.throws(() => replayIndex(docs,0.4,{...table,columns:['A','A']}));
  for (const scores of [[1.1,0], [0], [0,null], [0,NaN]]) {
    assert.throws(() => replayIndex(docs,0.4,{...table,scores:{T:scores}}).answer('T'));
  }
});
