import { articles, cases } from '../src/suite.mjs';
import { builds, makeIndex } from '../src/retrieval.mjs';
import { replayIndex } from '../src/replay.mjs';
import { evaluate, exportBatch, percent, compare, validateBatch } from '../src/evaluate.mjs';
import { icon } from './icons.mjs';

const $ = id => document.getElementById(id);
const qa = sel => [...document.querySelectorAll(sel)];
const esc = value => String(value).replace(/[&<>"']/g, c => ({
  '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;',
})[c]);
const statusIcon = ok => `<span role="img" aria-label="${ok ? 'Pass' : 'Fail'}" class="mark ${ok ? 'good' : 'bad'}">${icon(ok ? 'check' : 'close')}</span>`;
const articleById = new Map(articles.map(a => [a.id, a]));
const nameOf = id => id === 'upload' ? 'Imported' : builds[id].name;
const cutoffNote = (id, threshold) => builds[id]?.recorded
  ? 'cosine threshold runs at ' + threshold.toFixed(2) + '.'
  : 'coverage threshold runs at ' + percent(threshold) + '.';
const size = 7;
const filters = {
  All:() => true, Failing:r => !r.ok, Regressed:r => r.change === 'Regressed', Fixed:r => r.change === 'Fixed',
};
const demoQueries = ['How long does a hold take to clear?', 'Can a friend collect it?', 'Is equipment insurance available?'];
const state = {
  base:'literal', baseThreshold:builds.literal.threshold,
  build:'indexed', threshold:builds.indexed.threshold, minimum:0.9, batch:null,
  filter:'All', selected:null, page:0, search:'', slice:'', query:demoQueries[0],
};
let current, before, after, timer;

for (const el of qa('[data-icon]')) el.innerHTML = icon(el.dataset.icon);

function renderReport(reset=false) {
  before = evaluate(state.base, state.baseThreshold);
  after = state.build === 'upload' ? evaluate(state.batch) : evaluate(state.build, state.threshold);
  current = compare(before, after, {minAccuracy:state.minimum});
  const { baseline, candidate, checks, ready, fixed, regressed } = current;
  $('baseline').value = state.base;
  $('candidate').value = state.build;
  document.querySelector('[data-do="swap"]').disabled = state.build === 'upload';
  $('run-label').textContent = '40 questions · 15 sources';
  const notes = [];
  if (state.build === 'partial' || state.base === 'partial') notes.push(builds.partial.description);
  if (state.build === 'minilm' || state.base === 'minilm') notes.push(builds.minilm.description);
  if (state.build === 'upload') notes.push('Imported predictions are held in this tab only. Playground runs the built-in retrievers.');
  if (builds[state.base].recorded || state.baseThreshold !== builds[state.base].threshold)
    notes.push('Baseline ' + cutoffNote(state.base,state.baseThreshold));
  if (state.build !== 'upload' && (builds[state.build].recorded || state.threshold !== builds[state.build].threshold))
    notes.push('Candidate ' + cutoffNote(state.build,state.threshold));
  if (state.base === state.build && state.threshold === state.baseThreshold)
    notes.push('Both sides use the same build. Choose a different build or adjust the candidate threshold.');
  $('context').hidden = !notes.length;
  $('context').textContent = notes.join(' ');
  const delta = Math.round((candidate.accuracy - baseline.accuracy) * 1000) / 10;
  $('rate').innerHTML = `<strong>${percent(candidate.accuracy)}</strong>
    <span title="Percentage point change from baseline" class="badge ${delta > 0 ? 'good' : delta < 0 ? 'bad' : ''}">${delta > 0 ? icon('up') : ''}${delta > 0 ? '+' : ''}${delta} pp</span>`;
  $('change').innerHTML = `<div><b>${fixed}</b><span>Fixed</span></div><div><b>${regressed}</b><span>Regressed</span></div>`;
  $('bars').innerHTML = [['Candidate', after], ['Baseline', before]].map(([label,result],i) =>
    `<div class="barline"><span>${label}</span><div class="cells" role="group" aria-label="${label} case results">${
      result.rows.map(r => {
        const title = label+' '+r.id+' · '+(r.ok ? 'Pass' : 'Fail')+' · '+r.question;
        return `<button class="legend ${r.ok ? (i ? 'base' : '') : 'miss'}" data-cell="${r.id}" title="${esc(title)}" aria-label="${esc(title)}" tabindex="-1"></button>`;
      }).join('')
    }</div><span class="fraction">${result.metrics.passed} / ${candidate.total}</span></div>`).join('');
  $('gate').innerHTML = `<span class="badge ${ready ? 'good' : 'bad'}">${icon(ready ? 'check' : 'dot')}${ready ? 'Ready' : 'Hold'}</span>`;
  $('checks').innerHTML = checks.map(c =>
    `<div class="gate-row"><span class="icontext">${statusIcon(c.ok)}${c.name}</span><b>${c.value}</b></div>`).join('');
  if (reset) {
    clearFilters();
    state.selected = (current.rows.find(r => r.change === 'Regressed') ??
      current.rows.find(r => r.change === 'Fixed') ?? current.rows[0]).id;
    state.page = Math.floor(current.rows.findIndex(r => r.id === state.selected) / size);
  }
  renderList();
}

