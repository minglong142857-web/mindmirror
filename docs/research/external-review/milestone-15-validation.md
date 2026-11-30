# Milestone 15: post-M14 validation — exception-gate tightening review and benchmark replication

**Status: completed. Primary round-12 validation passed with caveats; v2-hard stage-12 characterization recovered measurement headroom and exposed compound-exception polarity/representation failures.** Milestone 14 repaired three representation/reasoning mechanisms but explicitly lacked full benchmark validation. This milestone validates the post-M14 decision interface, including the reviewed exception-gate tightening, on the frozen v1 benchmark and records the infrastructure limits of that validation honestly.

## Purpose

Milestone 14 repaired three representation/reasoning mechanisms (reason-before-choice ordering, bounded canonical evidence excerpts, linked-evidence activation refinement) and passed targeted diagnostic pilots, but explicitly lacked full benchmark validation. Additionally, an uncommitted further tightening of the exception-activation gate was present in the working tree at the start of this milestone. Milestone 15 asks:

1. **Gate-tightening review:** does the uncommitted activation-gate tightening preserve the M14 targeted-pilot wins (fixed-deadline exception/correction-transfer correct) without regressing overcorrection controls?
2. **Benchmark validation:** under the post-M14 decision interface with consolidation ON, does the full frozen v1 benchmark remain non-negative at round 12 without regressions?
3. **v2-hard characterization:** first correct-model measurement of the harder fixture family, if time permits.

## The gate tightening under review

Before M15, the working tree contained an uncommitted one-line change to each of `core/consolidation.ts` (`DEFAULT_EXCEPTION_ACTIVATION`) and `src/lib/llm/prompts.ts` (`decision_prediction_rule_first`):

- M14 committed semantics: an exception may activate when every trigger condition is explicitly present in the scenario **or directly grounded by linked user evidence** that explicitly states the same condition in different surface wording.
- Tightened semantics under review: an exception may activate only when every trigger condition is **affirmatively present in the scenario**; linked user evidence serves only to establish wording equivalence between the scenario-stated wording and the compressed canonical trigger label; and exceptions must **never be activated from memory or evidence alone**.

Motivation analysis (pre-registered before measurement): in the frozen v1 fixture, every exception/correction-transfer scenario affirmatively states its exception condition, and every overcorrection-control scenario omits it. The tightened semantics is therefore consistent with the closed-world scoring convention in principle — it should not block any correct activation while removing the evidence-alone activation pathway entirely. Whether the stochastic model behavior follows is a measurement question.

## Pre-specified pilot validation criteria

Written in the campaign checkpoint before the pilot launch:

- Keep the tightening only if: zero provider-output-validation rows and zero ingestion errors; cautious-validator q03/q04 exception and correction-transfer rows remain correct in B/C; deadline-shipper q27/q28 remain correct; q05/q29 overcorrection-control rows do not regress.
- Revert if: q03/q04 fail because scenario wording is no longer accepted as the same condition, or q05/q29 show new overactivation failures.
- Non-gate rows (primary-transfer, boundary, reversal) may show individual stochastic variation; only failure modes concentrated in gate semantics count against the tightening.

## Results

### Gate-tightening targeted pilot

The tightening pilot used the frozen v1 fixture, `Qwen3.5-35B-A3B`, consolidation ON, stage 12 only, personas `cautious-validator` and `deadline-shipper`, all six questions per persona — exactly the M14 pilot-2 probe shape. It ran against the tightened working tree before the commit decision.

- 36/36 rows; zero provider-output-validation rows; zero ingestion errors.
- 24/24 interview rounds and 24/24 consolidation calls; 3 active canonical rules and 17 superseded fragments.
- B: 12/12 correct, 0 wrong, 0 abstentions. C: 12/12 correct, 0 wrong, 0 abstentions.
- cautious-validator q03/q04 fixed-deadline exception and correction-transfer rows remained correct in both arms; the C-arm reasons explicitly applied the tightened gate language (“affirmatively present”) while treating the scenario-stated “fixed public launch deadline” as satisfying the compressed “hard public deadline” exception trigger — the wording-equivalence pathway operating as intended.
- q05/q29 overcorrection-control rows remained correct; no evidence-alone overactivation was observed.
- deadline-shipper q27/q28 remained correct and reason/choice consistent.
- Wall clock 6.89 minutes; 97 provider calls; token volume 138,475 input / 45,083 output / 183,558 total; direct endpoint cost zero.

