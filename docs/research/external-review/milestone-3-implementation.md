# Milestone 3 implementation: stronger baseline scoring and real API smoke

Implemented while external opus review was unavailable.

## Added

- `scripts/score-human-trials.ts` and `npm run score:human-trials`.
- Wilson 95% intervals for correct-given-released, wrong-given-released, and abstention rates.
- Per-arm and per-question-type breakdowns for A/B/C/D.
- Anti-fraud aggregation across reports: seal-before-answer, post-answer hash integrity, trace fields, correction context, counterfactual presence.
- Explicit small-sample warning: Wilson intervals are descriptive, not population proof.
- Citation presence metrics and evidence-linked C row payloads for future runs.
- Human-trial protocol and first-user guide updated for A/B/D/C and the interactive runner.
- Counterintuitive synthetic fixture where the personal rule reverses the common cautious default and includes a safety/data-loss exception.

## Real API smoke result

Model: Qwen3.5-35B-A3B. Input: counterintuitive synthetic fixture. Full A/B/D/C run.

Usage:

```json
{
  "calls": 21,
  "inputTokens": 8707,
  "outputTokens": 2914,
  "totalTokens": 11621,
  "latencyMs": 51555
}
```

Integrity checks:

```json
{
  "questionTypeCoverage": true,
  "predictionSealedBeforeAnswer": true,
  "sealIntegrityPostAnswer": true,
  "traceFieldsPresent": true,
  "correctionStoredSeparatelyFromSeal": true
}
```

Outcome:

- A: 4/4 abstained, no released answers.
- B: 4/4 released correct.
- C: 4/4 released correct.
- D: 4/4 released correct.
- Control: all released arms chose the safety/data-loss exception correctly.
- Correction loop did not activate because no released prediction was wrong.

Interpretation: this validates the pipeline under real API calls, but does **not** validate correction migration or show C superiority. Even the counterintuitive fixture is too explicit and too easy: B, C, and D all reach ceiling because the rule is stated directly in the interview. This is a fixture-design limitation, not evidence of digital-twin efficacy.

## Remaining blockers

- External independent-review review could not be performed because the independent-review API key returned `Invalid token`.
- Real user pilot has not started.
- Reason scoring is still lexical overlap; human exact/partial/miss adjudication remains required.
