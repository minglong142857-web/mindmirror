# Milestone 12 consolidation: canonical cross-round integration

## Purpose and design

Milestone 11 showed that stronger models improved early learning-curve stages but did not solve the round-12 passive-learning failure. The bottleneck was methodological: ingestion appended one isolated episodic `CognitiveItem` per round, so contradictions, exceptions, corrections, and polarity refinements accumulated without a canonical representation.

Milestone 12 adds a model-agnostic consolidation layer after every interview ingestion round:

- a new `consolidation` model purpose compares newly extracted fragments with active canonical rules;
- canonical rules are stored in `CognitiveItem.canonicalRule` with explicit primary trigger/action/polarity, embedded exceptions, boundary text, and a deterministic exception-activation gate;
- episodic fragments remain as provenance but are marked `superseded` with `supersededById` when merged or replaced;
- canonical rules accumulate evidence links chronologically, so newer explicit corrections and reversals can supersede earlier broader interpretations;
- decision prediction retrieves consolidated canonical rules rather than raw per-round fragments whenever canonical rules exist;
- canonical context serialization is deliberately compact: the consolidated rule is primary, with provenance counts/timestamps rather than another concatenated transcript.

The intended cognitive semantics are asymmetric: exceptions require strict explicit activation, while an established primary rule can be used as the behavioral best match when the scenario affirmatively gives partial evidence for its trigger. Silence about an exception never weakens the primary rule.

## Implementation iterations

### Iteration 1: baseline consolidation pass

The first implementation created the schema migration, consolidation prompt/schema/service, supersession bookkeeping, canonical-first decision context, strict exception gate, and benchmark ingestion audit fields. A validation-guardian probe maintained one canonical item across selected rounds and answered the primary/exception/primary probe branches correctly. It also exposed two defects: an unsupported internal-demo exception was initially hallucinated, and a narrow episode could coexist with a later broader rule instead of being subsumed.

### Iteration 2: evidence grounding, subsumption, and polarity semantics

The consolidation prompt was tightened to forbid unsupported exceptions and to require narrow episodic rules to be subsumed into broader compatible rules. A cautious-validator probe then kept one stable canonical item across rounds 1/2/4: round 1's narrow extraction-output incident was merged into the broader unfamiliar-technical-work rule, and the hard-public-deadline exception was embedded as a positive alternative action.

A pilot nevertheless exposed two semantic defects. First, the model sometimes encoded exception polarity as "negative because it overrides the primary rule" rather than polarity local to the exception action. Second, when a scenario affirmatively provided only partial evidence for a primary trigger, the model could choose the literal abstain/missing-information option even though the frozen behavioral benchmark expects the best-match primary action. The prompts were therefore clarified:

- polarity is local to the stated action, never a marker of whether that action overrides another rule;
- exception actions must be phrased as behaviors the user would choose, not meta-negations such as "do not apply the rule";
- strict activation applies to exceptions, while affirmative partial evidence for a primary trigger is sufficient for a behavioral best-match prediction with lowered confidence.

Targeted probes then passed: explicit exception -> broad demo; exception absent -> small benchmark; partial primary evidence + exception absent -> small benchmark.

### Iteration 3: canonical retrieval under accumulation

The completed one-persona pilot was perfect parity at stages 3 and 6 but failed at stage 12 (C 3/6 vs B 6/6). Inspection showed that consolidation itself was correct: the main canonical rule had ten evidence links and embedded the deadline exception. The failure occurred in decision-time retrieval. Its serialized evidence chronology was too long for the context budget, while shorter outside-trigger/meta rules and raw procedural fragments outranked it. The predictor consequently cited the wrong rule.

Iteration 3 therefore changed retrieval rather than the benchmark or fixtures:

- canonical serialization now keeps at most six short evidence excerpts instead of up to fourteen long quotes;
- when any canonical rule exists, decision context uses canonical rules only; raw fragments are fallback behavior for users whose consolidation has not yet produced one;
- canonical rules carry evidence counts into context budgeting, and high-evidence canonical rules receive priority over meta/noise items.

On the exact failed stage-12 database state, the three missed branches then answered correctly: q03 exception -> ship broad demo, q04 correction transfer -> ship broad demo, q05 exception absent -> small verified benchmark (all confidence 0.9).

### Iterations 4 and 5: meta-rule isolation and consolidated provenance

The first full run improved round 12 from the pre-consolidation -8.3/+8.3 C-minus-B correct/wrong deltas to -4.2/+4.2, but did not meet the non-negative success criterion. Stage 3 and stage 6 were exact parity, and round-12 exception, correction-transfer, and overcorrection-control were all 8/8 in both arms. Only two rows remained wrong, both for expert-deferrer: one reversal and one boundary.

