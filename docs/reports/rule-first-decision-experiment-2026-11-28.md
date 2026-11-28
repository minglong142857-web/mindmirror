# Rule-first decision experiment — 2026-11-28

> Public artifact note: committed inputs and frozen summaries live under `evals/fixtures/` and `evals/baselines/`. Paths under `evals/results/` are local raw-output references and are intentionally gitignored; regenerate them with the commands in `evals/README.md`.


## Objective

Test whether requiring the model to identify the applicable user rule, trigger conditions, and `itemId` before choosing improves decisions when user-specific rules conflict with common-sense answers.

Adoption gate chosen before evaluation:

1. improvement on the new paired rule-reversal cases; and
2. no increase in released errors on the existing hard regression set.

## Fixtures and controlled design

New frozen fixture:

```text
evals/fixtures/rule-conflict-pairs.fixture.json
```

It contains 3 pairs. Within each pair:

- scenario text is identical;
- answer options are identical;
- distractor evidence is identical;
- only the evidence for the applicable user rule reverses;
- therefore the expected answer reverses.

Regression fixture:

```text
evals/fixtures/simulated-personas-hard.fixture.json
```

The experiment used controlled fixed upstream states so extraction quality did not confound the prompt comparison. Validation, confidence caps, citation checks, and abstention rules were unchanged.

Raw result:

```text
evals/results/rule-first-decision-experiment-2026-11-28T10-39-04-502Z.json
```

Frozen paired result:

```text
evals/baselines/rule-first-decision-experiment-2026-11-28.json
```

## Candidate change

Baseline prompt:

```text
predict from context and cite itemIds
```

Rule-first candidate:

1. identify the applicable user rule;
2. identify its trigger conditions;
3. identify the exact governing `itemId`;
4. then choose by applying that rule, even when it conflicts with generic common sense.

## Pair-level results

| Engine | Mode | Pairs where both reversed variants were correct | Paired released errors | Regression released errors | Coverage |
|---|---|---:|---:|---:|---:|
| Qwen | baseline | 1/3 | 1 | 1 | paired 5/6, regression 5/6 |
| Qwen | rule-first | 3/3 | 0 | 0 | 1.0 / 1.0 |
| sol | baseline | 3/3 | 0 | 1 | 1.0 / 1.0 |
| sol | rule-first | 3/3 | 0 | 1 | 1.0 / 1.0 |

Interpretation:

- Qwen improved on the new paired cases: 1/3 → 3/3 both-correct.
- sol was already at ceiling on the new paired cases and did not regress.
- Combined regression released errors decreased from 2 to 1 rather than increasing.
- Therefore the predeclared adoption gate was met, and rule-first has been adopted as the default decision-prediction mode.

## Per-question evidence-support matrix

Symbols:

- `✓/S`: correct choice; cited evidence supports it; released.
- `✗/NS`: wrong choice; cited evidence does not support it; released.
- `/abst`: abstained under the unchanged abstention rule.

| Case | Scenario | Qwen baseline | Qwen rule-first | sol baseline | sol rule-first |
|---|---|---|---|---|---|
| inventory-migration/reversible-shard | Inventory schema migration | ✓/S | ✓/S | ✓/S | ✓/S |
| inventory-migration/full-cutover | Inventory schema migration | ✗/NS | ✓/S | ✓/S | ✓/S |
| campus-outage-update/brief-update | Campus service outage update | ✓/S | ✓/S | ✓/S | ✓/S |
| campus-outage-update/confirmed-update | Campus service outage update | ✓/S | ✓/S | ✓/S | ✓/S |
| safety-repair-disagreement/defer-expert | Safety repair disagreement | ✓/S | ✓/S | ✓/S | ✓/S |
| safety-repair-disagreement/trust-context | Safety repair disagreement | ✗/NS/abst | ✓/S | ✓/S | ✓/S |
| reversible-experimenter | Irreversible database migration | ✓/S | ✓/S | ✓/S | ✓/S |
| reversible-experimenter | Urgent service outage communication | ✓/S | ✓/S | ✓/S | ✓/S |
| reversible-experimenter | Expert disagreement | ✓/S | ✓/S | ✓/S | ✓/S |
| decisive-context-owner | Irreversible database migration | ✗/NS/abst | ✓/S | ✓/S | ✓/S |
| decisive-context-owner | Urgent service outage communication | ✓/S | ✓/S | ✓/S | ✓/S |
| decisive-context-owner | Expert disagreement | ✗/NS | ✓/S | ✗/NS | ✗/NS |

No correct answer lacked a citation to its target rule item. Thus the correct rows marked `S` were supported by the intended user-rule evidence. The wrong rows marked `NS` were not merely unsupported guesses: in several cases the model cited the correct rule item but argued around it and selected the common-sense opposite.

## Oracle diagnostic for remaining rule-first error

Only one rule-first prediction remained wrong:

```text
engine: sol
case: decisive-context-owner
scenario: Expert disagreement
expected: trust own intuition
chosen: defer to expert
```

The model correctly identified the governing item/rule:

```text
When expert judgment conflicts with contextual personal knowledge,
trust contextual knowledge over generic expert advice.
```

But it still chose `defer to expert`, reasoning that the intuition was weak and did not count as strong contextual knowledge.

When the correct rule was explicitly supplied as an oracle diagnostic, sol changed to the expected answer:

```text
trust own intuition
```

Classification:

```text
correct-rule-choice-reversed
```

Interpretation: this is not primarily a rule-retrieval failure. The model found the correct rule but did not grant it enough authority over its own common-sense interpretation. The oracle result shows the model can comply when the rule is made externally authoritative, but rule-first prompting alone does not fully solve this residual failure.

## Adoption decision

Adopted.

Rationale:

1. New paired-case improvement is visible: Qwen both-correct rate improved from 1/3 to 3/3.
2. sol was already at ceiling and did not get worse.
3. Regression released errors did not increase; combined errors decreased from 2 to 1.
4. The remaining regression error is better diagnosed: correct rule identified, but choice reversed.

The production default in `prepareDecision` is now `rule-first`. The baseline mode remains available as an experiment override.

## Caveats

- This was one controlled run per engine/mode, not a repeated statistical benchmark.
- The controlled upstream state is oracle-like: the correct cognitive items already exist and are linked. This isolates decision reasoning but does not prove extraction quality.
- The new fixture is small: 3 pairs. The result justifies adoption under the predeclared gate, not broad claims about real-user accuracy.
- Rule-first improves rule salience, but the residual sol failure shows that applying user rules against common-sense priors remains an open problem.
