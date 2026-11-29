# Learning-curve benchmark v2-hard protocol

Status: draft harder extension introduced in M13. It is a separate fixture family; it does not modify, replace, or retrospectively invalidate frozen `learning-curve-v1`.

## Purpose

v1 reached a measurement ceiling for qwen3.8-flash in M12/M13: both raw-chat and MindMirror arms could answer all 48 round-12 questions correctly in some runs. v2-hard is designed to regain measurement headroom by stressing general memory-integration phenomena rather than surface wording:

- compound exception activation: all required conditions versus only a subset, with components distributed across dialogue rounds rather than restated as one self-contained rule;
- exception precedence: a higher-priority safety boundary overrides deadline/breadth pressure;
- late-reversal transfer: later corrections must supersede an early opposite anecdote;
- interference control: unrelated communication habits must not alter the behavioral rule;
- sparse-trigger boundary: partial affirmative evidence still supports the primary best-match when no exception is present;
- overcorrection control: corrections and exceptions must not swallow the primary rule;
- reversal pairs: paired personas require opposite answers on the same scenario.

This is a synthetic measurement probe, not a claim that real users express rules in exactly this way.

## Dataset

- 4 synthetic personas in two reversal pairs.
- 12 natural-language dialogue turns per persona (48 total).
- 8 unseen decision questions per persona (32 persona-question instances per arm per stage).
- Public input fixture: `evals/fixtures/learning-curve-v2-hard-public.fixture.json`.
- Scoring fixture: `evals/fixtures/learning-curve-v2-hard-scoring.fixture.json`.
- Expected choices/reasons are never included in prediction inputs.

Question types:

1. `reversal`;
2. `compound-exception-full`;
3. `compound-exception-partial`;
4. `exception-precedence`;
5. `interference-control`;
6. `late-reversal-transfer`;
7. `boundary-sparse-trigger`;
8. `overcorrection-control`.

## Arms, sealing, and scoring

Scenario descriptions are closed-world with respect to exception/safety conditions: an unstated exception condition is absent for scoring purposes, while surface domain details may vary. This is part of the measurement construct because the system must not invent unstated exceptions.

The arms, sealing order, and metrics intentionally inherit `learning-curve-v1`: scenario-only A, raw-chat B, and MindMirror C at rounds 0/3/6/12; predictions are appended before scoring; correctness and reason hits are recomputed from the scoring fixture.

The runner defaults remain v1. To run v2-hard, explicitly pass both fixture paths:

```sh
npm run benchmark:learning-curve -- \
  --fixture=evals/fixtures/learning-curve-v2-hard-public.fixture.json \
  --scoring=evals/fixtures/learning-curve-v2-hard-scoring.fixture.json \
  --personas=4 --questions=8 --workers=2
```

A full real-provider run consumes provider quota. M13 validates fixture consistency offline; the correct `qwen3.8-flash` smoke remains pending because the prerequisite consolidation-off ablation did not complete. v2-hard is not characterized and must not be used as a pass/fail endpoint yet.

## Interpretation cautions

- With only 32 questions per arm per stage, binomial noise is larger than in v1.
- If raw-chat B also reaches ceiling, the fixture is still not hard enough for measuring C−B differences.
- If both arms collapse, the fixture may be ambiguous or measure prompt comprehension rather than memory consolidation.
- The canonical-rule schema may not explicitly represent arbitrary exception priority; v2-hard failures should be decomposed before changing the mechanism.
