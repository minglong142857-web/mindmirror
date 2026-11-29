# Evaluation harness

This directory is part of the technical core, not the demo UI. It measures whether predictions are accurate, calibrated, evidence-linked, corrected, and appropriately abstained.

## Public artifacts vs local raw output

Committed public artifacts:

- frozen input fixtures: `evals/fixtures/`;
- frozen provider-contract inputs: `evals/benchmarks/`;
- frozen summaries/baselines: `evals/baselines/`;
- interpretation reports: `docs/reports/`.

Local raw experiment output is written to `evals/results/` and is intentionally gitignored because it can contain provider telemetry, generated statements, database ids, or other local details. Reports may cite raw paths for provenance; those paths are reproducibility references, not public artifacts. Use the commands below to regenerate equivalent raw output locally, and use the committed baselines for public comparison.

## Deterministic local checks

Use a scratch SQLite database so experiments do not mix with a workbench database:

```sh
npm ci
cp -n .env.example .env
export DATABASE_URL=file:./prisma/eval.db
npm run db:setup
npm run eval:prediction
npm run verify:technical
npx playwright install chromium
npm run test:e2e
```

`eval:prediction` reads `evals/fixtures/prediction-quality.fixture.json` by default. A custom observations file can be supplied:

```sh
npm run eval:prediction -- path/to/observations.json
```

Core metrics include accuracy, mean confidence, Brier score, bounded-bin expected calibration error, correction rate, evidence coverage, mean evidence count, and risk-coverage points. Metrics are separated by provenance (`real`, `seed`, `mock`, `synthetic`, or custom labels).

## Deterministic service-loop example

The fastest no-key smoke test is:

```sh
npm ci
npm run --silent example:core-loop
```

It creates a temporary SQLite database, applies migrations, ingests one frozen synthetic evidence statement, creates a blind prediction, reveals the answer, writes a correction/counter-evidence record, and runs a second prediction. The stdout JSON includes citations, confidence caps, abstention decisions, correction ids, and final evidence links. To save it:

```sh
npm run --silent example:core-loop -- --out=/tmp/mindmirror-core-loop-audit.json
```

This uses `evals/fixtures/simulated-personas.fixture.json` plus a deterministic fixture provider. It verifies service-loop mechanics only; it is not a model-quality benchmark and uses synthetic data only.

## Provider contract check

`verify:responses` is safe by default and does not call the provider:

```sh
npm run verify:responses
```

Inputs are frozen in `evals/benchmarks/synthetic-provider-contract.v1.json`. To test a configured Responses provider such as sol:

```sh
npm run verify:responses -- --live --all --repeat=3
```

Required `.env` values:

```dotenv
RESPONSES_BASE_URL=https://api.openai.com/v1
RESPONSES_MODEL=gpt-6.2-sol
RESPONSES_EFFORT=high
RESPONSES_API_KEY=your-key
```

The live check validates schema output, records latency/token usage, and writes a local report under `evals/results/`.

## Simulated-user validation

The main simulated-user harness is:

```sh
npm run experiment:simulated-user
```

By default it reads `evals/fixtures/simulated-personas.fixture.json`. Frozen statements make repeated engine comparisons use identical input. To use the harder implicit personas:

```sh
SIM_PERSONA_FIXTURE=evals/fixtures/simulated-personas-hard.fixture.json npm run experiment:simulated-user
```

Select the engine under test:

```sh
# OpenAI-compatible Chat Completions engine, e.g. a Qwen-compatible endpoint
SIM_ENGINE_PROVIDER=chat npm run experiment:simulated-user

# OpenAI-compatible Responses engine, e.g. sol
SIM_ENGINE_PROVIDER=responses npm run experiment:simulated-user
```

For the Chat Completions engine configure:

```dotenv
OPENAI_BASE_URL=https://dashscope.aliyuncs.com/compatible-mode/v1
OPENAI_MODEL=qwen-plus
OPENAI_API_KEY=your-key
```

For the Responses engine configure `RESPONSES_*` as shown above. The user simulator role uses the Responses provider when generation is needed; frozen fixtures avoid regenerating persona statements.

To aggregate several local raw runs:

```sh
npm run summarize:simulated-user -- evals/results/simulated-user-validation-*.json
```

Metric semantics:

- `accuracy`: correct released predictions / all decisions; abstention counts as failure to answer;
- `selectiveAccuracy`: correct released predictions / released predictions only;
- `groundedAccuracy`: correct released predictions with valid cognitive-item citations / all decisions;
- `coverage`: released predictions / all decisions;
- `abstentionRate`: abstained predictions / all decisions.

## Learning-curve real-API benchmark

`learning-curve-v1` is the larger synthetic “does it learn as dialogue accumulates?” benchmark. It freezes 8 fictional personas, 96 dialogue turns, and 48 persona-question instances. Public model inputs and scorer answers are split across:

- `evals/fixtures/learning-curve-public.fixture.json`;
- `evals/fixtures/learning-curve-scoring.fixture.json`.

Protocol details are frozen in `evals/protocols/learning-curve-v1.md`. A full real-API run requires the user's own OpenAI-compatible credentials and may consume provider quota:

```sh
npm run benchmark:learning-curve -- --personas=8 --questions=6 --workers=2
```

