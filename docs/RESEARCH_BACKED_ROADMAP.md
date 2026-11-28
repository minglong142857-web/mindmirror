# Research-backed roadmap for MindMirror

Status: updated for the `v0.1.0-rc.1` research release candidate. The small set of citations currently included in `docs/research/` was spot-checked against publisher or arXiv records on 2026-11-28. This roadmap is implementation-oriented, not a systematic review.

## Research question

Can a local-first system learn a person's decision-relevant cognitive patterns in a way that is evidence-linked, calibrated, correctable, privacy-preserving, and measurably better than a generic LLM transcript summary?

## Research foundations

1. **Memory-augmented agents are not enough.** Generative Agents, MemGPT, MemoryBank and related systems show that retrieval + reflection can sustain behavior, but retrieval does not prove correctness. MindMirror therefore treats memory as evidence, not truth.
2. **Human preference/plan inference is probabilistic.** Inverse reinforcement learning, Bayesian theory-of-mind, and preference elicitation imply hypotheses must carry uncertainty and competing explanations, not persona labels.
3. **Active learning beats passive accumulation.** Uncertainty sampling and query-by-committee motivate probes that maximally separate competing hypotheses under a budget.
4. **Calibration is measurable.** Reliability diagrams, ECE and Brier score are represented in `core/prediction-quality.ts`; correctness must be evaluated against pre-registered predictions.
5. **Abstention is necessary.** Selective prediction literature supports low-confidence refusal rather than forced claims.
6. **Corrections need causal effect.** A correction is successful only if it changes later probe choice, prediction, or hypothesis confidence in a measurable direction.
7. **Psychometrics warns against thin evidence.** Reliability/validity and item response theory imply repeated situations, varied contexts, and no claims from one-off self-report.
8. **Privacy requires data minimization.** High-sensitivity raw evidence should remain local; model context should use the minimum sufficient evidence representation.

## What is implemented in v0.1.0-rc.1

### Evidence and hypotheses

- Evidence records preserve provenance, sensitivity, kind, expiry, and support/counter links.
- Candidate extraction and hypothesis update are schema-validated provider purposes.
- Positive hypothesis status is capped by evidence count: `supported` needs at least 2 evidence links; `confirmed` needs at least 4.
- Conservative lexical deduplication prevents exact or near-duplicate candidate hypotheses from creating parallel items.

### Active probing

- `core/active-probe.ts` scores uncertainty/scarcity/cost/sensitivity/repetition and can abstain.
- Interview ingestion skips the probe-design provider call when no open or candidate hypothesis exists.
- Probe targets are recorded in model-run metadata so repetition penalty is operational rather than decorative.

### Decision prediction, citation validation, and abstention

- Decision predictions are persisted before answers and hidden before reveal.
- The default prompt mode is `rule-first`: identify the applicable user rule, trigger conditions, and `ruleItemId` before choosing.
- Decision context defaults to `item-only`: evidence text and cognitive `itemId` remain, but generic evidence-row ids are omitted to prevent citation-key confusion.
- `usedItemIds` are validated server-side. Invalid ids are removed and audited.
- Selective abstention triggers when there is no valid cognitive-item citation, no linked evidence basis, or final confidence is below 0.55.
- Prediction confidence is capped by linked evidence count and shrunk toward 0.5 when recent evaluated predictions show overconfidence.

### Correction and evaluation

- Incorrect released predictions create counter-evidence and reduce related item confidence.
- `npm run experiment:correction` measures correction adoption, boundary retention, and overcorrection in synthetic loops.
- `npm run eval:prediction` reports accuracy, calibration, evidence coverage, correction rate, and risk-coverage by provenance.
- Provider telemetry records token usage and latency for local cost/latency analysis.

## Evidence status

Current evidence is synthetic or controlled. It demonstrates that the mechanisms run and can discriminate some failure modes; it does not prove real-user personalization.

Key findings so far:

