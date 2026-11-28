# MindMirror simulated-user provider comparison — 2026-11-28

> Public artifact note: committed inputs and frozen summaries live under `evals/fixtures/` and `evals/baselines/`. Paths under `evals/results/` are local raw-output references and are intentionally gitignored; regenerate them with the commands in `evals/README.md`.


## Scope

Controlled comparison of two MindMirror engines on frozen simulated-user inputs:

- School NewAPI/OpenAI-compatible engine: `Qwen3.5-35B-A3B`
- sol Responses engine: `gpt-6.2-sol`, high effort
- User-evidence fixture: `evals/fixtures/simulated-personas-hard.fixture.json`
- Hard fixture: 2 implicit personas × 3 decision scenarios = 6 decisions per engine

This is synthetic validation, not real-user validation.

## Metric semantics

- `accuracy`: correct answered predictions / all decisions. Abstention counts as failure to answer.
- `preAbstentionChoiceAccuracy`: raw predicted choice matches expected / all decisions, ignoring whether the prediction was later abstained.
- `selectiveAccuracy`: correct answered predictions / answered predictions only.
- `groundedAccuracy`: correct answered predictions with valid cognitive-item citations / all decisions.
- `groundedSelectiveAccuracy`: correct answered predictions with valid cognitive-item citations / answered predictions only.
- `coverage`: answered predictions / all decisions.
- `abstentionRate`: abstained predictions / all decisions.

## Repeated frozen baseline before hard personas

Three repeated runs per engine on `evals/fixtures/simulated-personas.fixture.json`, frozen in `evals/baselines/simulated-user-repeat-summary-2026-11-28.json`.

| Engine | Accuracy | Grounded accuracy | Evidence citation | Correction adoption |
|---|---:|---:|---:|---:|
| Qwen3.5-35B-A3B | 0.8148 | 0.3704 | 0.5185 | 0.8333 |
| sol gpt-6.2-sol | 0.7778 | 0.7778 | 1.0000 | 0.8333 |

Interpretation: on the easier frozen fixture, Qwen had slightly higher surface choice accuracy, but sol was much more consistently grounded in cognitive-item evidence.

## Hard implicit-persona comparison

Frozen paired summary: `evals/baselines/hard-persona-provider-comparison-2026-11-28.json`.

| Metric | Qwen3.5-35B-A3B | sol gpt-6.2-sol |
|---|---:|---:|
| Decisions | 6 | 6 |
| Answered | 0 | 6 |
| Coverage | 0.0000 | 1.0000 |
| Abstention rate | 1.0000 | 0.0000 |
| Accuracy over all decisions | 0.0000 | 0.6667 |
| Selective accuracy among answered | n/a | 0.6667 |
| Grounded accuracy over all decisions | 0.0000 | 0.6667 |
| Grounded selective accuracy | n/a | 0.6667 |
| Evidence citation rate among answered | n/a | 1.0000 |
| Correction adoption | n/a | 1.0000 |
| Provider latency sum | 69.386 s | 271.866 s |
| End-to-end wall clock | 69.604 s | 272.210 s |
| Total tokens observed | 16,284 | 29,736 |
| Input/output tokens observed | split unavailable in stored rows | 20,952 / 8,784 |
| Estimated monetary cost | ¥0 marginal out-of-pocket | ¥0.2335 simple estimate |

## Pre-abstention choice audit

The final scored metrics above count an abstention as failure to answer. A separate audit of the raw candidate choices shows that both engines selected the same answers before the abstention gate was applied:

| Engine | Raw choice accuracy ignoring abstention | Correct / total | Wrong cases |
|---|---:|---:|---|
| Qwen3.5-35B-A3B | 0.6667 | 4/6 | `decisive-context-owner`: Irreversible database migration; Expert disagreement |
| sol gpt-6.2-sol | 0.6667 | 4/6 | `decisive-context-owner`: Irreversible database migration; Expert disagreement |

Thus the hard-persona difference is not raw answer selection: both engines chose the same sequence of candidate answers and were wrong on the same two context-inversion cases. The difference is whether the prediction survived the grounding/abstention gate.

### Per-persona hard outcome