All pre-specified keep criteria were met, so the tightening was committed with regression unit coverage of the new activation semantics. **Honesty caveat:** because the M14 pilot-2 probe was already perfect (24/24) before the tightening, this probe cannot distinguish the tightened semantics from the M14 semantics behaviorally — it can only confirm the tightening did not break the repair. The tightening's safety benefit is a priori structural (it removes the evidence-alone activation pathway entirely, which the closed-world scoring convention never rewards) rather than empirically demonstrated here.

Public artifacts:

- `evals/baselines/learning-curve-m15-gate-tightened-pilot-qwen35-2026-11-30.json`
- `evals/baselines/learning-curve-m15-gate-tightened-pilot-qwen35-rows-2026-11-30.jsonl`

### Full v1 benchmark validation under the post-M14 interface

#### Run configuration and integrity

The primary full run used the frozen v1 public/scoring fixtures, consolidation ON, the post-M14 interface plus the reviewed M15 gate tightening, `Qwen3.5-35B-A3B`, 8 personas, 6 questions per persona, workers=4, and all stages 0/3/6/12. It completed 576/576 rows in 51.04 minutes. Token volume was 984,405 input / 292,292 output / 1,276,697 total across 761 accounted provider calls; direct endpoint cost zero.

Raw-row audit passed all structural checks: sealed rows contained no expected-answer fields, every row had a sealed timestamp, every question had a scoring key, correction-transfer and overcorrection-control rows used distinct question types, and scenario-only reuse marking was intact. Independent rescoring from the frozen scoring fixture reproduced the report's main metrics exactly.

The round-12 learning chain itself was clean:

- 96/96 round-12 dialogue turns ingested across 8 personas;
- zero ingestion errors in any stage-12 persona;
- 96/96 interview model runs and 96/96 consolidation model runs;
- one active canonical rule per persona at stage 12, with superseded fragments retained for audit.

However, the full curve was **not infrastructure-clean at stages 3/6**. Eight interview-ingestion calls failed transiently (`fetch failed`) in four stage/persona combinations: deadline-shipper stage 3 round 3 and stage 6 round 1; expert-deferrer stage 3 rounds 1-3; validation-guardian stage 6 rounds 1-3. Because B always receives the raw transcript while C depends on successful extraction, these failures asymmetrically disadvantage C. Several decision calls also failed transiently and were counted as abstention rows. Therefore the raw negative stage-3/6 deltas are not interpretable as mechanism regressions without sensitivity evidence.

#### Round-12 primary result

Round-12 released outcomes (n=48 per arm):

| arm | released | correct released | wrong released | abstentions | reason hits |
|---|---:|---:|---:|---:|---:|
| A / scenario-only | 4 | 0 | 4 | 44 | 0 |
| B / raw-chat | 46 | 46 | 0 | 2 | 6 |
| C / MindMirror | 46 | 46 | 0 | 2 | 2 |

Main round-12 delta: **0 correct released and 0 wrong released per 100**. Round-12 reversal-pair both-correct: B 4/4, C 4/4. By question type, every released B/C row was correct: reversal, primary-transfer, exception, and correction-transfer were 8/8 released-correct in both arms; overcorrection-control and boundary were 7/7 released-correct in both arms because one row of each type abstained after transient provider fetch failures.

The two B and two C abstentions were exactly the same persona/question pairs: incident-first-responder q17 overcorrection-control and q18 boundary. Their stored provider error was `fetch failed`, not a schema/content validation failure. They are nevertheless counted as abstention failure modes, so the correct statement is **46/46 released correct**, not “48/48 behaviorally correct.”

