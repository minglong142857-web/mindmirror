# Research-backed roadmap for MindMirror

Status: working synthesis for implementation. Citations must be verified before public release.

## Research question

Can a local-first system learn a person's decision-relevant cognitive patterns in a way that is evidence-linked, calibrated, correctable, privacy-preserving, and measurably better than a generic LLM transcript summary?

## Research foundations to verify and implement

1. **Memory-augmented agents are not enough.** Generative Agents, MemGPT, MemoryBank and related systems show that retrieval + reflection can sustain behavior, but retrieval does not prove correctness. MindMirror therefore treats memory as evidence, not truth.
2. **Human preference/plan inference is probabilistic.** Inverse reinforcement learning, Bayesian theory-of-mind, and preference elicitation imply hypotheses must carry uncertainty and competing explanations, not persona labels.
3. **Active learning beats passive accumulation.** Uncertainty sampling and query-by-committee motivate probes that maximally separate competing hypotheses under a budget.
4. **Calibration is measurable.** Reliability diagrams, ECE and Brier score are already represented in `core/prediction-quality.ts`; correctness must be evaluated against pre-registered predictions.
5. **Abstention is necessary.** Selective prediction literature supports low-confidence refusal rather than forced claims.
6. **Corrections need causal effect.** A correction is successful only if it changes later probe choice, prediction, or hypothesis confidence in a measurable direction.
7. **Psychometrics warns against thin evidence.** Reliability/validity and item response theory imply repeated situations, varied contexts, and no claims from one-off self-report.
8. **Privacy requires data minimization.** High-sensitivity raw evidence should remain local; model context should use the minimum sufficient evidence representation.

## Execution plan

### Phase A — research verification layer
- Build `docs/research/` with one verified note per paper: claim, method, limitation, implication for MindMirror.
- Verify exact bibliographic metadata with DOI/arXiv before release.
- No paper may be cited in README until verified.

### Phase B — correction effectiveness harness
- Synthetic controlled experiments: initial evidence -> prediction -> correction -> related probe/prediction.
- Metrics: correction adoption rate, overcorrection rate, persistence after contradictory evidence, calibration before/after.
- Use `provenance=synthetic`; never mix with real user metrics.

### Phase C — active probe engine
- Competing hypotheses as explicit candidates.
- Score probe by expected information gain, cost, sensitivity, and repetition penalty.
- Abstain when no probe has enough expected value.

### Phase D — benchmark suite and release gate
- Fixed synthetic benchmark corpus with frozen scenarios and expected behavioral invariants.
- Provider reliability regression gate already started; extend to correction and probing.
- CI must run deterministic tests; live provider benchmarks remain explicit/local.

### Phase E — open-source technical product
- Package provider-independent core separately from workbench UI.
- Document threat model, evaluation protocol, limitations, and non-goals.
- Publish only after citation verification, license confirmation, and reproducible benchmark instructions.


### Live interview loop finding

`verify:interview-loop -- --live` initially showed sol assigning 0.9+ confidence from one self-report. Added `core/confidence-policy.ts`: one evidence caps at 0.65, two at 0.75, three at 0.85, four or more at 0.9. Also extended `hypothesis_update` so updates can refine claim/scope, not only confidence/status. Post-fix live run: first hypothesis 0.65; boundary refinement updated claim to unfamiliar/high-uncertainty scope and confidence capped at 0.75 with two evidence links.


### Context budget and audit fixes

Decision context now preserves evidence polarity (`support`/`counter`), filters model-reported `usedItemIds` against actual context items, and applies a deterministic context budget (`core/context-budget.ts`) using polarity, uncertainty, sensitivity, recency, max entries, and max chars. Interview context uses the same budget. Responses provider telemetry now aggregates all calls in a workflow rather than only the final call.


### Evidence-aware prediction confidence

Decision predictions now apply two conservative layers before persistence: an evidence-count cap (`maxPredictionConfidenceForEvidenceCount`) based only on evidence linked to valid context items, and a simple online overconfidence shrinkage rule (`core/confidence-calibration.ts`) once at least five evaluated predictions exist. Raw confidence, evidence-cap confidence, final confidence, evidence basis count, and calibration details are recorded in modelRun metadata for audit.


### Conservative hypothesis deduplication

Interview ingestion now uses a conservative lexical similarity guard (`core/hypothesis-dedupe.ts`) to prevent exact or near-duplicate candidate hypotheses from creating parallel cognitive items when the model fails to reference an existing item. Merges are evidence-linked and confidence updates remain capped by evidence count; the merge and similarity are recorded in modelRun metadata. This is a guardrail, not a semantic embedding solution.


### Probe provider-call gating

Interview ingestion now skips the probe-design model call entirely when there are neither open uncertain items nor newly extracted candidate hypotheses. When probe design is needed, existing uncertain hypotheses are included as explicit probe targets instead of relying only on newly extracted candidates. The skip decision is recorded in modelRun metadata, reducing avoidable provider cost.


### Probe repetition memory

Probe scoring now has an operational repetition memory: selected probe target item ids are recorded in interview modelRun metadata, and subsequent interview runs hydrate `lastProbedAt` from recent successful runs before scoring new probes. This makes the repetition penalty real rather than a dead core parameter, while avoiding a new database table at this stage.

## Immediate implementation order

1. Correction effectiveness harness. `core/correction-effectiveness.ts` 已有纯函数核心；`npm run experiment:correction -- --live` 已完成一次 synthetic live 验证：第一次预测 narrow/0.8，用户纠正后 item confidence 0.75→0.6 且新增 counter evidence，第二次相关预测变为 broad/0.88，behaviorChanged=true。加入边界情境后，2026-11-28 12:50 的 live 复测更强：first narrow/0.82 → correction 后 launch-like second broad/0.95，但 unfamiliar-research boundary 仍 narrow/0.92，boundaryHeld=true、overcorrectionIndicator=false。重复 3 次后首轮 aggregate 为 adoptionRate=1、boundaryHoldRate=1、overcorrectionRate=0、correctionCreatedRate=1；baseline 已存 `evals/baselines/correction-scope-sol-v1.json`。这仍只是 synthetic 管线证据，不是真实用户学习证明。
2. Hypothesis update persistence audit.
3. Probe scoring/abstention core. `core/active-probe.ts` 已实现 uncertainty/scarcity/cost/sensitivity/repetition 打分和 abstain；interview 服务现在会评估 LLM 提议的 probe，低价值时可不追问。
4. Frozen synthetic benchmark corpus.
5. Verified research notes.

## Verified research notes started

- `docs/research/memory-agents.md` — Generative Agents, MemGPT, MemoryBank.
- `docs/research/calibration-abstention-active-learning.md` — calibration, selective prediction, active learning.

These notes are implementation-oriented, not yet a complete systematic review. Public release still requires broader search documentation and exact citation verification.
