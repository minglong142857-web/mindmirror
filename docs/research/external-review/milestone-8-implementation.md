# Milestone 8 implementation: core claim validation with arm decomposition

Implemented independent-review M8 guidance: abstain-counts-as-pass control scoring, hard zero wrong-release criterion, transfer3/control2 fixtures, repeat>=10, B_v0/B_v1/C three-arm decomposition.

## New fixtures

- `evals/fixtures/human-trial-correction-transfer-m8.fixture.json` — 6 scenarios: initial (compliance-minded enterprise procurement, correction-eliciting), transfer1 (regulated healthcare OCR), transfer2 (security-conscious financial buyer), transfer3 (municipal water utility — multi-hop, <10% vocab overlap with correction, surface trap), control1 (hackathon builders), control2 (open-source community contributors whose interview entry contains an explicit contradictory preference for broad demos).
- Interview entries: broad-demo preference for unfamiliar technical work; known-incident act-immediately; open-source-community broad-demo exception.

## Harness changes

- Multi-transfer/multi-control loops; B0 arm using legacy prompt purpose `decision_prediction_rule_first_legacy` (pre-M7 prompt, no verifier machinery); arm order A,B0,B,D,C.
- **Critical measurement-infrastructure fix**: the scripted correction is now injected unconditionally after the initial trial (`key==='initial'`), and never after transfer/control trials. Previously feeding depended on C being wrong per-trial, which (a) dropped the treatment entirely in ~half of runs when C fluked correct on initial, and (b) contaminated transfer3/control measurements by feeding transfer2 corrections mid-experiment.
- `isStakeholderExceptionRule` matches only applicableRule text, not triggerConditions (negated phrasing caused control2 guard misfires).

## Pilot-batch findings (repeat=12, pre-fix, diagnostic value only)

The pre-fix batch exposed the injection confound: runs split into correction-fed (3/7) vs never-fed (4/7) by C's initial-trial luck. Stratified analysis:

| subset | C transfer correct+released | C control wrong+released |
|--------|------------------------------|--------------------------|
| correction-fed | 6/9 (transfer1/2: 6/6; transfer3: 0/3 correct+released but 3/3 correct+abstained) | 0/6 |
| never-fed | 0/12 (mostly correct+abstained — system knows it does not know) | 0/8 |

- Seal integrity independently re-verified: 90/90 seal files hash-valid.
- Isolation test of extraction step: 10/10 reps extract the compliance-exception hypothesis ranked first — extraction itself is reliable; the observed variance was entirely the injection confound.

## Fixed-batch validation (repeat=12, post-fix)

PENDING — fill after batch completes.

## Structural finding: multi-hop verification tension

transfer3 (multi-hop) exhibits a consistent pattern across all correction-fed runs: the correction transfers (C's choice is correct), the generator produces a valid multi-hop inference chain at `strong_inference` tier, but the adversarial verifier judges `insufficient_evidence` because the scenario contains no verbatim compliance evidence — by design of the multi-hop fixture. Fusion then blocks release; the outcome is correct+abstained rather than correct+released. The verifier's verbatim-grounding requirement is structurally incompatible with multi-hop transfer. Open question for opus: accept correct+abstain as the honest capability ceiling for multi-hop, or extend verification to evaluate inference-chain validity with calibrated confidence penalties.