function clearFilters() {
  state.page = 0;
  state.search = $('search').value = '';
  state.slice = $('slice').value = '';
  state.filter = 'All';
}

function renderList() {
  const rows = current.rows.filter(r => (!state.slice || state.slice === r.slice) &&
    [r.id,r.question,r.expected ?? '',r.slice,...r.reasons,...r.citations].join(' ').toLowerCase().includes(state.search));
  $('filters').innerHTML = Object.entries(filters).map(([label, fn]) =>
    `<button data-filter="${label}" aria-pressed="${label === state.filter}">${label}<span class="count">${rows.filter(fn).length}</span></button>`).join('');
  const visible = rows.filter(filters[state.filter]);
  const start = size * state.page;
  const page = visible.slice(start, start + size);
  if (!page.some(r => r.id === state.selected)) state.selected = page[0]?.id ?? null;
  $('list').innerHTML = page.map(r =>
    `<button class="case" data-case="${r.id}" aria-pressed="${r.id === state.selected}">
       <code>${r.id}</code><span>${esc(r.question)}</span>${statusIcon(r.before.ok)}${statusIcon(r.ok)}</button>`).join('') ||
    '<div class="empty">No matching cases. <button class="text" data-do="clear">Clear filters</button></div>';
  $('range').textContent = visible.length ? `${start+1}–${start+page.length} of ${visible.length} cases` : '0 cases';
  document.querySelector('[data-do="previous"]').disabled = start === 0;
  document.querySelector('[data-do="next"]').disabled = start + page.length >= visible.length;
  renderDetail();
}

function cite(id) {
  return articleById.has(id) ? `<button class="cite" data-article="${id}">${id}</button>` : `<code>${esc(id)} · unknown</code>`;
}

function evidence(row) {
  if (!row.ranked) return '<p class="caption">Ranked passages were not included in this import.</p>';
  if (!row.ranked.length) return '<p class="caption">No matching tokens in the index.</p>';
  return `<ol class="trace">${row.ranked.map(hit => {
    const label = hit.metric === 'cosine'
      ? 'Cosine similarity ' + hit.score.toFixed(6)
      : hit.matched.join(' · ') + ' · ' + percent(hit.coverage) + ' coverage · score ' + hit.score.toFixed(2);
    return `<li>${cite(hit.id)}<span>${esc(label)}</span></li>`;
  }).join('')}</ol>`;
}

function answer(row, label) {
  const checked = typeof row.ok === 'boolean';
  const refused = row.mode === 'abstain';
  return `<div class="answer">
    <div class="answer-label"><span class="icontext">${checked ? statusIcon(row.ok) : ''}<b>${label}</b></span>
    <span>${refused ? 'Abstained' : 'Answered'}${row.latencyMs != null ? ' · '+row.latencyMs+' ms' : ''}</span></div>
    <p class="${refused ? 'abstain' : ''}">${esc(row.text || (refused ? 'No answer returned.' : 'Empty reply.'))}</p>
    ${row.citations.length ? '<div class="cites">'+row.citations.map(cite).join('')+'</div>' : ''}
    ${row.reasons?.length ? '<div class="reason">'+row.reasons.map(esc).join(' · ')+'</div>' : ''}
  </div>`;
}

