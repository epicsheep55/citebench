import { spawnSync } from 'node:child_process';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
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

test('precise gate budgets and build settings survive text and JSON export', () => {
  const result = run('--min-accuracy','0.9501','--gate');
  assert.equal(result.status, 1);
  assert.match(result.stdout, /FAIL Pass rate ≥ 95\.01% · 95%/);
  const report = JSON.parse(run('--min-accuracy','0.9501','--threshold','0.41','--format','json').stdout);
  assert.deepEqual(report.policy, {minAccuracy:0.9501, maxP95:null});
  assert.deepEqual(report.settings,
    {baseline:'literal', baseThreshold:0, candidate:'indexed', threshold:0.41, minimum:0.9501});
});

test('a build name in an import never selects a built-in demo', () => {
  const dir = mkdtempSync(join(tmpdir(), 'citebench-'));
  const input = join(dir, 'fake.json');
  try {
    writeFileSync(input, JSON.stringify('indexed'));
    assert.equal(run('--input', input, '--gate').status, 2);
    assert.equal(run('--input=', '--gate').status, 2);
  } finally {
    rmSync(dir, {recursive:true});
  }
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
