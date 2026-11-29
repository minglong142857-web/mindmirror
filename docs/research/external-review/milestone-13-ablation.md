# Milestone 13 ablation: consolidation counterfactual, noise, and harder measurement

**Status: inconclusive — externally blocked before the counterfactual arm could run.** This document is deliberately retained as a negative/incomplete-experiment record rather than as evidence of consolidation causality.

## Purpose

Milestone 12 closed the frozen `learning-curve-v1` round-12 endpoint, but both B and C reached 48/48 correct releases. That created two measurement problems:

1. the C−B delta is at a ceiling and can no longer distinguish further improvements;
2. the success had not yet been causally attributed to consolidation itself, because M12 also changed retrieval serialization, decision prompting, and citation repair.

Milestone 13 therefore asks three narrower questions:

1. **Counterfactual necessity:** with every fixture, scoring rule, extraction path, baseline arm, decision prompt, and citation policy held fixed, what happens when only cross-round canonical consolidation is disabled?
2. **Run-to-run noise:** does the enabled configuration reproduce under an independent identical qwen3.8-flash run, and how much uncertainty remains at n=48?
3. **Headroom recovery:** can a separate harder fixture family be drafted without touching v1?

## Experimental control

A generic feature control was added:

- `MINDMIRROR_CONSOLIDATION_ENABLED` accepts `1/true/on` or `0/false/off` and defaults to enabled;
- the benchmark runner also accepts `--consolidation=on|off` and records `experimentalControls.memoryConsolidation` in the report;
- when disabled, `submitInterview` still performs extraction, hypothesis updating, evidence persistence, and evidence-item linking, but skips `consolidateUserMemory` after the transaction;
- because no canonical rules are created, decision retrieval naturally falls back to episodic fragments through the same unchanged decision path.

This is not a complete decomposition of every M12 change. In particular, rule-first decision prompting, compact canonical serialization logic, and citation repair remain present in both arms. The correct inferential target is therefore: **the causal contribution of the consolidation pathway within the current M12-system context**, not proof that consolidation alone was the only relevant M12 ingredient.

The frozen v1 public fixture, scoring fixture, answer keys, question order, arm definitions, and scoring logic were not modified.

## Runs

### Corrected qwen3.8 enabled run: started validly, then externally invalidated

The corrected consolidation-on repeat was launched at `2026-11-29T11:00:30Z` with the frozen v1 fixture, 8 personas, 6 questions per persona, workers=4, and `qwen3.8-flash`. Early row and database audits were clean: rows explicitly used `qwen3.8-flash`, no provider-output-validation rows were present, and consolidation model runs/canonical items were forming as intended.

At approximately `11:27Z`, the provider account began returning HTTP 400 `Arrearage` / “account is not in good standing” errors. The last successful model calls were at `11:27:45Z`; repeated row-level and ingestion calls then failed across multiple personas. The run was stopped at about `11:32Z` because it could no longer satisfy the pre-specified validation criteria. The chain watcher validated the failure condition correctly and did **not** launch consolidation-off. A minimal health probe at `11:38Z` still returned the same account-standing error.

Final partial-run audit at stop:

- 374 rows had been appended, not the required 576;
- 14 rows were provider-output-validation failure rows caused by the account-standing error;
- at least 4 ingestion rounds had explicit ingestion errors in the run log;
- therefore the full ON run is invalid behavioral evidence;
- no OFF rows exist at all.

### Post-hoc complete first-four-persona rescue segment

Before the outage boundary, the first four fixture personas (`cautious-validator`, `bold-demo-builder`, `incident-first-responder`, `incident-planner`) had completed every stage. This segment is useful diagnostics because those four personas exactly contain two complete reversal pairs (`unfamiliar-parser`, `known-incident`), but it was **not** a pre-specified half-sample and must not be treated as the full repeat endpoint.

Rescue-segment validation: 288/288 rows, all row-level provider model fields `qwen3.8-flash`, zero provider-output-validation rows. Ingestion manipulation audit across the segment: 84/84 interview rounds succeeded, 84/84 consolidation calls succeeded, 100 cognitive items created, 64 fragments superseded, and 16 active canonical rules remained. At stages 3/6/12 every C-arm row cited exactly one canonical rule and no episodic fragment.

| stage | B correct/wrong/abstain (n=24) | C correct/wrong/abstain (n=24) | C−B correct/wrong delta per 100 |
|---:|---:|---:|---:|
| 0 | 10 / 2 / 12 | 0 / 0 / 24 | -41.7 / -8.3 |
| 3 | 16 / 8 / 0 | 16 / 8 / 0 | +0.0 / +0.0 |
| 6 | 24 / 0 / 0 | 24 / 0 / 0 | +0.0 / +0.0 |
| 12 | 24 / 0 / 0 | 24 / 0 / 0 | +0.0 / +0.0 |

