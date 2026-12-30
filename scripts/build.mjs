// A small, explicit bundle for this project's own side-effect-free modules.
// There is no remote script, package install, fetch, or build timestamp.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { Script } from 'node:vm';
import { fileURLToPath } from 'node:url';

const root = new URL('../',import.meta.url);
const read = path => readFileSync(new URL(path,root), 'utf8').replace(/\r\n/g,'\n');
const digest = text => "'sha256-" + createHash('sha256').update(text).digest('base64') + "'";

export function bundle() {
  const paths = ['src/suite.mjs','src/retrieval.mjs','src/recording.mjs','src/replay.mjs',
    'src/evaluate.mjs','web/icons.mjs','web/app.mjs'];
  const script = "'use strict';\n" + paths.map((path, i) => {
    const body = read(path).replace(/^import \{[^;\n]+\} from '[^'\n]+';$/gm, '').replace(/^export /gm,'');
    return i === paths.length-1 ? '(() => {\n'+body+'\n})();' : body;
  }).join('\n');
  new Script(script);
  const style = read('web/app.css');
  if (/<\/script/i.test(script) || /<\/style/i.test(style)) throw new Error('Unexpected end tag in asset');
  const policy = [
    "default-src 'none'", "img-src data:", 'script-src '+digest(script), 'style-src '+digest(style),
    "form-action 'none'", "base-uri 'none'", "connect-src 'none'",
  ].join('; ');
  return read('web/index.html')
    .replace('__POLICY__', () => policy)
    .replace('/*APP_CSS*/', () => style)
    .replace('/*APP_JS*/', () => script);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const output = new URL('docs/index.html',root);
  const html = bundle();
  if (process.argv.includes('--check')) {
    if (html !== read('docs/index.html')) throw new Error('Run npm run build and commit docs/index.html');
    console.log('Verified offline page');
  } else {
    mkdirSync(new URL('docs/',root),{recursive:true});
    writeFileSync(output, html);
    console.log('Built docs/index.html · '+Buffer.byteLength(html)+' bytes');
  }
}