function renderDetail() {
  const row = current.rows.find(r => r.id === state.selected);
  for (const button of qa('[data-case]')) button.setAttribute('aria-pressed', button.dataset.case === state.selected);
  for (const button of qa('[data-cell]')) {
    button.setAttribute('aria-pressed', button.dataset.cell === state.selected);
    button.tabIndex = button.dataset.cell === (state.selected || cases[0].id) ? 0 : -1;
  }
  if (!row) {
    $('detail').innerHTML = '<h2>No case selected</h2><p class="caption">Clear the search or select a different result group.</p>';
    return;
  }
  const source = articleById.get(row.expected);
  const tag = row.change === 'Fixed' ? 'good' : row.ok ? 'soft' : 'bad';
  $('detail').innerHTML = `<div class="row"><div class="trio"><code>${row.id}</code>${esc(row.slice)}</div>
    <span class="badge ${tag}">${row.change}</span></div>
    <h3>${esc(row.question)}</h3>
    ${answer(row,'Candidate · '+nameOf(state.build))}
    ${answer(row.before,'Baseline · '+nameOf(state.base))}
    <div class="source"><div class="icontext">${icon('doc')}Expected evidence ${source ? cite(source.id) : ''}</div>
      <p>${esc(source?.text || 'No policy covers this request. The assistant should abstain.')}</p></div>
    <details><summary>Retrieval trace</summary><p class="caption">Candidate</p>${evidence(row)}
    <p class="caption">Baseline</p>${evidence(row.before)}</details>
    <button class="text try" data-do="try">Try a variation ${icon('arrow')}</button>`;
}

function visit(id, fromChart=false) {
  if (fromChart) {
    clearFilters();
    state.page = Math.floor(cases.findIndex(c => c.id === id) / size);
  }
  state.selected = id;
  if (fromChart) renderList(); else renderDetail();
  if (fromChart || matchMedia('(max-width: 950px)').matches) {
    $('detail').scrollIntoView({block:'nearest'});
  }
}

function policy(a) {
  return `<div class="trio"><code>${a.id}</code> ${esc(a.area)}</div><h3>${esc(a.title)}</h3>
    <p>${esc(a.text)}</p><div class="aliases"><b>Search aliases</b>${esc(a.terms)}</div>`;
}
function renderLibrary() {
  const q = $('article-search').value.toLowerCase().trim();
  $('articles').innerHTML = articles.filter(a => Object.values(a).join(' ').toLowerCase().includes(q)).map(a =>
    '<article class="panel policy">'+policy(a)+'</article>').join('') || '<p>No matching policies.</p>';
}

function renderPlay() {
  $('question').value = state.query;
  $('examples').innerHTML = demoQueries.map((q,i) => `<button type="button" data-query="${i}">${esc(q)}</button>`).join('');
  $('answers').innerHTML = [state.base, state.build === 'upload' ? 'indexed' : state.build].map((id,i) => {
    const config = {...builds[id]};
    if (i === 0) config.threshold = state.baseThreshold;
    else if (state.build !== 'upload') config.threshold = state.threshold;
    const question = cases.find(c => c.question === state.query);
    const metric = config.recorded ? config.threshold.toFixed(2)+' minimum cosine' : percent(config.threshold)+' minimum coverage';
    const title = `<article class="panel"><div class="kicker">${i ? (state.build === 'upload' ? 'Built-in fallback' : 'Candidate') : 'Baseline'} · ${metric}</div><h2>${config.name}</h2>`;
    if (config.recorded && !question) {
      return title + `<p>MiniLM replay only has scores for the 40 original questions. This variation was never encoded.</p>
        <button data-do="gift">Try Q35 · gift card</button></article>`;
    }
    const out = config.recorded ? replayIndex(articles,config.threshold).answer(question.id) :
      makeIndex(articles,config).answer(state.query);
    return `${title}${answer(out,'Retrieved reply')}
      <h2>Ranked sources</h2>${evidence(out)}<p class="caption">${esc(config.description)}</p></article>`;
  }).join('');
}

