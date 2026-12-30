import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { bundle } from '../scripts/build.mjs';

test('offline export has no unresolved slots, remote assets or model transport', () => {
  const html = bundle();
  assert.equal(bundle(), html);
  assert.doesNotMatch(html,/APP_JS|APP_CSS|__POLICY__|<\/?(?:iframe|object)\b|<script[^>]+src|fetch\(|localhost:|127\.0\.0\.1:/);
  const ids = [...html.split('<script>')[0].matchAll(/ id="([^"]+)"/g)].map(m => m[1]);
  assert.equal(ids.length, new Set(ids).size);
  for (const tag of ['style', 'script']) {
    const data = html.split('<'+tag+'>')[1].split('</'+tag+'>')[0];
    const hash = createHash('sha256').update(data).digest('base64');
    assert.ok(html.includes(tag+"-src 'sha256-"+hash+"'"));
  }
});
