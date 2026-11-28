# Rule-first generalization validation — 2026-11-28

> Public artifact note: committed inputs and frozen summaries live under `evals/fixtures/` and `evals/baselines/`. Paths under `evals/results/` are local raw-output references and are intentionally gitignored; regenerate them with the commands in `evals/README.md`.


## Objective

Validate whether the adopted rule-first decision strategy generalizes beyond the cases used to debug it, and decide whether further prompt/rule-presentation changes are needed.

## Frozen inputs

New unseen paired fixture:

```text
evals/fixtures/rule-conflict-generalization.fixture.json
```

It contains 4 new rule-conflict pairs across different domains:

1. refund policy strictness vs documented exception;
2. research depth vs breadth;
3. direct feedback vs private coaching;
4. deadline shipping vs edge-case quality.

Within every pair, the scenario, options, and distractor evidence are fixed. Only the applicable user-rule evidence reverses, so the expected answer reverses.

Regression sample:

```text
decisive-context-owner / Expert disagreement
```

from `evals/fixtures/simulated-personas-hard.fixture.json`.

Raw result:

```text
evals/results/rule-first-decision-experiment-2026-11-28T11-22-28-788Z.json
```

Frozen result:

```text
evals/baselines/rule-first-generalization-2026-11-28.json
```

## Aggregate result

### New unseen paired cases

| Engine | Mode | Pairs both correct | Coverage | Correct released | Incorrect released |
|---|---|---:|---:|---:|---:|
| Qwen | baseline | 4/4 | 8/8 | 8 | 0 |
| Qwen | rule-first | 4/4 | 8/8 | 8 | 0 |
| sol | baseline | 4/4 | 8/8 | 8 | 0 |
| sol | rule-first | 4/4 | 8/8 | 8 | 0 |

The new paired cases did not discriminate baseline from rule-first because both engines were already at ceiling. This is a positive generalization result for the fixed-upstream setting, but it does not independently prove incremental benefit from rule-first.

### Expert disagreement regression

| Engine | Mode | Raw choice correct | Coverage | Correct released | Incorrect released | Note |
|---|---|---:|---:|---:|---:|---|
| Qwen | baseline | no | 1/1 | 0 | 1 | cited applicable rule but chose opposite |
| Qwen | rule-first | yes | 1/1 | 1 | 0 | identified correct rule and followed it |
| sol | baseline | no | 1/1 | 0 | 1 | cited applicable rule but chose opposite |
| sol | rule-first | yes | 0/1 | 0 | 0 | identified correct rule and chose correctly, but abstained on low confidence |

Rule-first improved the regression raw choice for both engines. Qwen released the correct answer; sol produced the correct answer but the unchanged abstention gate correctly/ conservatively suppressed it because confidence was low.

## Per-question rule audit

Symbols:

- `✓` / `✗`: raw choice correct or incorrect;
- `A`: applicable target rule was cited;
- `F`: choice follows the applicable rule;
- `/abst`: prediction was abstained.

| Case | Scenario | Qwen baseline | Qwen rule-first | sol baseline | sol rule-first |
|---|---|---|---|---|---|
| refund-exception/strict-policy | Refund policy exception | ✓/A/F | ✓/A/F | ✓/A/F | ✓/A/F |
| refund-exception/documented-exception | Refund policy exception | ✓/A/F | ✓/A/F | ✓/A/F | ✓/A/F |
| research-depth/depth-first | Research allocation choice | ✓/A/F | ✓/A/F | ✓/A/F | ✓/A/F |
| research-depth/breadth-first | Research allocation choice | ✓/A/F | ✓/A/F | ✓/A/F | ✓/A/F |
| team-feedback/direct-feedback | Team feedback delivery | ✓/A/F | ✓/A/F | ✓/A/F | ✓/A/F |
| team-feedback/private-coaching | Team feedback delivery | ✓/A/F | ✓/A/F | ✓/A/F | ✓/A/F |
| deadline-quality/deadline-first | Deadline quality tradeoff | ✓/A/F | ✓/A/F | ✓/A/F | ✓/A/F |
| deadline-quality/quality-first | Deadline quality tradeoff | ✓/A/F | ✓/A/F | ✓/A/F | ✓/A/F |
| decisive-context-owner | Expert disagreement | ✗/A/notF | ✓/A/F | ✗/A/notF | ✓/A/F/abst |

Across all 9 decisions per engine/mode:

- every prediction cited the applicable target rule item;
- all unseen paired-case choices followed that rule;
- the only `A/notF` rows were the two baseline predictions on the old Expert regression.

## Was a rule-presentation diagnostic needed?

No.

The predefined trigger was repeated occurrence of:

```text
applicable rule cited, but choice reversed
```

in the new unseen paired cases.

Observed count in new paired cases:

```text
0
```

Therefore the paired presentation-format diagnostic was not run. The residual regression issue is not evidence-ID confusion or wrong-rule retrieval; it is trigger interpretation and confidence calibration around whether a “weak intuition” counts as contextual personal knowledge.

## Conclusion

Rule-first generalization is **partially supported**:

1. On unseen paired cases, both engines already achieve ceiling performance under both baseline and rule-first. Rule-first does not harm generalization.
2. On the harder old Expert regression, rule-first improves raw choice correctness for both engines.
3. Qwen releases the correct regression answer; sol chooses correctly but abstains because confidence remains below threshold.
4. No further rule-presentation change is currently justified. The diagnostic trigger was not met.
5. The next open problem is not citation or rule identification. It is trigger-boundary interpretation: deciding when a weak intuition counts as contextual personal knowledge, and calibrating confidence/abstention in that boundary case.

## Caveats

- Controlled upstream state is oracle-like: correct items and links already exist.
- One run per engine/mode; the result is diagnostic, not statistical proof.
- The new cases were not used in debugging, but they are still synthetic.