function route() {
  const tab = ['play','library'].includes(location.hash.slice(1)) ? location.hash.slice(1) : 'compare';
  for (const a of qa('[data-tab]')) {
    if (a.dataset.tab === tab) a.setAttribute('aria-current','page'); else a.removeAttribute('aria-current');
    $(a.dataset.tab).hidden = a.dataset.tab !== tab;
  }
  if (tab === 'library') renderLibrary();
  if (tab === 'play') renderPlay();
  window.scrollTo(0,0);
}

function modal(title, html) {
  $('dialog-title').textContent = title;
  $('dialog-content').innerHTML = html;
  $('dialog').showModal();
}
function toast(text) {
  clearTimeout(timer);
  $('toast').textContent = text;
  $('toast').hidden = false;
  timer = setTimeout(() => $('toast').hidden=true, 3400);
}
function download(data, file) {
  const url = URL.createObjectURL(new Blob([JSON.stringify(data,null,2)+'\n'],{type:'application/json'}));
  const a = document.createElement('a');
  a.download = 'citebench-'+file+'.json';
  a.href = url;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
  $('dialog').close();
  toast('Download requested for '+a.download);
}

const actions = {
  previous(){ state.page--; renderList(); },
  next(){ state.page++; renderList(); },
  clear(){ clearFilters(); renderList(); },
  swap(){
    if (state.build === 'upload') return;
    [state.base,state.build] = [state.build,state.base];
    [state.baseThreshold,state.threshold] = [state.threshold,state.baseThreshold];
    renderReport(true);
  },
  close(){ $('dialog').close(); },
  gift(){ state.query = cases.find(c => c.id === 'Q35').question; renderPlay(); },
  try(){
    state.query = cases.find(c => c.id === state.selected).question;
    location.hash = 'play';
  },
  help(){
    modal('Scoring guide', `<div class="guide">
      <p>This is a reproducible test of retrieval and quoting on 40 synthetic support questions. No language model runs in this page.</p>
      <ul><li><b>Literal</b> matches headings and policy text.</li>
      <li><b>Expanded</b> also searches editorial aliases and declines weak matches.</li>
      <li><b>MiniLM replay</b> ranks articles using saved similarities from a local embedding model. It only covers the 40 recorded queries.</li>
      <li><b>Partial sync</b> deliberately drops policy BL-02. Try it to see a regression.</li></ul>
      <p>For a known policy, a passing reply must quote the complete text and cite its one correct ID. For the 10 uncovered questions, it must abstain with no text or citations.</p>
      <p>Blocks follow case ID order. Select one for the evidence. A fixed case failed in the baseline. A regression previously passed. Percentage points (pp) compare pass rates.</p>
      <p>The release gate applies only to this suite. A correct quote may still answer the wrong question. This is why the source check matters.</p></div>`);
  },
  tune(){
    const imported = state.build === 'upload';
    const cosine = builds[state.build]?.recorded;
    const guide = cosine ? 'Cosine similarity measures the alignment of two encoded texts. It is not a probability.'
      : 'Query coverage is the share of weighted query terms found in the top source.';
    modal('Release thresholds', `<form id="settings">
      <p class="caption">${guide} Higher thresholds increase abstentions.</p>
      <label for="coverage" class="row">Minimum ${cosine ? 'cosine similarity' : 'coverage'}<output id="cov"></output></label>
      <input min="0" max="100" type="range" id="coverage" value="${Math.round(state.threshold*100)}" ${imported?'disabled':''}>
      ${imported ? '<p class="caption">Coverage is fixed for imported outputs.</p>' : ''}
      <label for="minimum" class="row">Minimum pass rate<output id="min"></output></label>
      <input min="0" max="100" type="range" id="minimum" value="${Math.round(state.minimum*100)}">
      <p class="caption">Any regression, unsupported reply or answered unknown still blocks the gate.</p>
      <div class="modal-buttons"><button type="button" data-do="defaults">Reset defaults</button><button class="primary">Apply thresholds</button></div></form>`);
    const sync = () => {
      $('cov').textContent = imported ? 'Unavailable' :
        cosine ? ($('coverage').valueAsNumber / 100).toFixed(2) : $('coverage').value+'%';
      $('min').textContent = $('minimum').value+'%';
    };
    sync();
    $('settings').oninput = sync;
    $('settings').onsubmit = event => {
      event.preventDefault();
      if (!imported) state.threshold = $('coverage').valueAsNumber / 100;
      state.minimum = $('minimum').valueAsNumber / 100;
      actions.close();
      renderReport(true);
    };
  },
  defaults(){
    state.baseThreshold = builds[state.base].threshold;
    state.threshold = builds[state.build]?.threshold ?? builds.indexed.threshold;
    state.minimum = 0.9;
    actions.close();
    renderReport(true);
  },
  export(){
    modal('Export results', `<p class="caption">The report includes all 40 cases, gate results, reasons and any imported answers. To compare the candidate again, save a predictions file.</p>
      <div class="modal-buttons"><button data-do="batch">Predictions JSON</button><button class="primary" data-do="report">Full report JSON</button></div>`);
  },
  report(){
    download({...current, settings:{baseline:state.base, baseThreshold:state.baseThreshold, candidate:state.build,
      threshold:state.build === 'upload' ? null : state.threshold, minimum:state.minimum}},'report');
  },
  batch(){ download(exportBatch(after),'predictions'); },
  import(){
    modal('Import predictions', `<p class="caption">Choose an exported predictions file for Lamp House v1, up to 1 MB. It must include all 40 unique case IDs. Data stays in this tab until reload.</p>
      <label class="field">Predictions JSON<input id="predictions" type="file" accept=".json,application/json"></label>
      <p id="error" role="alert"></p>
      <div class="modal-buttons"><button data-do="batch">Get example</button><button data-do="read" class="primary">Compare run</button></div>`);
  },
  async read(){
    const error = $('error'), file = $('predictions').files[0];
    if (!file || file.size > 1_000_000) { error.textContent = 'Choose a JSON file smaller than 1 MB.'; return; }
    try {
      const parsed = JSON.parse(await file.text());
      if (!error.isConnected || !$('dialog').open) return;
      state.batch = validateBatch(parsed);
      if (!$('candidate').querySelector('[value="upload"]')) $('candidate').add(new Option('Imported','upload'));
      state.build = 'upload';
      actions.close();
      renderReport(true);
      toast('Imported 40 predictions.');
    } catch (ex) {
      error.textContent = ex instanceof SyntaxError ? 'Invalid JSON. Choose a predictions file.' : ex.message;
    }
  },
};