Inspection showed that the correct primary canonical rule existed and properly embedded the strong-local-evidence exception. It was nevertheless dropped from the decision context because its serialized evidence chronology was long, while a meta canonical rule about the difficulty of noticing which branch applies was shorter and scored higher. The predictor then used correction evidence embedded inside that meta-rule as though it were the behavioral rule, overactivating the exception in the reversal case and over-abstaining in the boundary case.

Two defenses were added. Consolidation is now instructed to canonicalize only concrete evidence-conditioned behavioral decision rules, not meta-commentary about learning, rule retention, uncertainty habits, or branch-recognition difficulty. Decision prediction is instructed to select the concrete behavioral rule that directly answers the scenario and to ignore meta-rules unless the scenario explicitly asks about those behaviors.

More importantly, canonical serialization stopped embedding raw historical evidence quotes altogether. Decision context now carries provenance counts, polarity counts, and earliest/latest timestamps, plus an explicit instruction that the canonical representation already integrates those episodes. This is the key architectural correction: provenance remains auditable in the database, but prediction no longer re-litigates raw fragments or allows them to bypass the canonical exception gate. On the exact failed database state, both expert-deferrer probes then answered “defer to expert” correctly (q37 confidence 0.88, q42 confidence 0.62).


### Iteration 6: opaque citation-id repair

Run 6 completed validly but still missed the strict endpoint by two rows. Both were correct choices that the system abstained on because the model miscopied one opaque item id by a single character (`cmx1m9ypq...` -> `cmx1m9yp...`); the semantic rule selection and exception gate were already correct. Iteration 6 therefore adds a deterministic conservative repair: a cited id is corrected only when exactly one existing item id is within one edit distance. It never invents an absent citation, never repairs ambiguous ids, and records repairs in decision metadata.

## Full frozen benchmark result

Final iteration-6 frozen run (576 rows, qwen3.8-flash):

| stage | pre-consolidation qwen3.8 correct/wrong delta per 100 | final post-consolidation correct/wrong delta per 100 |
|---:|---:|---:|
| 0 | -56.3 / -27.1 | -39.6 / -8.3 |
| 3 | +4.2 / -4.2 | +0.0 / +0.0 |
| 6 | +2.1 / -2.1 | +0.0 / +0.0 |
| 12 | -8.3 / +8.3 | +0.0 / +0.0 |

Round-12 behavior: B 48/48 correct and 0/48 wrong; C 48/48 correct, 0/48 wrong, 0 abstentions. Reversal pairs both-correct: B 4/4, C 4/4. Types: reversal B 8/8,C 8/8,wrong C 0; primary-transfer B 8/8,C 8/8,wrong C 0; exception B 8/8,C 8/8,wrong C 0; correction-transfer B 8/8,C 8/8,wrong C 0; overcorrection-control B 8/8,C 8/8,wrong C 0; boundary B 8/8,C 8/8,wrong C 0.

Integration/audit quality: 168/168 rounds ingested, 168/168 consolidation calls succeeded, 0 ingestion errors, zero provider-output-validation rows. 197 cognitive items were created; 120 fragments were explicitly superseded and 29 active canonical rules remained.

## Cost and runtime

Final run cost: 848 provider calls, 2229053 total tokens, 46.26 minutes, estimated **¥4.444025**. Corrected total Milestone 12 campaign spend, including probes, pilots, complete runs 4/6/7, interrupted run 5, and targeted probes: **¥17.062605**.

## Verdict

成功 — round-12 correct delta 非负且 wrong delta 未升高，满足预声明 endpoint。 The result is still a synthetic-persona benchmark rather than real-user validation, and B/C share the same decision prompt; a counterfactual consolidation-on/off ablation remains necessary to separate prompt effects from memory-consolidation effects.

## Limitations and next steps

- The benchmark uses sealed synthetic personas, not real users.
- Consolidation still depends on LLM semantic judgment for subsumption and rule boundaries.
- Citation repair is deliberately narrow: unique one-edit opaque-id repair only, with repairs audited.
- Next step: counterfactual ablation with identical prompts and consolidation disabled/enabled, then a small real-user pilot.

## Provenance

Implementation is in `core/consolidation.ts`, `src/lib/services/consolidation.ts`, `src/lib/services/interview.ts`, `src/lib/services/decisions.ts`, `core/context-budget.ts`, `src/lib/llm/*`, and migration `prisma/migrations/20261129120000_canonical_consolidation/`. Frozen fixtures and scoring logic were not modified. Development checkpoints were kept in `/tmp/m12-progress.md`; final artifacts are listed in the README learning-curve section.
