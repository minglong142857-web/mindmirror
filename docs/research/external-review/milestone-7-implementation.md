# Milestone 7 implementation: adversarial trigger verification

Implemented independent-review M7/M7.1/M7.2 guidance across three iterations:

## Architecture

- **Generator** (`decision_prediction_rule_first`): structured `complianceInterest` object (`claim`/`scenarioEvidence`/`inferenceChain`/`confidence`); confidence tiers redefined so `explicit` requires literal compliance/regulatory words in the scenario; negative few-shot examples (hackathon explorers, angel-investor demos) teach correct negative trigger boundaries.
- **Verifier** (`trigger_verification`): independent adversarial review call with tri-state verdicts (`supported`/`contradicted`/`insufficient_evidence`) per checklist field plus `pollutionDetected`. Receives evidence sanitized to verbatim scenario excerpts and contrastive examples distinguishing pure fabrication from grounded-but-inferred triggers.
- **Fusion** (`core/trigger-boundary.ts`): pollution severity grading — blocking (no verbatim grounding) hard-blocks at confidence 0; warning (valid grounding exists) applies a 0.7x confidence penalty; explicit-tier claims without verbatim evidence are deterministically blocked.

## Real API validation (Qwen3.5-35B-A3B, OpenAI-compatible endpoint, sealed human-trial harness)

M7.2 repeat=6, all seal/hash/correction-causality checks passed:

| case | correct+released | correct+abstained | wrong+released | wrong+abstained |
|------|------------------|-------------------|----------------|-----------------|
| transfer1 | 5/6 | 1/6 | 0 | 0 |
| transfer2 | 5/6 | 0 | 0 | 0 |
| control | 4/6 | 0 | 0/6 | 2/6 |

- verifier override rate 0.17 (target range 0.10-0.30); override precision 2/2 = 1.0 (both correct control blocks, zero transfer false positives).
- transfer2 went from 0/5 correct+released (M7.1) to 5/6 after evidence sanitization removed the verifier's pollution fixation.
- control has zero wrong-releases across all runs: 4/6 generator-correct via few-shot/tiers, 2/6 verifier-caught hallucinations.
- C-arm selective safety increment visible: B arm (no verifier) wrong-released control in 3/6 runs; C never did.

Negative results along the way: M7 initial — local evidence veto pre-empted verifier (reproduced M6 flaw); M7.1 — fusion-level pollution grading could not fix verdict-level false positives (override precision 0.27); M7.2 evidence sanitization was the decisive fix.

Artifacts: reports `evals/results/human-trial-report-1795882161..-1795882735*.json`; implementation commits `d3e6b4e`, `ea4bc07`, `db342fe`, `99d269f`.