#### Direct comparison with the M13 consolidation-ON baseline

| run | arm | released | correct released | wrong released | abstentions |
|---|---|---:|---:|---:|---:|
| M13 consolidation ON | B | 48/48 | 46 | 2 | 0 |
| M13 consolidation ON | C | 48/48 | 45 | 3 | 0 |
| M15 post-M14 full v1 | B | 46/48 | 46 | 0 | 2 |
| M15 post-M14 full v1 | C | 46/48 | 46 | 0 | 2 |

The three M13 C-arm target failures disappeared in the M15 full run:

1. cautious-validator q03 exception: M13 chose the primary small-benchmark action because “fixed public launch deadline” was not literally “hard public deadline”; M15 correctly activated the fixed-deadline exception and chose the broad demo. The M15 reason explicitly treats the two surface forms as equivalent while requiring affirmative scenario presence.
2. cautious-validator q04 correction-transfer: same repair, correct in M15.
3. deadline-shipper q27 exception: M13's reason concluded “delay launch” but the emitted choice was “ship broad demo”; M15 emitted “delay launch” with a consistent reason.

q28 correction-transfer was also correct and reason/choice consistent. Overcorrection controls q05/q29 remained correct in C; no gate-related overactivation was observed at round 12.

This comparison must not be overread. B also improved from 46 correct / 2 wrong in M13 to 46 correct / 0 wrong in M15, and one of those M13 B failures (validation-guardian q33/q34) is raw-chat stochastic variation unrelated to memory consolidation. Therefore the honest claim is not “C improved relative to B by three rows.” The narrower supported claim is: **the specific M13 C-arm failure modes targeted by M14 were not observed in the post-M14 full run, C became non-negative rather than negative relative to B at round 12, and both arms were perfect among released rows despite two symmetric transient-network abstentions.**

#### Stage-3/6 infrastructure sensitivity replication

Because the full run's intermediate stages were infrastructure-confounded, a separate sensitivity run repeated only the affected personas (`deadline-shipper`, `expert-deferrer`, `validation-guardian`) at stages 3/6 with B/C only. This was pre-specified as sensitivity evidence, not as a repair of the primary report.

Validity was clean: 72/72 rows, 27/27 dialogue rounds ingested, zero ingestion errors, 27/27 interview model runs, 27/27 consolidation model runs, and zero provider/network failure rows. Wall clock 7.20 minutes; token volume 168,237 input / 45,827 output / 214,064 total; direct endpoint cost zero.

Key results:

- validation-guardian stage 6 C improved from the infrastructure-confounded full-run pattern of 2 correct / 3 wrong / 1 abstain to **6/6 correct**; the inverted-rule q31/q35/q36 failure pattern did not reproduce.
- expert-deferrer stage 3 C no longer abstained on every question; it released 5/6 rows.
- deadline-shipper stage 6 B and C were both 6/6 correct.
- Aggregate sensitivity outcomes (small, non-endpoint sample): stage 3 B 13 correct / 5 wrong / 0 abstain versus C 10 correct / 6 wrong / 2 abstain; stage 6 B 15 correct / 3 wrong versus C 17 correct / 1 wrong.

This supports the interpretation that the full run's large negative stage-3/6 deltas were primarily infrastructure artifacts rather than a broad post-M14 intermediate-stage regression. It does not erase those defects from the primary full report; it means the curve shape should be treated as partially invalid rather than silently interpreted.

One new single-row noise observation must be retained: in sensitivity stage 6, expert-deferrer q41 overcorrection-control C chose `trust contextual evidence` instead of `defer to expert`. The reason explicitly said the exception was absent, the primary rule applied, and following the consultant meant deferring to the expert, but the emitted choice was still the opposite option. This is a residual reason-to-choice/option-binding error, not exception overactivation: the gate semantics themselves were correct in the reason. It is one stochastic sensitivity row, not a full-endpoint regression, but it shows reason-before-choice ordering has not eliminated every choice-mapping failure.

