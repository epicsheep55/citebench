// The index never reads a test label. It accepts a corpus and a question.
const STOP = new Set(('a about after am an and are at be before by can come could did do does every for ' +
  'from get have how i if in into is it its me my need of on or own should so the their them ' +
  'there to up was what when where which will with would you your').split(' '));

export function tokens(s) {
  return [...new Set((s.normalize('NFKC').toLowerCase().match(/[\p{L}\d]+/gu) ?? [])
    .filter(w => !STOP.has(w)).map(w => {
      if (w.length > 5 && w.endsWith('ies')) return w.slice(0, -3) + 'y';
      if (w.length > 4 && w.endsWith('ed')) return w.slice(0, -1);
      return w.length > 4 && w.endsWith('s') && !w.endsWith('ss') ? w.slice(0, -1) : w;
    }))];
}

export const builds = Object.freeze({
  literal: { name:'Literal', aliases:false, threshold:0, description:'Article text and headings. Returns any positive match.' },
  indexed: { name:'Expanded', aliases:true, threshold:0.36, description:'Indexes editorial aliases and requires minimum query coverage.' },
  minilm: { name:'MiniLM replay', recorded:true, threshold:0.40,
    description:'Replays cosine scores computed locally with all-MiniLM-L6-v2 on the 40 questions. The original article titles and text were encoded without aliases.' },
  partial: { name:'Partial sync', aliases:true, threshold:0.36, omit:'BL-02',
    description:'A reproducible index failure. The hold release policy is missing.' },
});

export function makeIndex(corpus, config) {
  if (config?.recorded) throw new Error('Recorded scores require the replay index');
  if (!config || !Number.isFinite(config.threshold) || config.threshold < 0 || config.threshold > 1)
    throw new RangeError('Coverage must be between 0 and 1');
  const docs = corpus.filter(d => d.id !== config.omit).map(d => {
    const fields = [tokens(d.title), tokens(d.text), config.aliases ? tokens(d.terms) : []];
    const terms = new Map();
    fields.forEach((field, i) => field.forEach(t =>
      terms.set(t, (terms.get(t) ?? 0) + [1.8, 1, 1.2][i])));
    return { id:d.id, text:d.text, terms, size:terms.size };
  });
  if (!docs.length || new Set(docs.map(d => d.id)).size !== docs.length)
    throw new Error('A non-empty corpus with unique IDs is required');
  const df = new Map();
  for (const doc of docs) {
    for (const word of doc.terms.keys()) df.set(word, (df.get(word) ?? 0) + 1);
  }
  const avg = docs.reduce((s, d) => s + d.size, 0) / docs.length;
  const idf = word => Math.log(1 + (docs.length - (df.get(word) ?? 0) + .5) / ((df.get(word) ?? 0) + .5));

  function search(question) {
    const q = tokens(question);
    const totalWeight = q.reduce((s, t) => s + idf(t), 0);
    return docs.map(d => {
      const matched = q.filter(t => d.terms.has(t));
      const k1 = 1.25, b = 0.55;
      const norm = k1 * (1 - b + b * d.size / (avg || 1));
      const score = matched.reduce((s, t) => {
        const tf = d.terms.get(t);
        return s + idf(t) * (k1 + 1) * tf / (tf + norm);
      }, 0);
      const weight = matched.reduce((sum, t) => sum + idf(t), 0);
      const coverage = totalWeight ? weight / totalWeight : 0;
      return { id:d.id, score, matched, coverage };
    }).filter(hit => hit.score > 0).sort((a,b) => b.score - a.score || (a.id < b.id ? -1 : 1));
  }
  function answer(question) {
    const ranked = search(question).slice(0, 3);
    const top = ranked[0];
    const ok = top && top.coverage >= config.threshold;
    const record = ok ? docs.find(d => d.id === top.id) : null;
    return {
      mode: record ? 'answer' : 'abstain',
      text: record?.text ?? '',
      citations: record ? [record.id] : [],
      ranked,
    };
  }
  return { answer, search };
}
