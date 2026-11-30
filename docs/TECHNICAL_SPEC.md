# MindMirror technical specification

MindMirror is a local-first research framework for auditable personal cognitive modeling. It is not a psychometric product and must not present generated hypotheses as facts about a person.

Release target: `v0.1.0-rc.1` research candidate.

## Core loop

1. **Evidence ingestion**: user statements are stored as evidence with source, sensitivity, kind, expiry, and optional conversation/message provenance.
2. **Candidate extraction**: a provider may extract candidate hypotheses, but they remain `hypothesis` objects rather than facts.
3. **Hypothesis update**: existing open items can be supported, disputed, rejected, narrowed, or left unchanged. Updates are linked back to the triggering evidence.
4. **Deduplication**: a conservative lexical guard prevents exact or near-duplicate candidate hypotheses from creating parallel items when the model fails to update an existing item.
5. **Active probing**: probes are selected only when expected information gain exceeds cost, sensitivity, and repetition penalties. If no open or candidate hypothesis exists, the probe-design provider call is skipped.
6. **Rule-first decision prediction**: before a user answers a scenario, the default `decision_prediction_rule_first` contract asks the model to identify the applicable user rule, its trigger conditions, and its exact `ruleItemId` before choosing. The system then persists the prediction, confidence, rationale, validated cognitive item ids, abstention state, provenance, and model-run audit metadata.
7. **Answer evaluation**: after the user answers, the hidden prediction is revealed and evaluated. Corrections for released incorrect predictions create counter-evidence and update related cognitive items.
8. **Evaluation export**: answered predictions can be exported as observations for accuracy, Brier score, calibration, evidence coverage, correction, and risk-coverage analysis.

## Provider boundary

Providers are interchangeable implementations behind `ModelProvider`.

- `MockModelProvider` is deterministic and intended for tests. It must not be interpreted as real personalization.
- OpenAI-compatible Chat Completions is supported through `OPENAI_BASE_URL`, `OPENAI_MODEL`, and `OPENAI_API_KEY`. The implementation accepts both normal JSON responses and SSE-style streamed chat completions because some compatible gateways stream by default.
- OpenAI-compatible Responses API is supported for sol-style endpoints through `RESPONSES_*` or `RESPONSES_*` environment variables.

Structured output is validated with zod. Validation failures are retried once with feedback; provider/network failures are not misclassified as schema failures.

## Decision prompt and citation contract

The default decision context mode is `item-only`:

- evidence text, sensitivity, polarity, and cognitive `itemId` are included;
- evidence-row ids are omitted;
- this prevents a known model failure mode in which an OpenAI-compatible model copied the generic evidence `id` field into `usedItemIds` even though the contract expects cognitive item ids.

A legacy mode remains only for controlled regression experiments:

```text
decisionContextInputMode: 'legacy-evidence-id' | 'item-only'
```

The default prompt mode is:

```text
decisionPromptMode: 'rule-first'
```

and the old contract remains available as `baseline` for paired experiments. Rule-first output contains:

```text
applicableRule
triggerConditions
ruleItemId
predictedChoice
predictedReason
confidence
usedItemIds
uncertaintyNote
```

`ruleItemId` is stored in `ModelRun.resultMeta.ruleFirst` for audit. It is diagnostic metadata; the release gate still depends on validated `usedItemIds` and linked evidence.

## Citation validation and selective abstention

After model output is parsed:

1. `usedItemIds` are filtered against real active cognitive items owned by the user.
2. Invalid ids are removed and recorded as `invalidUsedItemIds` / `invalidUsedItemCount` in `ModelRun.resultMeta`.
3. Evidence basis is derived only from unexpired evidence rows linked to the valid used items.
4. Raw confidence is clamped, capped by evidence count, and optionally shrunk by recent overconfidence.
5. `decideAbstention` marks the prediction abstained if any of these is true:
   - no valid cognitive-item citation;
   - no linked evidence basis;
   - final confidence below `0.55`.

An abstained prediction still stores the raw candidate choice and reason for audit, but it is not treated as an answered prediction in coverage/selective metrics. The workbench answer view displays the abstention state and reason after the user answer is submitted. Corrections are not created merely because an abstained candidate would have been wrong; correction creation is limited to released incorrect predictions.

## Context construction and privacy

Model context is a JSON document built from evidence summaries. The default policy:

- excludes high-sensitivity evidence unless explicitly allowed;
- excludes expired evidence and expired/inactive cognitive items;
- preserves cognitive item ids, sensitivity, and support/counter polarity;
- ranks evidence by polarity, uncertainty, sensitivity, and recency;
- applies explicit entry and character budgets (`MINDMIRROR_CONTEXT_MAX_ENTRIES`, default 20; `MINDMIRROR_CONTEXT_MAX_CHARS`, default 6000).

High-sensitivity interview submissions are stored locally without provider inference unless the user explicitly opts into third-party processing.

## Confidence policy

Hypothesis confidence is capped by evidence count, and positive status labels are capped conservatively: `supported` requires at least two evidence links and `confirmed` requires at least four. Decision prediction confidence additionally uses:

