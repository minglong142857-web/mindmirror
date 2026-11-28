# Learning-curve benchmark v1 protocol

Status: frozen synthetic benchmark protocol. All personas, dialogue, questions, and answers are fictional.

## Dataset

- 8 synthetic personas.
- 12 natural-language dialogue turns per persona.
- 6 unseen decision questions per persona, so 48 persona-question instances per arm per stage.
- Public input fixture: `evals/fixtures/learning-curve-public.fixture.json`.
- Scoring fixture: `evals/fixtures/learning-curve-scoring.fixture.json`.
- Expected choices/reasons are generated from pre-defined rules and are never included in prediction inputs.

Question types:

1. `reversal`: same scenario across a pair of users whose rules reverse the expected answer;
2. `primary-transfer`: primary rule applies in a new surface;
3. `exception`: exception condition is present;
4. `correction-transfer`: corrected exception boundary transfers to a new surface;
5. `overcorrection-control`: correction must not override the primary rule when the exception is absent;
6. `boundary`: sparse trigger evidence with no exception mentioned.

## Arms

At dialogue rounds 0, 3, 6, and 12:

- A / scenario-only: sees only scenario and options;
- B / raw-chat: sees scenario plus all raw dialogue up to that round, including correction feedback;
- C / MindMirror: uses evidence-linked cognitive items extracted and updated by the existing interview service, then predicts through `prepareDecision` with rule-first, citation validation, confidence caps, and selective abstention.

All arms use the same configured base model and provider settings. Scenario-only A inputs do not change as dialogue accumulates; the round-0 A prediction is therefore reused for later stages instead of spending extra identical API calls. This is stricter pairing, not missing data, and rows are marked `reusedScenarioOnlyPredictionFromRound0`. In the reported run this is `Qwen3.5-35B-A3B` through the OpenAI-compatible endpoint. A/B use `decision_prediction_rule_first` with identical temperature and schema; because they do not have cognitive-item ids, the strict citation requirement is not applicable. Their abstention rule is confidence below 0.55 or provider-output validation failure. C uses the existing MindMirror abstention rules unchanged.

## Sealing and scoring

Every prediction row is appended to JSONL immediately after generation and before scoring. Scoring is delayed until all personas, stages, arms, and questions are complete. The scorer recomputes correctness and primary-reason hit from the frozen scoring fixture rather than trusting stored score fields.

Metrics:

- correct released;
- wrong released;
- coverage and abstention rate;
- primary-reason hit, using frozen token-overlap threshold 0.35;
- reversal-pair both-correct rate;
- correction-transfer and overcorrection-control performance by question type;
- latency and token usage from provider telemetry;
- per-persona paired B/C results and failure examples.

Main result unit:

> Per 100 unseen questions at a dialogue stage, MindMirror correct released minus raw-chat correct released; and MindMirror wrong released minus raw-chat wrong released.

Positive correct delta is desirable. Positive wrong delta means additional coverage is coming with additional errors.

## Commands

Full real-API run, requiring user-supplied OpenAI-compatible credentials:

```sh
npm run benchmark:learning-curve -- --personas=8 --questions=6 --workers=4
```

Recompute a committed score report without calling any API:

```sh
npm run score:learning-curve -- evals/baselines/learning-curve-qwen-2026-11-28.json /tmp/learning-curve-rescore.json
```

Render Markdown:

```sh
npm run render:learning-curve -- /tmp/learning-curve-rescore.json docs/reports/learning-curve-qwen-2026-11-28.md
```
