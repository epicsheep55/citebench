import { readFileSync, writeFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { evaluate, compare, exportBatch, percent, validateBatch } from '../src/evaluate.mjs';
import { builds } from '../src/retrieval.mjs';

function number(value, name) {
  if (value === undefined) return undefined;
  if (!value.trim() || !Number.isFinite(Number(value))) throw new Error(name + ' must be numeric');
  return Number(value);
}

try {
  const { values: v } = parseArgs({ options: {
    baseline:{ type:'string', default:'literal' }, candidate:{ type:'string' },
    threshold:{ type:'string' }, 'min-accuracy':{ type:'string' }, 'max-p95':{ type:'string' },
    input:{ type:'string' }, output:{ type:'string' }, format:{ type:'string', default:'text' },
    gate:{ type:'boolean' }, help:{ type:'boolean' },
  }});
  if (v.help) {
    console.log([
      'node scripts/eval.mjs [--baseline literal] [--candidate indexed | --input batch.json]',
      '  --threshold 0..1      Set candidate coverage or MiniLM cosine cutoff',
      '  --output file.json    Write a reloadable candidate batch to a new file',
      '  --format text|json    Print metrics or the full paired report',
      '  --gate                Exit 1 when a release check fails',
      '  --min-accuracy 0..1   Minimum passing fraction, default 0.90',
      '  --max-p95 MS          Require complete latency measurements and limit the 95th percentile',
      'Builds: literal, indexed, minilm, partial. Bad input exits 2.',
    ].join('\n'));
  } else {
    if (!['text','json'].includes(v.format)) throw new Error('Use --format text or json');
    const imported = v.input !== undefined;
    if (imported && !v.input.trim()) throw new Error('Provide a file path for --input');
    if (imported && (v.candidate !== undefined || v.threshold !== undefined))
      throw new Error('--input is exclusive with --threshold and --candidate');
    const input = imported
      ? validateBatch(JSON.parse(readFileSync(v.input, 'utf8').replace(/^\uFEFF/, '')))
      : v.candidate ?? 'indexed';
    const base = evaluate(v.baseline);
    const threshold = number(v.threshold, 'Threshold');
    const after = evaluate(input, threshold);
    const report = compare(base, after, {
      minAccuracy:number(v['min-accuracy'], 'Minimum accuracy'),
      maxP95:number(v['max-p95'], 'p95'),
    });
    report.settings = {
      baseline:v.baseline, baseThreshold:builds[v.baseline].threshold, candidate:imported ? 'upload' : input,
      threshold:imported ? null : threshold ?? builds[input].threshold, minimum:report.policy.minAccuracy,
    };
    if (v.output) writeFileSync(v.output, JSON.stringify(exportBatch(after), null, 2) + '\n', {flag:'wx'});
    if (v.format === 'json') console.log(JSON.stringify(report, null, 2));
    else {
      console.log(report.suite, '·', v.baseline, '→', imported ? 'import' : input);
      console.log('Pass rate', percent(base.metrics.accuracy), '→', percent(after.metrics.accuracy),
        '·', report.fixed, 'fixed ·', report.regressed, 'regressed');
      for (const check of report.checks) console.log(check.ok ? ' PASS' : ' FAIL', check.name, '·', check.value);
      for (const row of report.rows.filter(r => !r.ok)) console.log(row.id, row.change, '·', row.reasons.join(', '));
      console.log(report.ready ? 'READY' : 'HOLD');
    }
    if (v.gate && !report.ready) process.exitCode = 1;
  }
} catch (error) {
  console.error('Citebench:', error.message);
  process.exitCode = 2;
}
