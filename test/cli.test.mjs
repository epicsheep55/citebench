import { spawnSync } from 'node:child_process';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const cli = fileURLToPath(new URL('../scripts/eval.mjs', import.meta.url));
const run = (...args) => spawnSync(process.execPath, [cli,...args], {encoding:'utf8'});
test('gates separate bad model output from invalid invocations', () => {
  assert.equal(run('--gate').status, 0);
  assert.equal(run('--candidate','partial','--gate').status, 1);
  assert.equal(run('--max-p95','600','--gate').status, 1);
  assert.equal(run('--candidate','constructor').status, 2);
  assert.equal(run('--threshold','NaN').status, 2);
  assert.equal(run('--format','html').status, 2);
});

test('a batch round-trips via disk and a second export cannot overwrite it', () => {
  const folder = mkdtempSync(join(tmpdir(), 'citebench-'));
  const file = join(folder, 'round trip.json');
  try {
    assert.equal(run('--output', file).status, 0);
    assert.equal(run('--output', file).status, 2);
    const evaluated = run('--input', file, '--format', 'json');
    assert.equal(evaluated.status, 0);
    assert.equal(JSON.parse(evaluated.stdout).candidate.passed, 38);
  } finally {
    rmSync(folder, {recursive:true});
  }
});
