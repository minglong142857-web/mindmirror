# Milestone 2 implementation: transfer/control and correction loop

Implemented in `scripts/human-trial.ts`:

- two transfer scenarios and one control scenario execute complete flow;
- prediction reveal now happens only after user answer is stored;
- structured correction is collected after reveal, so the user can respond to the actual prediction;
- correction is appended to raw transcript context and ingested through `submitInterview` before later scenarios;
- B/D direct contexts include `priorCorrections`;
- a counterfactual C prediction for transfer1 is captured before correction ingestion and compared with the post-correction transfer1 prediction;
- seal integrity is recomputed after answers;
- control questions with correct predictions are marked `noCorrection`.

Mock smoke result:

```json
{
  "questionTypeCoverage": true,
  "predictionSealedBeforeAnswer": true,
  "sealIntegrityPostAnswer": true,
  "traceFieldsPresent": true,
  "correctionFedIntoContext": true,
  "counterfactualComparisonPresent": true,
  "correctionStoredSeparatelyFromSeal": true
}
```

Smoke correction pattern:

- initial: C wrong, structured correction ingested;
- transfer1: C correct, noCorrection;
- transfer2: C wrong, structured correction ingested;
- control: C correct, noCorrection.
