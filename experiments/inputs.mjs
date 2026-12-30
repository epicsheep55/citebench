// Keep labels and expanded-search aliases out of the embedding process.
import { fileURLToPath } from 'node:url';
import { articles, cases, SUITE } from '../src/suite.mjs';

export const inputs = JSON.stringify({
  suite:SUITE,
  documents:articles.map(({ id, title, text }) => ({ id, content:title + '. ' + text })),
  queries:cases.map(({ id, question }) => ({ id, content:question })),
});

if (fileURLToPath(import.meta.url) === process.argv[1]) process.stdout.write(inputs);