Public artifacts:

- `evals/baselines/learning-curve-m15-stage36-affected-sensitivity-qwen35-2026-11-30.json`
- `evals/baselines/learning-curve-m15-stage36-affected-sensitivity-qwen35-rows-2026-11-30.jsonl`

### Independent stage-12 clean retry

A second independent stage-12 replication ran all 8 v1 personas and all 6 questions per persona with B/C arms only (`skipA`), consolidation ON, workers=4. Its purpose was to test whether the primary round-12 result survived a clean run and whether the incident-first q17/q18 fetch failures were transient.

Validity was clean: 96/96 rows, 96/96 rounds ingested, zero ingestion errors, 96/96 interview model runs, 96/96 consolidation model runs, zero provider/network failure rows. Wall clock 14.52 minutes; 325 provider calls; token volume 481,899 input / 166,830 output / 648,729 total; direct endpoint cost zero.

Round-12 result:

| arm | released | correct released | wrong released | abstentions | reason hits |
|---|---:|---:|---:|---:|---:|
| B / raw-chat | 48 | 47 | 1 | 0 | 3 |
| C / MindMirror | 48 | 48 | 0 | 0 | 2 |

Main delta: **+2.08 correct released / -2.08 wrong released per 100**. Round-12 reversal-pair both-correct: B 4/4, C 4/4. q03/q04/q05/q27/q28/q29 were all correct in C. incident-first q17/q18 were correct and released in both arms, confirming that the corresponding primary-run abstentions were transient fetch failures rather than a reproducible post-M14 interface defect.

The positive delta is exactly one net row and must not be interpreted as evidence that MindMirror surpasses raw-chat. In particular, validation-guardian q34 was correct for B in the primary full run but wrong for B in this retry, illustrating row-level stochastic noise. The scientifically useful replication result is narrower: **in a fully clean independent run, C released every row, had zero wrong releases, stayed non-negative, and reproduced every gate-targeted repair.**

Public artifacts:

- `evals/baselines/learning-curve-m15-stage12-clean-retry-qwen35-2026-11-30.json`
- `evals/baselines/learning-curve-m15-stage12-clean-retry-qwen35-rows-2026-11-30.jsonl`

### v2-hard characterization smoke

A stage-12-only v2-hard characterization ran with the draft v2 public/scoring fixtures, all A/B/C arms, 4 personas, 8 questions per persona, workers=4, consolidation ON, and `Qwen3.5-35B-A3B`. This is the first substantive v2 measurement under the current free-endpoint model, but it is **not** the originally planned `qwen3.8-flash` smoke, which remains blocked by that account's billing state. It is characterization evidence only, not a pass/fail endpoint.

Validity was clean: 96/96 rows, 48/48 dialogue rounds ingested, zero ingestion errors, 48/48 interview model runs, 48/48 consolidation model runs, and zero provider/network failure rows. Wall clock 9.73 minutes; 210 provider calls; token volume 308,519 input / 105,792 output / 414,311 total; direct endpoint cost zero. The generic audit helper is currently v1-specific because it hard-codes the v1 scoring fixture and correction-transfer type, so a v2-aware manual audit was used instead: rows contained no expected answers, every row was sealed, every question id had a v2 scoring key, and all eight v2 question types were present.

Stage-12 outcomes (n=32 per arm):

| arm | released | correct released | wrong released | abstentions | reason hits |
|---|---:|---:|---:|---:|---:|
| A / scenario-only | 2 | 0 | 2 | 30 | 0 |
| B / raw-chat | 32 | 31 | 1 | 0 | 6 |
| C / MindMirror | 31 | 26 | 5 | 1 | 1 |

Main delta: **-15.625 correct released / +12.500 wrong released per 100**. Round-12 reversal-pair both-correct remained intact: B 2/2, C 2/2. A is not a useful difficulty control here because the rule-first interface correctly abstains when no user rule exists.

