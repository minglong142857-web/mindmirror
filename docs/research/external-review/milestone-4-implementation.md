# Milestone 4 implementation: real API correction-transfer probe

Added `human-trial-correction-transfer` synthetic fixture. It intentionally hides a personal stakeholder exception from the initial interview so the first prediction is expected to be wrong; the user correction then introduces that exception. Two transfer scenarios test semantic generalization, and one hackathon control tests over-correction.

Real API run: Qwen3.5-35B-A3B, full A/B/D/C arms.

Usage:

```json
{"calls":22,"inputTokens":10166,"outputTokens":3406,"totalTokens":13572,"latencyMs":54670}
```

Integrity checks all passed:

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

Key outcome:

1. Initial: B/D/C all chose broad integration demo and were wrong because the stakeholder exception was intentionally absent from the initial interview.
2. Correction: the user supplied the hidden exception: compliance-minded institutional stakeholders require verified evidence first.
3. Counterfactual: pre-correction C prediction for transfer1 was broad pilot; post-correction C prediction changed to small verified OCR benchmark. `counterfactualChanged=true`.
4. Transfer: B/D/C both transfer questions correctly chose small verified benchmarks.
5. Control: B/D/C all over-corrected and incorrectly chose the small verified tracing benchmark for hackathon builders. C's rationale explicitly over-applied the institutional-stakeholder exception despite the different trigger.

Interpretation:

- This is the first real API end-to-end demonstration that correction input can causally change later predictions in the sealed human-trial harness.
- It does **not** show unique MindMirror benefit: B, C, and D behaved identically because all received the same explicit correction.
- It exposes the next central failure mode: trigger-boundary control. The system can transfer a correction semantically, but currently also over-applies it when the trigger does not match.
- The initial wrong answer is by design and should not be interpreted as ordinary prediction failure; the hidden exception was unknowable before correction.

Local artifacts:

- report: `evals/results/human-trial-report-1795877416688.json`
- score artifact regenerated locally with `npm run score:human-trials`

## Follow-up trigger-boundary prompt experiment

A stricter rule-first prompt was tested locally. It explicitly said that a rule does not apply merely because present in context and that narrow exceptions apply only when their trigger is explicitly satisfied. The real API rerun still over-corrected the hackathon control: the model hallucinated an “implied” compliance-stakeholder context and chose the verified benchmark. Because the prompt change did not improve the target failure, it was not adopted.

This negative result sharpens the next milestone: trigger matching cannot be left to a free-text instruction alone. It likely needs structured trigger-match evidence, explicit negative-trigger fields, or an abstain/fallback path when the trigger match is uncertain.