1. validation of model-reported `usedItemIds` against real cognitive items;
2. an evidence-count cap based on linked evidence for those items (`0` linked evidence caps at `0.5`, `1` at `0.65`, `2` at `0.75`, `3` at `0.85`, `4+` at `0.9`);
3. online shrinkage toward 0.5 when at least five recent evaluated predictions show overconfidence.

Raw confidence, evidence-capped confidence, final confidence, evidence basis count, and calibration details are stored in `ModelRun.resultMeta`.

## Audit metadata

`ModelRun.resultMeta` is the main local audit record. Depending on purpose it can include:

- candidate/update counts;
- probe decision, score, target item ids, skip reason;
- context selected/dropped counts and estimated characters;
- duplicate hypothesis merge metadata;
- prediction confidence adjustments;
- citation validation details, including invalid ids;
- rule-first rule identification metadata;
- abstention decision and reasons;
- provider telemetry aggregated across all calls in the workflow: calls, input/output/total tokens, latency, purpose counts, and last-run metadata.

Raw prompts and API keys must not be stored.

## Evaluation commands

Deterministic/local:

```sh
npm run eval:prediction          # frozen observation fixture by default
npm run eval:prediction -- path/to/observations.json
npm run export:predictions       # export answered database predictions
npm run verify:decision-loop     # synthetic application-loop dry-run
npm run experiment:correction    # correction-scope dry-run by default
npm run verify:technical         # lint, typecheck, tests, evals, build
npm run test:e2e                 # isolated SQLite + Mock + browser test
```

Provider-contract and live synthetic experiments:

```sh
npm run verify:responses         # dry-run only
npm run verify:responses -- --live --all --repeat=3
npm run eval:provider-diff       # compare latest benchmark with frozen baseline
npm run report:cost              # aggregate token usage from local telemetry
npm run experiment:simulated-user
npm run experiment:rule-first
```

Live provider commands require user-supplied credentials in `.env` or the process environment. Their synthetic reports are written to gitignored `evals/results/`; public frozen summaries live in `evals/baselines/`.

## Simulated-user validation

`npm run experiment:simulated-user` runs a simulated-user validation harness. A user simulator can generate first-person evidence from hidden behavioral rules; the engine under test only sees the generated evidence, not the hidden rules. Frozen persona fixtures can also supply fixed statements so repeated provider comparisons see identical input.

Useful environment variables:

```sh
SIM_ENGINE_PROVIDER=chat       # OpenAI-compatible Chat Completions engine
SIM_ENGINE_PROVIDER=responses  # Responses engine
SIM_PERSONA_FIXTURE=evals/fixtures/simulated-personas.fixture.json
SIM_PERSONA_FIXTURE=evals/fixtures/simulated-personas-hard.fixture.json
```

Report semantics:

- `accuracy`: correct released predictions / all decisions; abstention counts as failure to answer;
- `selectiveAccuracy`: correct released predictions / released predictions only;
- `groundedAccuracy`: correct released predictions with valid cognitive-item citations / all decisions;
- `groundedSelectiveAccuracy`: same, but only among released predictions;
- `coverage`: released predictions / all decisions;
- `preAbstentionChoiceAccuracy`: raw candidate correctness ignoring the abstention gate.

This is stronger than fixed synthetic fixtures because the engine must infer behavior from naturalistic evidence, but it is still not real-user validation. Reports must inspect statement directness: if simulator statements state the rule too explicitly, high accuracy is evidence of extraction rather than deep modeling.

## Rule-conflict validation

`npm run experiment:rule-first` compares baseline and rule-first decision prompts on controlled rule-conflict cases. It uses oracle-like upstream state: correct cognitive items and evidence links are inserted directly, so the experiment isolates decision prediction rather than extraction quality.

Useful environment variables:

```sh
RULE_ENGINES=qwen,sol
RULE_PAIR_FIXTURE=evals/fixtures/rule-conflict-pairs.fixture.json
RULE_PAIR_FIXTURE=evals/fixtures/rule-conflict-generalization.fixture.json
RULE_REGRESSION_EXPERT_ONLY=1
```

`RULE_ENGINES` may contain either or both of `qwen` and `sol`. The names are experiment labels; actual endpoints are controlled by `OPENAI_*` and `RESPONSES_*`.

## Current validation status

All current quality results are synthetic or controlled. No real-user validation has been performed.

Important frozen public artifacts:

- `evals/baselines/simulated-user-repeat-summary-2026-11-28.json`
- `evals/baselines/selective-abstention-validation-2026-11-28.json`
- `evals/baselines/hard-persona-provider-comparison-2026-11-28.json`
- `evals/baselines/prediction-citation-input-ablation-2026-11-28.json`
- `evals/baselines/rule-first-decision-experiment-2026-11-28.json`
- `evals/baselines/rule-first-generalization-2026-11-28.json`

Interpretation is in `docs/reports/`. These artifacts should be cited as research diagnostics, not as evidence of real-world personalization performance.

## Known limits

