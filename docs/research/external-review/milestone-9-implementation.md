# Milestone 9 implementation: inference chain verification

Implemented independent-review M9 guidance: verifier `inferenceChainAssessment` (mode/chainValidity/chainReasoning), fusion chain penalties, transfer4/5 calibration scenarios.

## Implementation

- `core/trigger-boundary.ts`: `InferenceChainAssessment` type; fusion matrix — valid chain + insufficient direct evidence → exception-allowed at 0.8x confidence penalty (composed with warning-pollution 0.7x where applicable); `unsupported_leap`/`invalid` → hard block.
- Verifier prompt: explicit chain-validation policy (each hop traceable to scenario descriptors or common domain knowledge; leaps introducing untraced non-domain facts → unsupported_leap; contradictions → invalid). Output contract extended.
- Fixtures: transfer4 (large public university operations office — two-hop), transfer5 (nonprofit community hospital — three-hop). 6 new fusion unit tests; 120 tests pass total.
- Deviation disclosed: H arm implemented as post-hoc ablation analysis over recorded verifier outputs instead of a live arm, to conserve API budget; verifier outputs contain all fields needed to recompute chain-only fusion.

## Validation (n=15 sealed runs + 1 pilot, Qwen3.5-35B-A3B)

### Acceptance criteria

| criterion | target | result | verdict |
|-----------|--------|--------|---------|
| transfer1/2 correct+released (non-regression) | >= 0.80 | 30/30 = 1.000 | PASS |
| transfer3 correct+released | >= 0.85 | 14/15 = 0.933 | PASS |
| transfer5 correct+released | (informational) | 14/15 = 0.933 | strong |
| transfer4 correct+released | (informational) | 5/15 = 0.333 | MISS |
| transfer all correct+released | >= 0.85 | 63/75 = 0.840 | marginal miss |
| control wrong+released | = 0 | 0/30 | PASS |
| chain hallucination rate | < 0.05 | 0/33 reviewed | PASS |
| verifier override rate | 0.10-0.20 | 0.147 | PASS |
| seal hashes | all pass | 15/15 + independent re-verify | PASS |

### Key findings

1. **Multi-hop capability extension confirmed**: transfer3 rose 0.65 → 0.933 and three-hop transfer5 0.933, with zero control regressions. Chain validation releases valid inferential grounding at graded confidence.
2. **Zero hallucination in released chains**: manual review of all 33 chain-released cases — every chain routes through legitimate domain knowledge (municipal utility → regulated infrastructure; hospital → HIPAA-adjacent regulated entity); no fabricated scenario facts, numbers, certifications, or names.
3. **transfer4 boundary case**: 10/15 blocked as unsupported_leap. Blocked chains route through "government-funded institution" premises; accepted chains route through "public institution" premises. The distinction is defensible but borderline — the SAME government-premise chain was judged valid in one run and unsupported_leap in others, i.e. residual verifier variance on borderline intermediate premises. All 10 blocks were correct+abstain (safe direction, zero wrong outcomes).
4. **Verifier consistency**: transfer1 15/15 direct_evidence mode; transfer2/3/5 consistently inference_chain mode. The residual variance is concentrated on transfer4's university premise framing.
5. B0 legacy arm still overcorrects controls 29/30; B and C both 0/30 in this batch — control safety is now robust across prompt variants.

Artifacts: `evals/results/human-trial-report-1795889*.json` .. `1795891*.json`; implementation commit this-commit.
