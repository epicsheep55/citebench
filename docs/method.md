# What a passing comparison means

The support desk answers from one short article at a time. Every labeled question has either one correct article or no answer. This deliberately narrow contract makes failures easy to reproduce and allows a reviewer to check text without calling a second model.

## A clean quotation can still mislead

Question `Q05` asks when a card hold is released. `BL-02` gives three business days after a successful inspection. Removing that policy from the index leaves `BL-01`, which quotes the deposit amount. In the partial index that passage covers 37.6% of the weighted query terms, above the 36% cutoff.

- The passage is real and the quotation is exact. Its evidence check passes.
- The cited ID does not match the expected policy. The question fails with **Wrong source**.
- Literal answered this question correctly, so the failure also counts as a **regression**. The release stays on hold.

This makes the paired comparison useful even when the overall score improves. The partial index passes 12 more questions in total than Literal and still loses one previously correct answer.

## Retrieval experiment

The index accepts a corpus and a question. The expected article never enters the search function. There are 15 direct questions, 15 paraphrases and 10 with no applicable policy.

1. Normalize width and case, split into letter and digit tokens, remove a small English stop list and apply simple suffix rules. Repeated terms within each field count once.
2. Add field weights for each matching term. Title contributes 1.8, body 1.0 and optional aliases 1.2.
3. Rank positive hits with a BM25-style length adjustment. Document length is the number of unique terms. Ties go to the lexicographically smaller ID.
4. Check weighted coverage of the highest-scoring passage. Return its full text and ID, or abstain. Keep up to three hits for inspection.

```text
idf(t) = ln(1 + (N - df(t) + 0.5) / (df(t) + 0.5))
norm(d) = 1.25 × (1 - 0.55 + 0.55 × length(d) / average_length)
score(d) = sum over matching terms of idf(t) × 2.25 × weight(t,d) / (weight(t,d) + norm(d))
coverage(d) = sum of matched query idf / sum of all query idf
```

Terms missing everywhere still count toward the denominator. Empty queries and queries with no hits abstain. Coverage is a retrieval heuristic without probability calibration.

**Alternative encoder.** [MiniLM replay](../experiments/README.md) uses cosine similarity in place of lexical scoring. An offline Python step encoded 55 strings. Only the 40 × 15 similarities enter the browser. The cutoff sets minimum cosine similarity for this build. The other builds use weighted token coverage. Changing one threshold does not give the two scales a common interpretation.

### Change one variable

Keep the expanded index and vary only the coverage threshold with `node scripts/eval.mjs --threshold 0.50 --format json`. Each row below can be reproduced by changing the number.

| Cutoff | Answered | Passed | Incorrectly answered unknowns |
| ---: | ---: | ---: | ---: |
| 0% | 37 | 32 | 7 |
| 25% | 34 | 35 | 4 |
| 36% | 28 | 38 | 0 |
| 50% | 26 | 36 | 0 |
| 100% | 15 | 25 | 0 |

At 36%, the correct article is in the first three for all 30 known questions. The top hits for `Q23` (a friend collecting equipment) and `Q27` (a missing lens cap) cover only 28.9% and 31.3% of query weight. Both abstain. A useful follow-up would freeze the policy and test unrelated phrasings collected by a different reviewer before changing any aliases.

## Prediction format

A reloadable file contains the suite ID and one result for each question from `Q01` through `Q40`. Order is irrelevant. This excerpt illustrates two rows. Use `node scripts/eval.mjs --output sample.json` for a complete valid file.

```json
{
  "suite": "lamp-house.v1",
  "outputs": [
    {
      "id": "Q01",
      "mode": "answer",
      "text": "A booking can be made up to 45 days before pickup.",
      "citations": ["BK-01"],
      "latencyMs": 87
    },
    {
      "id": "Q31",
      "mode": "abstain",
      "text": "",
      "citations": [],
      "latencyMs": 93
    }
  ]
}
```

- Text is a string of up to 3,000 UTF-16 code units. Citations are up to eight unique strings of 1–42 ASCII letters, digits, hyphens or underscores. An invented but well-formed ID is graded as an unknown source.
- Latency is optional, numeric, finite and between 0 and 3,600,000 milliseconds inclusive. The browser limits imports to 1,000,000 bytes.
- The validator rejects missing, duplicate and unknown questions. It discards extra attributes, including proposed scores, traces and reference labels. The evaluator restores canonical order.
- A predictions file is replayable. A full report retains both sides of the comparison, settings, release policy, scores and reasons for audit. It is intentionally a different shape.

## Grading and release policy

Known questions must cite exactly the expected article and quote its entire body. Text comparison normalizes Unicode to NFC and collapses whitespace. Punctuation and numbers matter. Unknowns must abstain with no non-whitespace text or citations.

| Measure | Denominator | Interpretation |
| --- | --- | --- |
| Pass rate | All cases | Complete successes, including correct refusals |
| Resolution | Known questions | Correct source and quotation |
| Refusal | Uncovered questions | Clean abstentions |
| Source precision | Answers issued | A single, correct reference |
| Exact evidence | Answers issued | Text equals the one cited article, regardless of relevance |
| Top three | Known questions with a complete built-in run | Expected article appears in the three retained hits |

A missing denominator is reported as unavailable. Imported outputs have no trusted retrieval trace. P95 uses the nearest rank, the 38th sorted duration for 40 measurements. Incomplete timings leave p95 unavailable and fail any configured latency check.

The default gate checks the pass-rate floor, every baseline pass, the uncovered slice and the absence of unsupported replies. The unsupported count includes answers to uncovered questions, invalid or mismatched quotations and unclean abstentions. An exact quotation from an irrelevant real source can fail the case while avoiding that count. The paired and aggregate checks cover different risks. A gate can still miss a new kind of error in a case that already failed the baseline.

## Optional model recording

The local adapter requests one structured JSON reply at a time from `http://127.0.0.1:11434/api/chat`. It sends a task instruction, a question, and up to three ranked policy excerpts with IDs. It excludes expected answers. The model chooses whether to respond. A quoted answer must satisfy the same strict grading rule as a built-in result.

Latency includes the request and response on the local machine, with a 90-second deadline per question. Failed requests, truncated results and malformed objects stop collection before the next call. The file is written only after a complete valid batch. Use a locally installed model and check your own server configuration. The loopback restriction governs the client connection and cannot control a server's internal routing.

## Limits

This fixture is small, synthetic and visible during development. Hand-written aliases can overfit the examples. The evaluator does not measure the usefulness of a natural-language explanation, infer entailment, adjudicate multiple acceptable articles or estimate production performance. For an operational pilot, keep a separately labeled holdout and review failures by intent, severity and customer impact.