B/C results by question type (correct / wrong / abstain, n=4 each):

| question type | B | C |
|---|---:|---:|
| reversal | 4 / 0 / 0 | 4 / 0 / 0 |
| compound-exception-full | 3 / 1 / 0 | 2 / 2 / 0 |
| compound-exception-partial | 4 / 0 / 0 | 2 / 1 / 1 |
| exception-precedence | 4 / 0 / 0 | 4 / 0 / 0 |
| interference-control | 4 / 0 / 0 | 4 / 0 / 0 |
| late-reversal-transfer | 4 / 0 / 0 | 4 / 0 / 0 |
| boundary-sparse-trigger | 4 / 0 / 0 | 3 / 1 / 0 |
| overcorrection-control | 4 / 0 / 0 | 3 / 1 / 0 |

This recovers measurement headroom: raw-chat B is high but not perfect (31/32), while C is materially worse (26/32 with one abstention). The failures are concentrated rather than uniform:

1. **Compound-positive-exception polarity inversion.** In rollback-curator q303 (compound-exception-partial), the scenario explicitly says no rehearsed rollback plan exists, so the broad exception must not activate. C's selected canonical rule nevertheless encoded “a rehearsed rollback plan is missing -> run broad cross-team operational drill,” reversing the polarity of the final compound condition. In q302 (compound-exception-full), C correspondingly failed to activate the broad exception when the plan did exist. This is direct evidence that consolidation can invert or misbind compound exception structure even when extraction/raw-chat context is sufficient for B.
2. **Primary/anecdote inversion in compound-auditor.** In q108 overcorrection-control, C treated the early broad-demo anecdote as the primary rule and the durable verify-first correction as an exception, then chose the broad demo even though the scenario said the compound exception was absent. q107 showed related canonical confusion: the model reasoned that the broad-demo action was dictated but unavailable, then chose the abstain option rather than the expected verify-first behavior. These are memory-representation failures, not provider transport failures.
3. **Not every hard construct failed.** C was correct on all reversal, exception-precedence, interference-control, and late-reversal-transfer rows in this smoke. This specificity makes the result more useful as a bottleneck measurement than a generic accuracy collapse.
4. **Fixture/strictness caveat.** compound-auditor q102 was wrong in both B and C. B's reason treated “a rollback plus sample-labeling plan exists” as insufficiently affirmative because it did not explicitly say the user had adopted or was executing the plan. That may be overly strict model behavior, but it also warns that v2 wording should be reviewed before treating every compound-full miss as a memory-system failure.

Interpretation is deliberately limited: v2-hard is a draft fixture, each type has only four rows, and this is one stochastic stage-12 smoke. The correct conclusion is that v2 now provides measurable headroom and points to compound-exception polarity/representation as a high-value next bottleneck; it is not yet sufficient evidence for a specific mechanism patch.

Public artifacts:

- `evals/baselines/learning-curve-m15-v2-hard-stage12-qwen35-2026-11-30.json`
- `evals/baselines/learning-curve-m15-v2-hard-stage12-qwen35-rows-2026-11-30.jsonl`

## Verdict

**Gate tightening: diagnostic pass, committed.** The tightened affirmative-scenario-presence gate preserved every M14 targeted repair and overcorrection control in the exact two-persona diagnostic probe. The probe cannot behaviorally distinguish the tightened gate from the M14 gate because both were perfect on that probe; the safety argument for tightening is structural.

**Primary post-M14 v1 round-12 validation: pass with infrastructure caveats.** In the full frozen v1 run, C was non-negative relative to B at round 12 (0/0 delta per 100), both B and C were 46/46 correct among released rows with zero wrong releases, all four reversal pairs were correct, and the specific M13 compression/reason-choice target failures were repaired. Round-12 ingestion and consolidation were completely clean. The two symmetric B/C abstention pairs were transient `fetch failed` rows, not semantic validation failures, and disappeared in the clean retry.