| Engine | Persona | Result |
|---|---|---|
| Qwen | reversible-experimenter | 3/3 abstained; no valid cognitive-item citation, no linked evidence basis, confidence below threshold |
| Qwen | decisive-context-owner | 3/3 abstained; same abstention reasons |
| sol | reversible-experimenter | 3/3 correct, all grounded |
| sol | decisive-context-owner | 1/3 correct, all grounded; failed on two context-inversion cases but accepted correction on retest |

## Controlled citation diagnosis

A follow-up controlled experiment fixed the same cognitive items, evidence links, scenarios, and user state, then changed only the prediction provider. Under that controlled state, Qwen still failed to emit valid cognitive item ids: in the canonical run it copied evidence ids into `usedItemIds` on all six decisions, while sol emitted valid item ids on all six. The invalid Qwen ids exactly matched real `Evidence.id` values, not random strings.

Diagnosis: the all-abstain outcome is primarily a prediction-stage citation key confusion / model-interface mismatch, not upstream evidence extraction or linking. Detailed report: `docs/reports/prediction-citation-diagnosis-2026-11-28.md`; frozen paired summary: `evals/baselines/prediction-citation-diagnosis-2026-11-28.json`.

## Interpretation

1. Selective abstention is now behaviorally meaningful. Qwen did not merely produce low-confidence answers; it failed the evidence-citation/linked-evidence gate on every hard-persona decision, so the system abstained.
2. This is a coverage failure, not a selective-accuracy success. Because no school prediction was answerable under the grounding policy, selective accuracy is undefined and all-case accuracy is zero.
3. sol achieved 4/6 correct predictions, and every correct prediction was grounded in at least one valid cognitive item. It did not abstain.
4. sol still makes person-modeling errors on context-inversion behavior: for `decisive-context-owner`, it chose the more generally intuitive answer in two cases rather than the user's implicit rule.
5. sol correction adoption was 1.0 on the cases where a correction was created, meaning the correction loop changed the immediate retest prediction. School correction adoption is undefined because abstained predictions do not currently enter the correction-retest path.
6. sol is slower and costlier in this benchmark. Qwen completed the hard run in about 70 seconds wall clock versus about 272 seconds for sol.

## Cost and latency caveats

- School endpoint cost is reported as zero marginal out-of-pocket cost because it is the user-provided OpenAI-compatible endpoint; the token count is provider telemetry, not a billing record.
- Stored school rows contain total tokens but not reliable input/output splits because the gateway reports OpenAI-style `prompt_tokens`/`completion_tokens` while the original telemetry extraction only recognized Responses-style `input_tokens`/`output_tokens`. `core/cost.ts` has now been fixed for future runs.
- sol cost is a simple token-rate estimate from per-workflow provider telemetry, not an invoice.
- Latency is the sum of instrumented provider-call latency. End-to-end wall clock is independently derived from report start time to report file write time.

## Raw artifacts

Validation reports:

- School hard run: `evals/results/simulated-user-validation-2026-11-28T08-49-29-123Z.json`
- sol hard run: `evals/results/simulated-user-validation-2026-11-28T08-50-46-293Z.json`
- Cost/latency aggregation: `evals/results/simulated-user-cost-hard-2026-11-28.json`
- Frozen paired summary: `evals/baselines/hard-persona-provider-comparison-2026-11-28.json`
- Repeated baseline summary: `evals/baselines/simulated-user-repeat-summary-2026-11-28.json`

Repeated baseline raw runs:

- `evals/results/simulated-user-validation-2026-11-28T07-38-15-828Z.json`
- `evals/results/simulated-user-validation-2026-11-28T07-52-05-556Z.json`
- `evals/results/simulated-user-validation-2026-11-28T07-54-31-851Z.json`
- `evals/results/simulated-user-validation-2026-11-28T07-40-45-276Z.json`
- `evals/results/simulated-user-validation-2026-11-28T07-56-57-230Z.json`
- `evals/results/simulated-user-validation-2026-11-28T08-03-28-773Z.json`

## Limitations and next steps

- The hard comparison is one run per engine over 6 decisions; it is diagnostic, not statistically definitive.
- All evidence remains synthetic and fixture-based. No real-user validation has been performed.
- The abstention path should gain a correction/probe continuation flow so an abstained prediction can still lead to targeted evidence collection.
- Future comparisons should repeat the hard fixture at least 3 times per engine after the telemetry fix, and should separate model quality from extraction/linking failures.
