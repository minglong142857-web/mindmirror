# Milestone 1 implementation: human trial runner smoke

Implemented `scripts/human-trial.ts` and `npm run human-trial`.

Current capabilities:

- input JSON contains participant id, interview entries, initial/transfer/control scenarios;
- each scenario requires `sourceEvidenceIndexes`, `constructionNote`, and `difficultyType`;
- interview entries are ingested through the existing `submitInterview` service;
- A/B/D predictions are direct paired calls; C uses existing `prepareDecision` / evidence-chain service;
- all initial predictions are persisted before the answer;
- seal manifest is written to `evals/results/human-trial-seal-*.json` with SHA256;
- user answer and structured correction fields are collected;
- correction is ingested as new evidence;
- smoke fixture verifies sealing and traceability.

Smoke output:

```json
{
  "predictionSealedBeforeAnswer": true,
  "traceFieldsPresent": true,
  "choiceCorrect": true,
  "reasonScore": 0.111111
}
```

Known gap: transfer/control execution is not implemented yet; this is milestone 2.