Recomputing an already committed score report does not call any API:

```sh
npm run score:learning-curve evals/baselines/learning-curve-qwen-2026-11-28.json /tmp/learning-curve-rescore.json
# v2-hard rescores need an explicit scoring fixture:
# npm run score:learning-curve -- report.json /tmp/rescore.json --scoring=evals/fixtures/learning-curve-v2-hard-scoring.fixture.json
npm run render:learning-curve /tmp/learning-curve-rescore.json docs/reports/learning-curve-qwen-2026-11-28.md
npm run audit:learning-curve evals/baselines/learning-curve-qwen-rows-2026-11-28.jsonl
```

The committed report, when present, is real API measurements on synthetic data. It is distinct from offline Mock/CLI demonstrations and from real-user validation.

### Consolidation ablation control

Canonical cross-round memory consolidation is enabled by default. For counterfactual ablation only, it can be disabled without changing fixtures, scoring, extraction, or baseline arms:

```sh
npm run benchmark:learning-curve -- --personas=8 --questions=6 --workers=2 --consolidation=off
```

Equivalently set `MINDMIRROR_CONSOLIDATION_ENABLED=0`. Reports record `experimentalControls.memoryConsolidation.enabled`; the default is `on` and should be used for normal benchmark runs.

### v2-hard extension draft

`learning-curve-v2-hard` is a separate harder extension drafted after v1 reached ceiling. It does not modify v1. It uses 4 synthetic personas, 48 dialogue turns, and 32 questions covering compound exceptions, exception precedence, late reversals, interference controls, sparse boundaries, overcorrection controls, and reversal pairs. See `evals/protocols/learning-curve-v2-hard.md`. Explicit paths are required:

```sh
npm run benchmark:learning-curve -- \
  --fixture=evals/fixtures/learning-curve-v2-hard-public.fixture.json \
  --scoring=evals/fixtures/learning-curve-v2-hard-scoring.fixture.json \
  --personas=4 --questions=8 --workers=2
```

M13 validates fixture consistency offline. A correct `qwen3.8-flash` provider smoke is still pending because the M13 ablation was externally interrupted before the required consolidation-off prerequisite completed; v2-hard is not yet a characterized pass/fail endpoint.

## Rule-first paired comparison

Initial debug fixture:

```sh
RULE_PAIR_FIXTURE=evals/fixtures/rule-conflict-pairs.fixture.json npm run experiment:rule-first
```

Unseen generalization fixture plus only the old Expert regression:

```sh
RULE_PAIR_FIXTURE=evals/fixtures/rule-conflict-generalization.fixture.json \
RULE_REGRESSION_EXPERT_ONLY=1 \
npm run experiment:rule-first
```

By default the script runs both experiment engines, `qwen` and `sol`. Select either or both with:

```sh
RULE_ENGINES=qwen npm run experiment:rule-first
RULE_ENGINES=sol npm run experiment:rule-first
RULE_ENGINES=qwen,sol npm run experiment:rule-first
```

These are experiment labels, not hard-coded remote models:

- `qwen` uses `OPENAI_*` Chat Completions configuration;
- `sol` uses `RESPONSES_*` Responses configuration.

Within each pair, scenario and options are fixed while only the applicable user-rule evidence reverses. The script reports paired both-correct rate, coverage, released errors, per-row citations, rule-first rule identification, and oracle diagnostics for remaining rule-first errors.

## Key frozen comparisons

Public baseline files currently committed:

- `evals/baselines/learning-curve-qwen-consolidation-on-first4-partial-2026-11-29.json` — post-hoc M13 first-four-persona enabled rescue diagnostic, not a full ablation;
- `evals/baselines/simulated-user-repeat-summary-2026-11-28.json` — three repeated fixed-fixture simulated-user comparisons before rule-first became default;
- `evals/baselines/selective-abstention-validation-2026-11-28.json` — first selective-abstention validation;
- `evals/baselines/hard-persona-provider-comparison-2026-11-28.json` — hard implicit persona comparison and citation failure;
- `evals/baselines/prediction-citation-diagnosis-2026-11-28.json` — controlled upstream diagnosis of citation-key confusion;
- `evals/baselines/prediction-citation-input-ablation-2026-11-28.json` — three-round legacy vs `item-only` citation-input ablation;
- `evals/baselines/rule-first-decision-experiment-2026-11-28.json` — initial controlled rule-first adoption experiment;
- `evals/baselines/rule-first-generalization-2026-11-28.json` — unseen paired generalization validation with Expert regression.

Interpretation reports are in `docs/reports/`.

## Observation format

```json
[
  {
    "id": "example-1",
    "predictedChoice": "A",
    "actualChoice": "A",
    "confidence": 0.7,
    "provenance": "real",
    "evidenceIds": ["evidence-id"],
    "corrected": false
  }
]
```

The harness intentionally does not treat “sounds plausible” as success. A prediction is useful only when it was stored before the answer, can be compared with the answer, and can be grouped separately from seed/mock data.

## Cost and privacy warning

Live provider commands can incur cost and send low/medium-sensitivity input to the configured endpoint. Do not commit `.env`, API keys, SQLite databases, real personal evidence, or anything under `evals/results/`.
