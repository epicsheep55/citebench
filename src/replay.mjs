import { semanticRun } from './recording.mjs';

// The replay reads a query ID and precomputed similarities, never the target policy.
export function replayIndex(corpus, threshold, snapshot=semanticRun) {
  if (!Number.isFinite(threshold) || threshold < 0 || threshold > 1)
    throw new RangeError('Cosine cutoff must be between 0 and 1');
  const docs = new Map(corpus.map(a => [a.id, a.text]));
  const {columns, scores} = snapshot;
  if (!Array.isArray(columns) || columns.length !== docs.size || !columns.length ||
      new Set(columns).size !== docs.size || columns.some(id => !docs.has(id)))
    throw new Error('Recording does not match the corpus');
  function answer(queryId) {
    if (!Object.hasOwn(scores, queryId)) throw new Error('Question is missing from the recording');
    const values = scores[queryId];
    if (!Array.isArray(values) || values.length !== columns.length ||
        values.some(s => !Number.isFinite(s) || Math.abs(s) > 1))
      throw new Error('Invalid cosine similarity row for ' + queryId);
    const ranked = columns.map((id,i) => ({id,score:values[i],metric:'cosine'}))
      .sort((a,b) => b.score - a.score || (a.id < b.id ? -1 : 1)).slice(0,3);
    const top = ranked[0];
    const ok = top.score >= threshold;
    return {
      mode:ok ? 'answer' : 'abstain', text:ok ? docs.get(top.id) : '',
      citations:ok ? [top.id] : [], ranked,
    };
  }
  return {answer};
}