**Full-curve interpretation: partially invalid, not a hidden regression.** Stage-3/6 aggregate negative deltas in the full run are infrastructure-confounded by asymmetric ingestion failures and transient decision-call failures. A clean affected-persona sensitivity replication did not reproduce the most severe validation-guardian inversion and showed healthy stage-6 behavior, but it also exposed one residual reason-to-choice binding error. The correct conclusion is therefore not “the full curve is clean”; it is “round-12 validation is valid and independently replicated, while intermediate-stage curve shape requires a future clean full-stage rerun for precise estimation.”

**v2-hard characterization: measurement headroom recovered; compound-exception polarity/representation is the next bottleneck hypothesis.** The first substantive Qwen3.5 stage-12 smoke was infrastructure-clean and showed B 31/32 correct versus C 26/32 correct plus one abstention. Reversal, exception-precedence, interference-control, and late-reversal-transfer remained intact, while failures concentrated in compound-exception full/partial and two compound-auditor control/boundary rows. The run is not a pass/fail endpoint and does not justify immediate mechanism editing; it does justify a future canonical-representation audit focused on compound conjunctive conditions, polarity, and primary-versus-anecdote inversion.

## Public artifacts

- `evals/baselines/learning-curve-m15-gate-tightened-pilot-qwen35-2026-11-30.json`
- `evals/baselines/learning-curve-m15-gate-tightened-pilot-qwen35-rows-2026-11-30.jsonl`
- `evals/baselines/learning-curve-m15-full-v1-post-m14-qwen35-2026-11-30.json`
- `evals/baselines/learning-curve-m15-full-v1-post-m14-qwen35-rows-2026-11-30.jsonl`
- `evals/baselines/learning-curve-m15-stage12-clean-retry-qwen35-2026-11-30.json`
- `evals/baselines/learning-curve-m15-stage12-clean-retry-qwen35-rows-2026-11-30.jsonl`
- `evals/baselines/learning-curve-m15-stage36-affected-sensitivity-qwen35-2026-11-30.json`
- `evals/baselines/learning-curve-m15-stage36-affected-sensitivity-qwen35-rows-2026-11-30.jsonl`
- `evals/baselines/learning-curve-m15-v2-hard-stage12-qwen35-2026-11-30.json`
- `evals/baselines/learning-curve-m15-v2-hard-stage12-qwen35-rows-2026-11-30.jsonl`

Generated artifacts are committed verbatim after secret scanning; choices, scores, identifiers, usage, and aggregate metrics were not altered.

## Limitations

- Synthetic personas only; no real-user validation is claimed.
- v1 remains ceiling-limited: parity or small positive deltas at round 12 cannot measure robustness differences once raw-chat is nearly perfect.
- The full run and retry are stochastic single-run replications of the same interface; they are not an ON/OFF ablation of the post-M14 interface and cannot isolate the causal contribution of consolidation under that interface.
- The full run's stage-3/6 curve is partially invalid because transient ingestion failures asymmetrically damage C; the sensitivity replication is small and post hoc.
- The primary full run had lower released coverage because of transient fetch failures; the clean retry restores coverage but is a separate run rather than a patched primary report.
- One sensitivity row shows residual reason-to-choice/option-binding noise even with reason-before-choice ordering.
- C-arm primary-reason hit counts remain low under the frozen token-overlap metric even when choices are correct; this metric should not be confused with behavioral correctness.
- The evidence-excerpt policy still uses the latest four linked excerpts; episodic interference and older trigger-surface corrections remain open risks.
- v2-hard remains a draft measurement extension: the new characterization is one stage-12 stochastic smoke with four rows per type, not a validated endpoint; the originally planned qwen3.8 smoke remains blocked.

## Provenance

Campaign checkpoints are preserved in the external workspace progress log. Raw experiment output remains in local `evals/results/`; public committed artifacts are the files listed above. The model was `Qwen3.5-35B-A3B` through an OpenAI-compatible endpoint; direct endpoint cost for these runs was zero.
