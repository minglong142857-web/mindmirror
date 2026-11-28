# MindMirror technical specification

MindMirror is a local-first research framework for auditable personal cognitive modeling. It is not a psychometric product and must not present generated hypotheses as facts about a person.

## Core loop

1. **Evidence ingestion**: user statements are stored as immutable evidence with source, sensitivity, kind, expiry, and optional conversation/message provenance.
2. **Candidate extraction**: a provider may extract candidate hypotheses, but they remain `hypothesis` objects rather than facts.
3. **Hypothesis update**: existing open items can be supported, disputed, rejected, narrowed, or left unchanged. Updates are linked back to the triggering evidence.
4. **Deduplication**: a conservative lexical guard prevents exact or near duplicate candidate hypotheses from creating parallel items when the model fails to update an existing item.
5. **Active probing**: probes are selected only when expected information gain exceeds cost, sensitivity, and repetition penalties. If no open or candidate hypothesis exists, the probe-design provider call is skipped.
6. **Decision prediction**: before a user answers a scenario, the system persists a prediction, confidence, rationale, validated cognitive item ids, provenance, and model-run audit metadata.
7. **Answer evaluation**: after the user answers, the hidden prediction is revealed and evaluated. Corrections create counter-evidence and update related cognitive items.
8. **Evaluation export**: answered predictions can be exported as observations for accuracy, Brier score, calibration, evidence coverage, correction, and risk-coverage analysis.

## Provider boundary

Providers are interchangeable implementations behind `ModelProvider`.

- `MockModelProvider` is deterministic and intended for tests. It must not be interpreted as real personalization.
- OpenAI-compatible Chat Completions is supported for legacy compatible endpoints.
- OpenAI-compatible Responses API is supported for sol-style endpoints through `RESPONSES_*` or `RESPONSES_*` environment variables.

Structured output is validated with zod. Validation failures are retried once with feedback; provider/network failures are not misclassified as schema failures.

## Context construction and privacy

Model context is a JSON document built from evidence summaries. The default policy:

- excludes high-sensitivity evidence unless explicitly allowed;
- excludes expired evidence and expired/inactive cognitive items;
- preserves evidence ids, cognitive item ids, sensitivity, and support/counter polarity;
- ranks evidence by polarity, uncertainty, sensitivity, and recency;
- applies explicit entry and character budgets (`MINDMIRROR_CONTEXT_MAX_ENTRIES`, default 20; `MINDMIRROR_CONTEXT_MAX_CHARS`, default 6000).

High-sensitivity interview submissions are stored locally without provider inference unless the user explicitly opts into third-party processing.

## Confidence policy

Hypothesis confidence is capped by evidence count, and positive status labels are capped conservatively: `supported` requires at least two evidence links and `confirmed` requires at least four. Decision prediction confidence additionally uses:

1. validation of model-reported `usedItemIds` against actual context items;
2. an evidence-count cap based on linked evidence for those items;
3. online shrinkage toward 0.5 when at least five recent evaluated predictions show overconfidence.

Raw confidence, evidence-capped confidence, final confidence, evidence basis count, and calibration details are stored in `ModelRun.resultMeta`.

## Audit metadata

`ModelRun.resultMeta` is the main local audit record. Depending on purpose it can include:

- candidate/update counts;
- probe decision, score, target item ids, skip reason;
- context selected/dropped counts and estimated characters;
- duplicate hypothesis merge metadata;
- prediction confidence adjustments;
- provider telemetry aggregated across all calls in the workflow: calls, input/output/total tokens, latency, purpose counts, and last-run metadata.

Raw prompts and API keys must not be stored.

## Evaluation commands

```sh
npm run eval:prediction          # fixture or exported observations
npm run export:predictions       # export answered database predictions
npm run verify:responses         # provider contract dry-run
npm run verify:responses -- --live --all --repeat=3
npm run eval:provider-diff       # compare latest benchmark with frozen baseline
npm run verify:decision-loop     # synthetic application-loop dry-run
npm run experiment:correction    # correction-scope dry-run
npm run report:cost              # aggregate token usage from local telemetry
npm run verify:technical         # lint, typecheck, tests, evals, build
```

Live provider commands require user-supplied credentials in `.env` or the process environment. Their synthetic reports are written to gitignored `evals/results/`.

## Simulated-user validation

`npm run experiment:simulated-user` runs a first simulated-user validation harness. A user-simulator model generates first-person evidence from hidden behavioral rules; the engine under test only sees the generated evidence, not the hidden rules. The harness then creates decision scenarios with known expected choices and measures prediction accuracy, confidence, correction creation, item count, and evidence count. `SIM_ENGINE_PROVIDER=chat` selects the OpenAI-compatible school/free endpoint as the engine; the default uses the Responses provider for both simulator and engine.

This is stronger than fixed synthetic fixtures because the engine must infer behavior from naturalistic evidence, but it is still not real-user validation. Reports must inspect statement directness: if simulator statements state the rule too explicitly, high accuracy is evidence of extraction rather than deep modeling.

## Known limits

- No real-user validation has been performed.
- The deduplication guard is lexical and conservative; it is not semantic embedding-based merging.
- Risk-coverage analysis is implemented, but the application does not yet expose a full user-facing abstention workflow.
- The local workbench has no authentication, transport security, or database encryption and must remain bound to loopback.
- Cost estimates are simple token-rate estimates, not invoices.
