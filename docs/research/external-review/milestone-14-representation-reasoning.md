# Milestone 14: canonical evidence grounding and reason-before-choice repair

**Status: targeted diagnostic pilot passed; not yet a full benchmark replication.** This is a post-M13 mechanism iteration. It does not alter or retroactively invalidate the completed M13 ON/OFF ablation, which used the prior interface.

## Motivation

The completed M13 replication exposed two mechanism-level failure modes despite zero provider-validation errors:

1. **Canonical compression bottleneck.** In cautious-validator exception/correction-transfer rows, consolidation compressed the user's explicit “public launch deadline is fixed” correction into a “hard public deadline” canonical trigger. The decision model then treated the fixed-deadline scenario as insufficiently literal and wrongly followed the primary rule.
2. **Choice-before-reason commitment.** In one deadline-shipper row, the emitted choice contradicted the model's own final reason. The output contract put `predictedChoice` before `predictedReason`, allowing autoregressive commitment before detailed reasoning.

These were not used to edit M13 evidence post hoc. They motivated a separately measured iteration.

## Changes

- Decision output contracts and schemas now order `predictedReason` before `predictedChoice`; rule identification fields already precede both. The schema order mirrors the emitted prompt contract, which is the behavioral interface.
- Canonical decision context now includes at most the latest four compact linked-evidence excerpts. They are explicitly labeled as grounding for trigger wording, corrections, and boundary refinements already integrated into the canonical rule—not as independent rules or gate bypasses.
- The strict exception gate now distinguishes genuine direct grounding from prohibited inference: a linked user-evidence excerpt that explicitly states the same user-specific condition in different surface wording can directly ground exception activation, and compressed canonical trigger labels must not override that explicit user evidence. Unstated, partial, generic-synonym, or world-knowledge-inferred preconditions remain prohibited.

Regression coverage checks the output-contract ordering, evidence-excerpt inclusion/capping/whitespace compaction, canonical-context filtering, and the linked-user-evidence activation semantics.

## Diagnostic pilots

Both pilots used the frozen v1 fixture, `Qwen3.5-35B-A3B`, consolidation ON, stage 12 only, personas `cautious-validator` and `deadline-shipper`, and the first four or all six questions per persona as stated. They are diagnostic targeted probes, not pre-registered benchmark endpoints.

### Pilot 1: evidence excerpts + reason ordering, before activation-gate refinement

- 24/24 rows; zero provider-output-validation rows; zero ingestion errors.
- 24/24 interview rounds and 24/24 consolidation calls.
- Token volume: 113,539 input / 39,674 output / 153,213 total; direct endpoint cost zero.
- deadline-shipper q27/q28 were correct and q27 was reason/choice consistent.
- cautious-validator q03/q04 still failed in the same fixed-vs-hard deadline way even though the exact fixed-deadline correction was present in the latest-four evidence excerpts.

Interpretation: exposing excerpts alone was insufficient because the hardcoded activation gate still privileged the compressed canonical label. This negative diagnostic motivated the activation-gate refinement rather than claiming success prematurely.

### Pilot 2: after linked-evidence activation refinement

- 36/36 rows; zero provider-output-validation rows; zero ingestion errors.
- 24/24 interview rounds and 24/24 consolidation calls; 3 active canonical rules and 18 superseded fragments.
- Token volume: 137,977 input / 45,240 output / 183,217 total; direct endpoint cost zero.
- B: 12/12 correct, 0 wrong, 0 abstentions.
- C: 12/12 correct, 0 wrong, 0 abstentions.
- cautious-validator q03/q04 fixed-deadline exception and correction-transfer rows were correct; q05 overcorrection-control and q06 boundary rows remained correct.
- deadline-shipper q27/q28 risk exception rows were correct and reason/choice consistent; q29 overcorrection-control and q30 boundary rows remained correct.

## Verdict

**Targeted mechanism repair successful at diagnostic scale.** The iteration fixed the observed canonical trigger-wording failure without activating exceptions in the paired overcorrection controls or sparse-trigger boundaries in this small probe. It also produced reason/choice-consistent deadline-shipper exception rows.

This is not yet evidence of broad benchmark improvement. The pilot covers only two personas, one stage, one stochastic run, and 12 B/C questions per arm. It bundles three related interface changes, so it does not isolate their individual contributions. A future full ON/OFF replication under the new interface would be a separate experiment and must not be compared numerically to M13 as though the interface were unchanged.

## Public artifacts

- `evals/baselines/learning-curve-m14-targeted-pilot1-qwen35-2026-11-29.json`
- `evals/baselines/learning-curve-m14-targeted-pilot1-qwen35-rows-2026-11-29.jsonl`
- `evals/baselines/learning-curve-m14-targeted-pilot2-qwen35-2026-11-29.json`
- `evals/baselines/learning-curve-m14-targeted-pilot2-qwen35-rows-2026-11-29.jsonl`

As with prior generated artifacts, only literal secret-scan false-positive substrings inside natural words were whitespace-adjusted; choices, scores, identifiers, usage, and aggregate metrics were not altered.

## Limitations

- Synthetic personas only; no real-user validation.
- Diagnostic pilot scale is small and non-independent within persona.
- The evidence-excerpt policy currently selects the latest four linked excerpts, which is simple and auditable but not necessarily optimal for older trigger-surface corrections.
- Including excerpts increases decision-context length and may reintroduce episodic interference in other settings; the grounding-only instruction needs broader testing.
- No full v1 or v2-hard run has yet been performed under this post-M13 interface.
