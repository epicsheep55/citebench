# Citebench

A customer asks when a card hold will clear. The assistant quotes a genuine policy about the **amount** of the deposit. Every word matches a source, but the customer still has no answer. Citebench makes this kind of regression reproducible before a support release.

[**Open the interactive demo ↗**](https://epicsheep55.github.io/citebench/) · [MiniLM experiment](experiments/README.md) · [Scoring and method](docs/method.md) · [Question set](src/suite.mjs) · [CLI](scripts/eval.mjs)

![Citebench compares two retrieval builds, shows results for each case and opens the evidence behind a changed answer](docs/preview.png)

## Reproduce the failure in a minute

1. Leave **Literal** as the baseline. Change **Candidate** from **Expanded** to **Partial sync**. One billing policy has been left out of the index on purpose.
2. Choose **Regressed** and open **Q05**. The candidate quotes `BL-01`. Select the expected `BL-02` to see the missing time limit. Expand **Retrieval trace** for the actual matches.
3. Restore **Expanded**. Filter **Failing** to find two requests the candidate still misses. Try a variation in **Playground** or look up the editorial aliases in **Library**.
4. Under **Export report**, save **Predictions JSON**. Select **Import run** to replay that file against another baseline. The full report is a separate export for inspection.

The page evaluates two lexical strategies, a deliberately incomplete index and a recording from a local sentence embedding model. No network calls or model downloads are needed to replay the experiment. For an offline copy, download the raw [single HTML file](docs/index.html) and open it locally.

## What changed

The fictional rental desk has 15 short policies, 30 answerable questions and 10 requests with no relevant policy. All examples are in English.

| Build | Cases passed | Known questions resolved | Unknowns declined correctly | Regressions vs Literal |
| --- | ---: | ---: | ---: | ---: |
| Literal | 23/40 | 20/30 | 3/10 | — |
| MiniLM replay | 28/40 | 20/30 | 8/10 | 1 |
| Expanded | 38/40 | 28/30 | 10/10 | 0 |
| Partial sync | 35/40 | 25/30 | 10/10 | 1 |

Expanded adds search aliases and a 36% weighted query coverage threshold. It fixes 15 cases while missing two paraphrases. The default gate requires at least 90% passing, zero regressions, clean abstentions on every uncovered question and no unsupported replies. A stricter pass budget or a p95 latency budget can block an otherwise passing run.

**Where the model helps.** Select **MiniLM replay**. It connects the word “PIN” in Q24 to a locker code and correctly refuses five more uncovered requests than Literal. It also confuses the grace period with after-hours returns in Q25. [Reproduce the CPU run](experiments/README.md) or change the cosine cutoff in **Thresholds**. The saved run contains 600 similarity scores. The model saw the original articles without Expanded's editorial aliases.

**Scope.** This is a small development fixture with visible labels and hand-edited aliases. The rates describe these cases only. A production decision needs independent questions, a representative mix of traffic, evidence review and a separate policy for acceptable paraphrases.

## Run locally

Use Node.js 22 or newer. There are no npm dependencies.

```sh
npm test
npm run verify
npm run gate
npm start
```

Open [127.0.0.1:8314](http://127.0.0.1:8314/). After changing the source or interface run `npm run build` to refresh the standalone page. CI checks the tests, the committed page, a passing comparison and the expected rejection of a partial index.

```sh
# See a regression and exit 1
node scripts/eval.mjs --candidate partial --gate

# Replay the local embedding experiment
node scripts/eval.mjs --candidate minilm --threshold 0.40

# Raise the retrieval threshold and inspect the full paired results
node scripts/eval.mjs --threshold 0.50 --format json

# Save candidate outputs to a new file, then evaluate them again
node scripts/eval.mjs --output predictions.json
node scripts/eval.mjs --input predictions.json --min-accuracy 0.90 --gate
```

Without `--gate` a completed comparison exits 0 even on hold. With `--gate` a blocked release exits 1. Malformed input or invalid arguments exit 2. Output files are created exclusively to prevent overwrites.

## Connect a different assistant

The [batch contract](docs/method.md#prediction-format) accepts 40 predictions keyed by ID. Missing and duplicate cases are errors. Extra fields cannot change a reference label or a score. An optional adapter can collect a batch from a separately installed, local Ollama server with a compatible model.

```sh
npm run record -- --model qwen3:4b --output local-run.json
node scripts/eval.mjs --input local-run.json --max-p95 3000 --gate
```

The example model name and time limit are illustrative. The adapter uses the loopback address, sends only synthetic questions and retrieved evidence as task data, and never downloads weights. Its automated tests use a simulated transport. The table above covers only the built-in retrievers. Keep experiment outputs outside version control.

## Code map

- [Retrieval](src/retrieval.mjs) builds a field-weighted lexical index, scores passages and applies a coverage cutoff.
- [Model replay](src/replay.mjs) ranks precomputed cosine scores by policy and applies a threshold without rerunning the encoder.
- [Evaluation](src/evaluate.mjs) validates batches, checks claims and citations, pairs outcomes and applies release rules.
- [Adapter](src/local-model.mjs) records model answers and timing without sending the scoring labels.
- [Web app](web/app.mjs) uses the same evaluator as the CLI. The [bundler](scripts/build.mjs) embeds the modules and a content security policy in one file.

This portfolio project was developed with OpenAI Codex. AI assisted with implementation, test cases and documentation. The company, customer questions and policies are fictional.
