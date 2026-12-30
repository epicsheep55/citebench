# When a better retrieval score hides a regression

**Question.** How well does a small pretrained encoder retrieve one of 15 rental policies without a hand-written synonym list?

The [recording](../src/recording.mjs) comes from a CPU run using [all-MiniLM-L6-v2](https://huggingface.co/sentence-transformers/all-MiniLM-L6-v2). This is an embedding model. All four comparison builds return verbatim passages or decline. There is no generative model in this experiment.

## Inspect the result

[Open Citebench](https://epicsheep55.github.io/citebench/) and choose **MiniLM replay** as the candidate. At the default cosine cutoff of 0.40, the gate blocks the release. Six cases improved and one regressed compared with Literal.

| Case | What happened | Why it matters |
| --- | --- | --- |
| Q24 | “PIN” led to `CH-03`, the correct locker code policy | The text does not use the word “PIN”. The encoder found the related concept. |
| Q25 | A question about minutes of leeway returned `RT-02`, the after-hours drop procedure | Literal had found `RT-01`, which specifies the grace period. This is the regression. |
| Q35 | A gift-card question matched `BL-01` with cosine 0.463821 | No article covers gift cards. Word and topic overlap can produce confident-looking mistakes. |

The expected passage appears in the first three hits for **29 of 30** answerable questions. Only **20 of 30** receive a passing answer. Ranking and the decision to answer are separate failure points.

```sh
node scripts/eval.mjs --candidate minilm --threshold 0.40
node scripts/eval.mjs --candidate minilm --threshold 0.50 --format json
```

| Minimum cosine | Answered | Passed | Unknowns declined | Losses vs Literal |
| ---: | ---: | ---: | ---: | ---: |
| 0.30 | 36 | 27 | 4/10 | 2 |
| 0.40 | 25 | 28 | 8/10 | 1 |
| 0.50 | 17 | 26 | 10/10 | 4 |
| 0.60 | 13 | 23 | 10/10 | 7 |

Raising the threshold to 0.50 prevents both unsupported responses but loses four baseline passes. At 0.40 the 28 passing cases include 20 correct answers and eight correct refusals. A single overall percentage hides this trade-off.

## Reproduce the recording

The bundled results need only Node.js 22+ or the standalone web page. To encode the texts again, use [uv](https://docs.astral.sh/uv/), Node.js and an x86-64 CPU with AVX2. This run used Python 3.12 and ONNX Runtime's CPU execution provider. Run from the repository root. The encoder refuses to overwrite a file.

```sh
uv run --python 3.12 --no-project experiments/encode.py --download --output .artifacts/replay.mjs
git diff --no-index -- src/recording.mjs .artifacts/replay.mjs
```

The first command retrieves pinned packages and approximately 23.5 MB of model data. Model assets are fetched from the [specific revision](https://huggingface.co/sentence-transformers/all-MiniLM-L6-v2/tree/1110a243fdf4706b3f48f1d95db1a4f5529b4d41) under its upstream Apache-2.0 license. The script checks file sizes and SHA-256 before loading. No model weights, tokenizer or external model code are bundled in this repository.

For a repeat with the environment and assets cached, use a different filename and omit `--download`.

```sh
uv run --offline --python 3.12 --no-project experiments/encode.py --output .artifacts/repeated.mjs
```

1. [inputs.mjs](inputs.mjs) emits the original titles and policy text plus the 40 questions. It excludes aliases and expected article IDs for queries.
2. [encode.py](encode.py) runs the quantized `model_quint8_avx2.onnx` one sequence at a time. It applies attention-mask mean pooling and L2 normalization to get a 384-dimensional vector per string.
3. The dot product between each question and each policy gives 600 cosine similarities. The published matrix is rounded to six decimals before sorting and thresholding. It contains no gold labels.
4. [replay.mjs](../src/replay.mjs) orders passages by cosine with an ID tie-breaker and applies an inclusive cutoff. [Tests](../test/replay.test.mjs) bind the snapshot to the exact source text, exercise the gift-card failure and reject malformed rows.

A repeat on the same test machine yielded an identical matrix. CPU instructions and runtime differences can affect quantized scores on another system. Review changed rows before replacing any recorded fixture. Interactive playback has no timing data and cannot encode a new question.

## Scope

The three strategies differ in both retrieval method and abstention policy. Expanded additionally receives manually authored aliases. This small, visible development set cannot isolate model quality or forecast real customer resolution rates. A stronger next experiment would freeze cutoffs, use a blinded set written by someone else and compare strategies with and without the same aliases.