Round-12 reversal-pair both-correct in this rescue segment: B 2/2, C 2/2. Public diagnostic artifacts are `evals/baselines/learning-curve-qwen-consolidation-on-first4-partial-2026-11-29.json` and `evals/baselines/learning-curve-qwen-consolidation-on-first4-partial-rows-2026-11-29.jsonl`.

## Attribution analysis

The attribution criterion was pre-specified qualitatively before the corrected qwen3.8 runs:

- **Support for necessity within the current system:** consolidation-off materially degrades round-12 C−B correct/wrong deltas or reversal/exception behavior relative to consolidation-on, while audit fields confirm that off really has zero consolidation calls/canonical rules and on really has canonical consolidation.
- **No support / measurement failure:** off also reaches the same ceiling, both arms fail nondeterministically, provider validation errors contaminate rows, or audit fields show the control did not manipulate the intended pathway.
- **Attenuated but positive evidence:** off degrades less than the historical -8.3/+8.3 pre-consolidation result. This would still support a consolidation contribution but imply that other M12 prompt/retrieval changes also carry part of the improvement.

The pre-specified attribution test did not run to completion. Because consolidation-off has **zero valid rows**, the correct adjudication is **measurement failure / no causal-attribution evidence**, not support for or against consolidation necessity.

The historical pre-consolidation qwen3.8 result (-8.3/+8.3 round-12 correct/wrong delta per 100) cannot be substituted for the missing OFF arm: it preceded the M12 decision-prompt, canonical-retrieval serialization, provenance, and citation-repair changes. Likewise, the partial ON rescue segment cannot establish necessity; it only shows that the enabled pipeline reproduced ceiling behavior in a restricted post-hoc subset before the provider outage. Any stronger causal statement would be overclaiming.

## Noise and confidence assessment

Noise interpretation uses three separate layers, which should not be conflated:

1. **Independent-binomial approximations.** Wilson 95% intervals are reported for each arm's round-12 correct-release and wrong-release rates. These are only approximations because persona-level memory state is shared across questions.
2. **Paired row analysis.** B and C outcomes are paired by persona/question within each run. Bootstrap percentile intervals are computed over those pairs, but they degenerate to zero width when every paired outcome is identical at the ceiling; a degenerate bootstrap interval is therefore not evidence of zero true noise. For zero-discordance ceiling rows we also report the exact one-sided 95% upper bound for the discordance probability.
3. **Run repetition.** The scientifically meaningful noise evidence is repetition of the entire stochastic ingestion/consolidation/prediction pipeline, not resampling rows as though they were independent.

One important correction to the “B jumped without any B-logic change” interpretation: the 40/48 -> 48/48 jump is the **M11 pre-consolidation run vs M12** comparison, not a same-code repetition. B and C share the `decision_prediction_rule_first` prompt and M12 changed that shared prompt semantics (strict exception activation, primary-trigger sufficiency, concrete-rule preference), so the jump confounds prompt/mechanism effects with stochastic noise. Within the available completed M12 full runs, B was already 48/48 correct at round 12 in run4, run6, and run7; the improvements there affected C failure modes rather than B's aggregate. Only repeated runs with the prompt and mechanism frozen—the M13 enabled repeat, supplemented cautiously by M12 full-run comparisons—are closer to noise observations, and even then citation-repair affects C rather than B.

The only new same-code repetition evidence is the post-hoc first-four-persona enabled segment. At round 12, B and C were both 24/24 correct with zero wrong releases and zero abstentions. Under the approximate independent-binomial calculation, the 95% Wilson interval for each arm's correct-release rate is about [86.2%, 100%], while the wrong-release interval is about [0%, 13.8%]. There were zero discordant B/C pairs among the 24 persona-question pairs; the exact one-sided 95% upper bound for the discordance probability is about 11.7%. These intervals are wide, and the rows remain non-independent because memory state is shared within persona.

The result is consistent with the completed M12 run7 ceiling (48/48 for both B and C), but it does not tightly estimate run-to-run variance. It also does not remove the ceiling confound: once both arms answer everything correctly, small or moderate differences in underlying robustness can be invisible. The interrupted full repeat therefore leaves noise quantification incomplete. The correct statement is narrow: no noise-driven failure was observed in the valid first-four enabled segment, but the experiment lacks enough valid repetition coverage to bound full-run noise.

## Ceiling-effect caveat

The ceiling effect is now even more salient. In the valid rescue segment, both raw-chat B and MindMirror C reached 24/24 correct at round 12; in the completed M12 full run, both reached 48/48. The v1 endpoint can therefore verify parity in easy/fully stated cases, but it cannot measure how much better or worse consolidation is once the baseline is perfect.

This caveat is especially important for the missing ablation: even if a future OFF arm also reaches ceiling, that would not prove consolidation irrelevant, because the measurement may simply lack headroom. Conversely, a degraded OFF arm would support necessity only within the current M12 decision/citation context. A harder fixture family is required either way.

## v2-hard measurement extension

A separate draft fixture family was added without modifying v1:

- public input `evals/fixtures/learning-curve-v2-hard-public.fixture.json`;
- scoring input `evals/fixtures/learning-curve-v2-hard-scoring.fixture.json`;
- protocol `evals/protocols/learning-curve-v2-hard.md`.

It contains 4 synthetic personas in two reversal pairs, 12 dialogue turns per persona, and 8 questions per persona (32 persona-question instances per arm per stage). The harder constructs are compound exception full/partial activation, exception-precedence overrides, late-reversal transfer, interference control, sparse-trigger boundaries, overcorrection controls, and paired reversals. Compound exception components are deliberately distributed across rounds rather than restated as one self-contained rule. Scoring uses a closed-world convention for exception/safety conditions—unstated conditions are absent—so prompts do not need to spoon-feed long negation lists.

Harness support is generic rather than benchmark-specific: `--fixture` and `--scoring` select input/scoring paths, while omission preserves the exact v1 defaults; report stage aggregation now follows fixture/selected stages. `score-learning-curve` also accepts an explicit `--scoring=` path. Offline unit tests validate the v2 fixture contract: 4 personas, 48 dialogue turns, 32 questions, scoring-key alignment, valid unique options, harder type coverage, opposite reversal-pair answers, identical reversal prompts/options, and the compound-full versus compound-partial answer distinction.

The correct-model v2 smoke was **not run**. The experiment protocol explicitly required the small smoke only after the full consolidation-off ablation completed, and OFF never started because the provider account entered Arrearage during ON. An earlier accidental smoke used the wrong provider model (`Qwen3.5-35B-A3B`) because of an environment-propagation mistake; it proved only that the generic runner could mechanically ingest rows and write a report, and it is counted as setup cost rather than evidence. No correct `qwen3.8-flash` v2 execution claim is made.

M13 does **not** characterize v2-hard difficulty and does not use it as a pass/fail endpoint. If raw-chat B also ceilings on v2-hard, the fixture still lacks headroom; if both arms collapse, the fixture may be ambiguous rather than informative.

## Cost and runtime

M13 produced no valid full counterfactual run, but it did consume provider budget. Costs use the campaign accounting formula `input_tokens/1e6 + 3 * output_tokens/1e6` RMB.

| item | status | estimated cost |
|---|---|---:|
| correct-model stopped OFF pilot | setup/mechanism validation only | ¥0.047364 |
| wrong-model parallel ON launch | invalid setup: wrong model `Qwen3.5-35B-A3B` | ¥0.323583 |
| wrong-model parallel OFF launch | invalid setup: wrong model | ¥0.315146 |
| wrong-model v2 smoke | invalid setup: wrong model | ¥0.020571 |
| wrong-model serial ON launch | invalid setup: wrong model | ¥0.109072 |
| corrected qwen3.8 ON partial | externally invalidated by provider account-standing error | ¥2.871687 |
| **M13 total sunk cost** | **no valid full ablation** | **¥3.687423** |

The wrong-model launches are not behavioral evidence. The corrected ON partial had 574 accounted provider calls before being stopped (682,602 input tokens and 729,695 output tokens in the local accounting method). Within that sunk cost, the complete first-four rescue segment accounts for 488 calls, 606,219 input tokens, 634,593 output tokens, and about ¥2.509998; the remainder belongs to incomplete/contaminated later-persona work and is not evidence. The post-outage health probe failed before metered usage and adds no measured cost. No consolidation-off full run or correct-model v2 smoke was launched, so those costs are zero in this milestone.

## Verdict

**Inconclusive — externally blocked; no causal ablation claim.** The reusable engineering contributions are real: a generic consolidation feature control, ablation metadata, dynamic fixture/scoring harness support, and a draft v2-hard fixture family with consistency tests. The limited enabled rescue segment is consistent with M12's ceiling reproduction and shows healthy canonical manipulation/citation behavior, but it is post-hoc and incomplete.

The main scientific question—whether canonical consolidation is causally necessary within the current system—remains unanswered because consolidation-off never ran. The next experiment after provider access is restored should rerun the full pre-specified qwen3.8 ON/OFF protocol, validate 576 rows per arm with zero provider/ingestion errors, and only then run the correct-model v2 smoke and any harder characterization. Treating the current partial evidence as a completed ablation would be misleading.

## Limitations

- Synthetic personas only; no real-user validation is claimed.
- The benchmark uses one provider/model configuration and stochastic LLM outputs.
- The planned independent enabled repeat did not complete; the valid rescue segment is post-hoc, covers only half the personas, and cannot tightly estimate run-to-run variance, especially at a ceiling.
- The off arm never ran, so there is no counterfactual isolation of consolidation within the current system context.
- v2-hard is a draft measurement extension, not yet a characterized benchmark endpoint, and its correct-model smoke remains pending.

## Provenance

Development checkpoints are in `/tmp/m13-progress.md`; final Chinese report is `/tmp/m13-final-report.md`. Raw experiment output remains in local `evals/results/`; public committed artifacts, when present, are redacted only for literal secret-scan false positives inside natural words and otherwise preserve choices, scores, identifiers, and aggregate metrics.
