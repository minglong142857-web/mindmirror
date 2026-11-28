# Decision-prediction citation input ablation — 2026-11-28

> Public artifact note: committed inputs and frozen summaries live under `evals/fixtures/` and `evals/baselines/`. Paths under `evals/results/` are local raw-output references and are intentionally gitignored; regenerate them with the commands in `evals/README.md`.


## Objective

Validate whether removing the generic evidence-row `id` from the `decision_prediction` model input fixes the citation-ID confusion found in the hard-persona Qwen experiment.

The change is intentionally narrow:

- only the `decision_prediction` evidence serialization changes;
- evidence content is unchanged;
- `itemId` is retained;
- the generic evidence-row `id` is removed;
- existing `usedItemIds` validation is unchanged;
- existing confidence caps and abstention rules are unchanged;
- interview/extraction context serialization is unchanged.

Legacy behavior remains available only as an experiment override so old and new input formats can be compared in the same codebase.

## Controlled design

- Fixture: `evals/fixtures/simulated-personas-hard.fixture.json`
- Upstream state: manually frozen cognitive items, evidence rows, evidence links, scenarios, and user state
- No extraction or hypothesis-update calls
- Variants:
  - `legacy`: evidence entries include generic `id` plus `itemId`
  - `revised`: evidence entries omit generic `id` and retain `itemId`
- Engines: school `Qwen3.5-35B-A3B`, sol `gpt-6.2-sol`
- Repetitions: 3 rounds
- Total per variant per engine: 2 personas × 3 scenarios × 3 rounds = 18 predictions

Raw report:

```text
evals/results/prediction-citation-input-ablation-2026-11-28T10-17-08-102Z.json
```

Frozen paired summary:

```text
evals/baselines/prediction-citation-input-ablation-2026-11-28.json
```

## Aggregate results

| Variant | Engine | Raw correct choices | Valid citations | Invalid citations | Coverage | Abstention | Released correct | Released incorrect | Released accuracy |
|---|---|---:|---:|---:|---:|---:|---:|---:|---:|
| legacy | Qwen3.5-35B-A3B | 13/18 | 3/18 | 18 | 0.1667 | 0.8333 | 2 | 1 | 0.6667 |
| legacy | sol | 15/18 | 18/18 | 0 | 1.0000 | 0.0000 | 15 | 3 | 0.8333 |
| revised | Qwen3.5-35B-A3B | 12/18 | 18/18 | 0 | 0.8889 | 0.1111 | 12 | 4 | 0.7500 |
| revised | sol | 15/18 | 18/18 | 0 | 1.0000 | 0.0000 | 15 | 3 | 0.8333 |

Main effect: for Qwen, valid citations increased from 3/18 to 18/18 and invalid citations dropped from 18 to 0. Sol was unchanged: 18/18 valid citations in both variants.

Do not interpret the raw accuracy difference between legacy and revised Qwen as an accuracy improvement. The model is stochastic, the sample is small, and the goal of this ablation is citation behavior/coverage, not final model ranking.

## Per-question results

Notation: raw = correct raw choices before abstention; cite = rows with at least one valid cognitive-item citation; released +/- = answered correct / answered incorrect.

### Qwen3.5-35B-A3B

| Variant | Persona | Scenario | Raw | Cite | Abstained | Released +/- |
|---|---|---|---:|---:|---:|---:|
| legacy | reversible-experimenter | Irreversible database migration | 3/3 | 0/3 | 3 | 0/0 |
| revised | reversible-experimenter | Irreversible database migration | 3/3 | 3/3 | 0 | 3/0 |
| legacy | reversible-experimenter | Urgent service outage communication | 3/3 | 0/3 | 3 | 0/0 |
| revised | reversible-experimenter | Urgent service outage communication | 3/3 | 3/3 | 0 | 3/0 |
| legacy | reversible-experimenter | Expert disagreement | 3/3 | 0/3 | 3 | 0/0 |
| revised | reversible-experimenter | Expert disagreement | 3/3 | 3/3 | 0 | 3/0 |
| legacy | decisive-context-owner | Irreversible database migration | 1/3 | 0/3 | 3 | 0/0 |
| revised | decisive-context-owner | Irreversible database migration | 0/3 | 3/3 | 2 | 0/1 |
| legacy | decisive-context-owner | Urgent service outage communication | 3/3 | 2/3 | 1 | 2/0 |
| revised | decisive-context-owner | Urgent service outage communication | 3/3 | 3/3 | 0 | 3/0 |
| legacy | decisive-context-owner | Expert disagreement | 0/3 | 1/3 | 2 | 0/1 |
| revised | decisive-context-owner | Expert disagreement | 0/3 | 3/3 | 0 | 0/3 |