document.addEventListener('click',event => {
  const button = event.target.closest('button');
  if (!button || button.disabled) return;
  const d = button.dataset;
  if (d.do && Object.hasOwn(actions,d.do)) actions[d.do]();
  else if (d.filter) {
    state.filter = d.filter; state.page = 0; renderList();
    document.querySelector('[data-filter="'+d.filter+'"]').focus({preventScroll:true});
  } else if (d.case) visit(d.case);
  else if (d.cell) visit(d.cell,true);
  else if (d.article) modal('Source policy','<article class="policy">'+policy(articleById.get(d.article))+'</article>');
  else if (d.query !== undefined) {
    state.query = demoQueries[Number(d.query)];
    renderPlay();
  }
});
$('bars').onkeydown = event => {
  if (!event.target.dataset.cell || !['ArrowLeft','ArrowRight'].includes(event.key)) return;
  event.preventDefault();
  const target = event.key === 'ArrowLeft' ? event.target.previousElementSibling : event.target.nextElementSibling;
  if (target) { visit(target.dataset.cell,true); target.focus({preventScroll:true}); }
};
$('search').oninput = () => { state.search = $('search').value.toLowerCase().trim(); state.page=0; renderList(); };
$('slice').onchange = () => { state.slice = $('slice').value; state.page=0; renderList(); };
$('article-search').oninput = renderLibrary;
$('baseline').onchange = () => {
  state.base = $('baseline').value;
  state.baseThreshold = builds[state.base].threshold;
  renderReport(true);
};
$('candidate').onchange = () => {
  state.build = $('candidate').value;
  state.threshold = builds[state.build]?.threshold ?? builds.indexed.threshold;
  renderReport(true);
};
$('query-form').onsubmit = event => {
  event.preventDefault();
  state.query = $('question').value.trim();
  renderPlay();
};
window.addEventListener('hashchange',route);
renderReport(true);
route();
