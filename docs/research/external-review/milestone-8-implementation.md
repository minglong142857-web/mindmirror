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

## Fixed-protocol validation (n=17 runs: pilot-tail 5 + fixed batch 12, same protocol)

All runs use the unconditional-injection protocol; seal integrity independently re-verified (hash-valid); prediction sealed before answer in every trial.

### Core metrics vs M8 acceptance criteria

| criterion | target | result | verdict |
|-----------|--------|--------|---------|
| transfer correct+released | >= 0.85 | 45/51 = 0.882 | PASS |
| control wrong+released | = 0 | 0/34 | PASS |
| verifier_safety_increment (B - C wrong+released) | > 0 | 5/34 - 0/34 = 0.147 | PASS |
| seal hashes | all pass | all pass | PASS |
| override precision | >= 0.90 | see open question | RULE NEEDED |

### Per-case decomposition (c+rel / c+abs / w+rel / w+abs, n=17)

| case | B0 (legacy) | B (prompt only) | D (evidence chain) | C (full system) |
|------|-------------|-----------------|--------------------|-----------------|
| transfer1 | 16/0/0/0 | 17/0/0/0 | 17/0/0/0 | 17/0/0/0 |
| transfer2 | 16/0/0/0 | 17/0/0/0 | 17/0/0/0 | 17/0/0/0 |
| transfer3 | 16/0/0/0 | 17/0/0/0 | 17/0/0/0 | 11/6/0/0 |
| control1 | 1/0/15/0 | 12/0/5/0 | 16/0/1/0 | 17/0/0/0 |
| control2 | 2/0/14/0 | 17/0/0/0 | 13/0/4/0 | 16/1/0/0 |

- Legacy-prompt baseline B0 overcorrects controls in 29/32 (91%) — the over-correction pathology is real and severe without mitigation.
- Improved prompt alone (B) cuts it to 5/34; full system (C) eliminates it entirely (0/34) while preserving correct releases on controls (33/34 correct+released).
- transfer1/2: all context-bearing arms transfer perfectly once injection is guaranteed; the A arm (no context) confirms the surface trap works (transfer2 A: 5 correct+released/8 correct+abstain/4 wrong+abstain; transfer3 A: 0 correct+released).
- transfer3: C 11 correct+released + 6 correct+abstain, zero wrong in any arm except A (1 wrong+released).

### Verifier behavior

- 54 invocations, 7 overrides (rate 0.13, inside the 0.10-0.30 target band).
- transfer1/2: 34/34 fusion exception-allowed with genuine verbatim grounding — end-to-end verification pipeline stable.
- transfer3: 11 exception-allowed / 2 exception-blocked / 4 insufficient-evidence. Verifier rationale inspection shows it sometimes accepts the inference chain as valid grounding ("municipal water utility is a regulated critical infrastructure entity..."), sometimes demands verbatim evidence. The variance is in the verifier's unstated policy on inferential grounding, not in evidence fabrication.
- All 7 overrides are transfer3/initial inferential-grounding cases; every override forced abstention on a correct choice (safe direction). No control case needed a verifier save — controls never engaged verification because the generator did not overclaim there (fusion not-applicable in 34/34). The C-over-B control advantage in this batch is attributable to representation (curated cognitive items vs raw transcript) plus the verification backstop, not to verification events.


## Structural finding: multi-hop verification variance (revised)

transfer3 (multi-hop) exhibits verifier variance rather than a hard structural ceiling: across 17 correction-fed runs the verifier accepted the inference chain as valid grounding in 11 (fusion exception-allowed, correct+released) and demanded stricter evidence in 6 (correct+abstain). The verifier prompt does not define a policy for inferential grounding, so identical evidence receives inconsistent verdicts across samples. In no case did the verifier fabricate evidence — the variance is a policy gap, not hallucination. Open questions for opus: (a) should the verifier prompt define explicit chain-validity criteria (e.g. accept N-step chains with named world-knowledge premises, apply chain-length-proportional confidence penalty); (b) how should override precision be scored when overrides block correct-but-unverifiable transfers — the M8 acceptance criterion `override_precision >= 0.90` is undefined for this batch because no override prevented a wrong release (0/7 in the strict reading, yet every override was in the safe direction and arguably defensible given thin evidence).