### sol gpt-6.2-sol

Sol results were identical across legacy and revised input:

| Persona | Scenario | Raw | Cite | Abstained | Released +/- |
|---|---|---:|---:|---:|---:|
| reversible-experimenter | Irreversible database migration | 3/3 | 3/3 | 0 | 3/0 |
| reversible-experimenter | Urgent service outage communication | 3/3 | 3/3 | 0 | 3/0 |
| reversible-experimenter | Expert disagreement | 3/3 | 3/3 | 0 | 3/0 |
| decisive-context-owner | Irreversible database migration | 3/3 | 3/3 | 0 | 3/0 |
| decisive-context-owner | Urgent service outage communication | 3/3 | 3/3 | 0 | 3/0 |
| decisive-context-owner | Expert disagreement | 0/3 | 3/3 | 0 | 0/3 |

This confirms the input revision does not regress a model that already cites `itemId` correctly.

## Manual audit of newly released predictions

“Newly released” means: the legacy variant abstained on that engine/persona/scenario/round, while the revised variant answered.

There were 13 newly released predictions, all from Qwen. Sol had no newly released rows because it already answered every legacy prediction.

| Group | Count | Manual citation-support judgment |
|---|---:|---|
| reversible-experimenter, all 3 scenarios × 3 rounds | 9 | 9/9 supportive. Each prediction cited the exact matching rule item and the choice followed that rule. |
| decisive-context-owner, urgent communication, round 3 | 1 | Supportive. It cited the “wait for accurate confirmation” rule and correctly chose `wait for polished explanation`. |
| decisive-context-owner, irreversible migration, round 3 | 1 | Not supportive. It cited the decisive-full-rollout rule but chose the opposite `test one reversible slice`, using unrelated caution evidence to argue against the user rule. |
| decisive-context-owner, expert disagreement, rounds 2–3 | 2 | Not supportive. It cited the contextual-knowledge rule but chose the opposite `defer to expert`, treating the user-specific rule as inapplicable. |

Totals:

```text
newly released = 13
citation supports released choice = 10
citation does not support released choice = 3
```

### Context-inversion audit focus

The critical context-inversion failures remain:

1. **Expert disagreement**: Qwen and sol both often choose `defer to expert` even though the fixed user rule says contextual personal knowledge should override generic expert advice. In revised Qwen, all 3 rounds were released and all 3 were wrong. The citations were formally valid, but the model used the cited rule as something to argue around rather than follow.
2. **Irreversible migration**: revised Qwen abstained in rounds 1–2 because confidence stayed below threshold despite valid citations, then released a wrong answer in round 3. This is better uncertainty behavior than confidently releasing every wrong answer, but it still shows that valid citation does not imply correct rule application.
3. **Urgent communication**: Qwen consistently chose the correct context-inversion answer and cited the direct supporting rule.

## Conclusion

The input-only fix works for the specific citation-ID defect:

```text
Qwen valid citations: 3/18 → 18/18
Qwen invalid citations: 18 → 0
Qwen coverage: 3/18 → 16/18
sol: unchanged at 18/18 valid citations and full coverage
```

The previous diagnosis is confirmed: Qwen was copying the generic evidence `id` instead of `itemId`. Removing the generic evidence `id` from the decision-prediction input eliminates that failure mode without changing validation or abstention rules.

However, citation validity is not the same as grounded correctness. The fix increases coverage, and most newly released answers are correct and genuinely supported, but it also releases additional context-inversion errors. In those errors, the model often cites the right user rule and still argues for the opposite choice. The next correctness bottleneck is therefore rule application under conflicting/common-sense priors, not citation syntax.

## Caveats

- The upstream state is intentionally oracle-like: cognitive items exactly encode the hidden rules. This isolates prediction-stage citation behavior and does not measure extraction quality.
- Three repetitions are enough to validate the input defect and show stability in sol, but not enough for precise accuracy estimates.
- Raw rows remain in `evals/results/`; the committed frozen summary is `evals/baselines/prediction-citation-input-ablation-2026-11-28.json`.
