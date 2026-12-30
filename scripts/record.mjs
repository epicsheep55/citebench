import { parseArgs } from 'node:util';
import { writeFileSync, existsSync } from 'node:fs';
import { collect } from '../src/local-model.mjs';

try {
  const { values:{model,output} } = parseArgs({options:{model:{type:'string'},output:{type:'string'}}});
  if (!output || !output.endsWith('.json') || existsSync(output)) throw new Error('Choose a new --output file ending in .json');
  const batch = await collect(model, {
    onProgress:(id,n,total) => console.error(id, n + '/' + total),
  });
  writeFileSync(output, JSON.stringify({...batch, model}, null, 2) + '\n', {flag:'wx'});
  console.log('Saved', output);
} catch (error) {
  console.error('Recording failed.', error.message);
  process.exitCode = 2;
}