- No real-user validation has been performed.
- The deduplication guard is lexical and conservative; it is not semantic embedding-based merging.
- Selective abstention is implemented and displayed after answer reveal, but it is not yet a proactive pre-answer user-facing workflow.
- Rule-first has not proven incremental benefit on the newest generalization pairs because both baseline and rule-first were already at ceiling in that controlled setting.

## Unified dual-layer twin architecture (M17)

The repository additionally contains a deterministic neuro-cognitive phenotyping layer (`core/neuro-cognition/`): CPT/Ellsberg/hyperbolic-discounting valuation, Bayesian adaptive design optimization, EZ-DDM dynamics, reversal learning, Type-2 metacognition, and psycholinguistic profiling drive a five-stage digital-twin simulator and a SHA-256-sealed blind-duel arena. Three bridges connect it to the semantic memory layer:

1. **Neuroeconomic option mapping (`neuro_option_mapping` purpose)**: free-text custom scenario options are mapped to normalized neuroeconomic coordinates by the configured provider, with silent deterministic-heuristic fallback on any failure and provenance recorded on the trace (`optionMappingSource`). The mock provider returns fixed mid-range placeholder coordinates and must not be interpreted as real language understanding. Offline flows never attempt a network call.
2. **Canonical rule injection**: active canonical rules are lexically matched against scenario text inside `core/` (deterministic, no LLM) and can apply a rule-prior pull of at most ±0.35 subjective-value swing in the simulator's valuation stage. Exception activation follows the same conservative affirmative-presence semantics as the canonical gate, with a partial-presence gray zone in which no pull is applied. Lexical matching cannot represent negation or paraphrase; pull thresholds and caps are hand-chosen constants. The trace records `drivingSource` (`canonical_rule`/`hybrid`/`phenotype`).
3. **Bidirectional loop**: non-high-sensitivity interview rounds feed the psycholinguistic corpus (deduplicated); blind-duel mispredictions with a human rationale atomically persist counter evidence and fire-and-forget trigger memory consolidation only when a real provider is configured, never blocking the reveal response.

The unified architecture has no behavioral validation yet: whether canonical-rule injection improves sealed-duel twin fidelity is unmeasured future work. See `docs/research/external-review/milestone-17-unified-twin.md` for design and verification details.

## Adversarial trigger verification architecture (M9/M10)

Three-mode verification of stakeholder-exception triggers:

1. **direct_evidence** — verbatim scenario excerpts ground the claim; release at full confidence after verification.
2. **inference_chain** — no verbatim evidence, but the generator's chain is validated hop-by-hop; each premise must be traceable to scenario descriptors or named common-knowledge entities; valid chains release at 0.8x confidence penalty (composed with pollution-warning 0.7x where applicable).
3. **unsupported_leap / invalid** — chains introducing untraced facts or contradicting the scenario hard-block at confidence 0.

Generator chain canonicalization (M10): inference-chain premises must reuse exact scenario descriptors plus named common-knowledge entities; reframing a stakeholder into a broader institutional category it does not literally belong to is prohibited. The verifier performs a lenient/strict consistency self-check in `chainReasoning` and prefers the stricter reading when both are defensible.

Production safeguards: verifier calls time out to conservative `insufficient-evidence` after 90s (`MINDMIRROR_VERIFIER_TIMEOUT_MS`); individual OpenAI-compatible provider requests default to a 120s timeout (`MINDMIRROR_PROVIDER_TIMEOUT_MS`) and a 16384 total completion-token budget (`MINDMIRROR_PROVIDER_MAX_COMPLETION_TOKENS`, including reasoning tokens where the endpoint uses that accounting) for slower reasoning-oriented models; compatible reasoning models can also receive an explicit reasoning-token cap through `MINDMIRROR_PROVIDER_THINKING_BUDGET` (omitted by default); verifier output validation failure likewise degrades safe; personal identifier patterns (emails, phone numbers, ID numbers, employee/student/patient IDs) in evidence or chain reasoning hard-block regardless of other verdicts.

### Known capability boundaries (honest disclosure)

- transfer3-class multi-hop (municipal infrastructure): 0.933 correct+released in sealed synthetic trials.
- transfer4-class boundary cases (public universities, two-hop chains with borderline institutional framing): expect elevated correct+abstain rates; the verifier's strictness on intermediate-premise framing is calibrated conservative, and residual variance exists on semantically equivalent premise wordings. This is a known research boundary, not a defect: the system abstains rather than risk over-application.
- The verbatim direct-evidence path remains necessary as a fabrication backstop even where chain-only fusion would reproduce decisions (post-hoc ablation, 75/75 agreement in M9 batch) — adversarial fabrication cases (M6 history) are only caught by verbatim grounding.

- Trigger-boundary interpretation: partially validated (M8). Adversarial verification eliminates control over-correction (0/34 wrong releases) while preserving transfer (0.882 correct+released) in sealed synthetic trials. Remaining boundary: multi-hop inference chains show verifier verdict variance; M9 adds explicit chain-validity assessment with graded confidence penalties.
- The local workbench has no authentication, transport security, or database encryption and must remain bound to loopback.
- Cost estimates are simple token-rate estimates, not invoices.
