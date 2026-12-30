const paths = {
  compare:'M3 4v16h18M8 15v-4m5 4V5m5 10V8',
  play:'M7 4v16l13-8z',
  layers:'M12 3 2 8l10 5 10-5zM2 12l10 5 10-5M2 16l10 5 10-5',
  library:'M4 4h4v16H4zM11 4v16M15 5l4-1 3 15-4 1z',
  download:'M12 3v12m-5-5 5 5 5-5M4 15v5h16v-5',
  upload:'M12 16V3M7 8l5-5 5 5M4 15v5h16v-5',
  help:'M22 12A10 10 0 1 1 2 12a10 10 0 0 1 20 0M9 9a3 3 0 1 1 4 2.83Q12 12.4 12 14m0 3h.01',
  tune:'M3 7h5m4 0h9M3 17h10m4 0h4M8 5h4v4H8zm5 10h4v4h-4z',
  swap:'M4 8h15l-4-4m5 12H5l4 4',
  left:'m15 6-6 6 6 6', right:'m9 6 6 6-6 6', down:'m6 9 6 6 6-6',
  close:'M6 6l12 12M6 18 18 6', check:'m5 12 5 5L20 6',
  search:'M17 10a7 7 0 1 1-14 0 7 7 0 0 1 14 0m-2 5 6 6',
  arrow:'M5 12h14m-6-6 6 6-6 6', up:'M5 16 16 5M6 5h10v10',
  doc:'M6 3h8l4 4v14H6zM14 3v5h4m-9 5h6m-6 4h5',
  clock:'M22 12A10 10 0 1 0 2 12a10 10 0 1 0 20 0M12 6v6l4 2',
  dot:'M12 5v8m0 4v.01',
};
export function icon(name) {
  return '<svg aria-hidden="true" fill="none" width="17" height="17" viewBox="0 0 24 24" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="' + paths[name] + '"/></svg>';
}
