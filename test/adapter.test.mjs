import { test } from 'node:test';
import assert from 'node:assert/strict';
import { collect } from '../src/local-model.mjs';
import { evaluate } from '../src/evaluate.mjs';

const reply = content => Response.json({done:true, message:{content}});
const refuse = JSON.stringify({id:'Q99', mode:'abstain', citations:[], text:''});

test('stop on the first invalid object before reporting progress or requesting more predictions', async () => {
  for (const invalid of [[], {}, {mode:'answer',text:'',citations:['A','B']}, {mode:'abstain',text:0,citations:[]}]) {
    let calls = 0;
    await assert.rejects(collect('example', {
      send:async () => { calls++; return reply(JSON.stringify(invalid)); },
      onProgress:() => assert.fail('invalid output was counted as progress'),
    }), /Q01/);
    assert.equal(calls, 1);
  }
});

test('fixed loopback transport sends evidence without reference labels', async () => {
  let n = 0;
  const batch = await collect('example:8b', {send: async (url,options) => {
    n += 1;
    assert.equal(url, 'http://127.0.0.1:11434/api/chat');
    assert.equal(options.redirect, 'error');
    const body = JSON.parse(options.body);
    assert.equal(body.stream, false);
    assert.equal(body.format.type, 'object');
    const q = JSON.parse(body.messages[1].content);
    assert.deepEqual(Object.keys(q), ['question','evidence']);
    assert.ok(q.evidence.length <= 3);
    assert.ok(q.evidence.every(e => Object.keys(e).join() === 'id,text'));
    return reply(refuse);
  }});
  assert.equal(n, 40);
  assert.equal(batch.outputs[0].id, 'Q01');
  assert.equal(evaluate(batch).metrics.passed, 10);
  assert.ok(evaluate(batch).metrics.p95 >= 0);
});

test('server errors, truncated replies and malformed JSON cannot be silently graded', async () => {
  for (const result of [new Response('',{status:404}), reply('oops'), Response.json({done:false}),
    Response.json({done:true, done_reason:'length', message:{content:refuse}})]) {
    await assert.rejects(collect('example', {send:async () => result}), /Q01/);
  }
  for (const model of ['https://example.org', 'model-cloud', 'example:cloud', '']) {
    await assert.rejects(collect(model, {send:async () => assert.fail('must not contact server')}), /installed local/);
  }
});