1. In a fixed simulated-user fixture repeated three times before rule-first became default, a Qwen-compatible engine had slightly higher surface choice accuracy but much weaker grounded accuracy and citation stability than sol.
2. Hard implicit personas exposed a citation-interface failure: Qwen often copied evidence-row ids into `usedItemIds`. Removing ambiguous evidence ids from decision input raised Qwen valid citations from 3/18 to 18/18 in a three-round controlled ablation, with no sol regression.
3. Rule-first improved Qwen on the initial rule-conflict pairs and did not harm unseen paired generalization cases. The unseen pairs were already at ceiling under baseline, so they do not prove incremental benefit.
4. The old Expert disagreement regression still shows trigger-boundary ambiguity: a model can identify the correct user rule but decide that a weak intuition does not satisfy the rule trigger. Rule-first improved raw choice, while sol abstained once because confidence remained low.
5. Provider contract checks have reached 21/21 schema-valid outputs in one synthetic 7-purpose × 3-repeat sol benchmark, but a later provider-diff comparison found latency regressions in some purposes. Reliability and latency must remain measured rather than assumed.

These are not statistical or ecological-validity results. They are release-candidate diagnostics.

## Execution phases

### Phase A — research verification layer

- Maintain `docs/research/` with one verified note per paper: claim, method, limitation, implication.
- Current included citations have been spot-checked; broader coverage remains incomplete.
- Do not add new paper claims to README until bibliographic metadata is verified.

### Phase B — correction effectiveness harness

- Synthetic controlled experiments: initial evidence → prediction → correction → related probe/prediction.
- Metrics: correction adoption rate, overcorrection rate, persistence after contradictory evidence, calibration before/after.
- Use `provenance=synthetic`; never mix with real user metrics.

Current status: first live synthetic correction loops showed adoption and boundary retention in small samples. This is mechanism evidence only.

### Phase C — active probe engine

- Competing hypotheses as explicit candidates.
- Score probe by expected information gain, cost, sensitivity, and repetition penalty.
- Abstain when no probe has enough expected value.

Current status: first implementation exists. Needs richer hypothesis competition and real interview validation.

### Phase D — benchmark suite and release gate

- Fixed synthetic benchmark corpus with frozen scenarios and expected behavioral invariants.
- Provider reliability regression gate exists for structured output; extend repeat coverage to correction, probing, and rule-first decisions.
- CI must run deterministic tests; live provider benchmarks remain explicit/local.

### Phase E — open-source technical product

- Package provider-independent core separately from workbench UI.
- Document threat model, evaluation protocol, limitations, and non-goals.
- Publish only after citation spot-check, license confirmation, reproducible benchmark instructions, and secret/privacy review.

Current status: v0.1.0-rc.1 is the first candidate for this phase. The workbench and core are still in one repository rather than separate packages.

## Post-rc research priorities

1. **Real-user validation protocol.** Recruit a small number of consenting users, collect repeated decision scenarios across contexts, and report real-provenance accuracy/calibration/correction separately.
2. **Trigger-boundary interpretation.** Test how models decide whether a specific situation satisfies a user rule, especially weak-intuition vs contextual-knowledge boundaries.
3. **Proactive abstention UX.** Let users see “insufficient evidence” before answering and choose whether to provide more evidence or continue blind.
4. **Semantic hypothesis merging.** Replace the conservative lexical guard with auditable semantic merge/split proposals.
5. **Provider portability.** Add local-model adapters and repeat contract benchmarks across providers.
6. **Threat model hardening.** Authentication, transport security, database encryption, export redaction, and prompt-injection resistance before any multi-user or remote deployment.

## Verified research notes started

- `docs/research/memory-agents.md` — Generative Agents, MemGPT, MemoryBank.
- `docs/research/calibration-abstention-active-learning.md` — calibration, selective prediction, active learning.

These notes are implementation-oriented, not a complete systematic review.
