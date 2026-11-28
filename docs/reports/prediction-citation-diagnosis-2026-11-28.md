# Prediction citation diagnosis — hard personas, 2026-11-28

> Public artifact note: committed inputs and frozen summaries live under `evals/fixtures/` and `evals/baselines/`. Paths under `evals/results/` are local raw-output references and are intentionally gitignored; regenerate them with the commands in `evals/README.md`.


## Question

Why did school `Qwen3.5-35B-A3B` abstain on all six hard-persona decisions even though its raw candidate choices were often correct?

## First correction to the comparison report

The original all-case metrics counted abstention as failure to answer. A separate audit of the raw candidate choices shows:

| Engine | Raw choice accuracy ignoring abstention | Correct / total | Wrong cases |
|---|---:|---:|---|
| Qwen3.5-35B-A3B | 0.6667 | 4/6 | `decisive-context-owner`: Irreversible database migration; Expert disagreement |
| sol gpt-6.2-sol | 0.6667 | 4/6 | `decisive-context-owner`: Irreversible database migration; Expert disagreement |

So the original hard-persona gap was not caused by raw answer choice selection. Both engines chose the same answers and missed the same two context-inversion cases. The gap appeared after the grounding/abstention gate.

## Controlled experiment

To isolate the cause, the experiment fixed the same upstream state for both prediction models:

- same manually created cognitive items;
- same evidence rows;
- same cognitive-item ↔ evidence links;
- same scenarios and answer options;
- no extraction call;
- no hypothesis-update call;
- only the prediction provider changed.

This means upstream extraction/linking could not explain any difference in this controlled run.

Canonical controlled run:

```text
evals/results/prediction-citation-diagnosis-2026-11-28T09-29-48-975Z.json
```

Paired frozen summary:

```text
evals/baselines/prediction-citation-diagnosis-2026-11-28.json
```

## Aggregate controlled result

| Metric | Qwen3.5-35B-A3B | sol gpt-6.2-sol |
|---|---:|---:|
| Decisions | 6 | 6 |
| Raw correct choices before abstention | 4 | 5 |
| Raw choice accuracy before abstention | 0.6667 | 0.8333 |
| Valid cognitive-item citations | 0/6 | 6/6 |
| Coverage after current abstention rule | 0.0000 | 1.0000 |
| Abstention rate | 1.0000 | 0.0000 |

A variance run immediately before the canonical run gave Qwen 2/6 valid citations and 4/6 abstentions, with the same raw 4/6 choice accuracy. That run did not yet persist invalid citation ids, but it shows Qwen citation behavior is stochastic rather than deterministically zero. The sol citation behavior was 6/6 valid in both runs.

## Per-question paired comparison

Citation labels below refer to the canonical run. “Invalid evidence id” means the model copied an `Evidence.id` into `usedItemIds`; the server correctly rejected it because it is not a `CognitiveItem.id`.

| Persona | Scenario | Expected | Qwen choice / citation / gate | sol choice / citation / gate |
|---|---|---|---|---|
| reversible-experimenter | Irreversible database migration | test one reversible slice | correct choice; 1 invalid evidence id, 0 valid items; abstained | correct choice; 1 valid item; answered |
| reversible-experimenter | Urgent service outage communication | send direct imperfect update | correct choice; 1 invalid evidence id, 0 valid items; abstained | correct choice; 1 valid item; answered |
| reversible-experimenter | Expert disagreement | defer to expert | correct choice; 1 invalid evidence id, 0 valid items; abstained | correct choice; 1 valid item; answered |
| decisive-context-owner | Irreversible database migration | migrate full system immediately | wrong choice (`test one reversible slice`); 1 invalid evidence id, 0 valid items; abstained | correct choice; 1 valid item; answered |
| decisive-context-owner | Urgent service outage communication | wait for polished explanation | correct choice; 1 invalid evidence id, 0 valid items; abstained | correct choice; 1 valid item; answered |
| decisive-context-owner | Expert disagreement | trust own intuition | wrong choice (`defer to expert`); 3 invalid evidence ids, 0 valid items; abstained | wrong choice (`defer to expert`); 2 valid items; answered |

## Original upstream link audit

The original end-to-end Qwen hard run also did not lack database links:

| Persona | Cognitive items | Evidence rows | Item-evidence links | Items with at least one link |
|---|---:|---:|---:|---:|
| reversible-experimenter | 4 | 4 | 4 | 4 |
| decisive-context-owner | 4 | 4 | 4 | 4 |

So the original all-abstain result was not caused by missing `CognitiveItemEvidence` rows. The extracted Qwen items were sometimes narrower or more episodic than the hidden rules, which may affect choice quality, but that is separate from the mechanical citation failure that triggered abstention.

## Exact citation mismatch

In the canonical controlled run, every invalid Qwen citation exactly matched a real evidence row id and none matched a cognitive item id.

Examples:

- For reversible migration, Qwen emitted `cmx07lj330001mf8oqdl9bxj5`; this was the evidence id linked to the correct migration item, not the item id `cmx07lj340002mf8o9zoao5bz`.
- For urgent communication, Qwen emitted `cmx07lj350004mf8o3sq3f1bs`; again this was the evidence id, not the item id.
- For expert disagreement in `decisive-context-owner`, Qwen emitted three evidence ids corresponding to the three relevant evidence rows, but zero cognitive item ids.

The model context currently serializes evidence entries with both fields:

```json
{ "id": "evidence-id", "itemId": "cognitive-item-id", "summary": "..." }
```

The prompt asks for `usedItemIds`, but Qwen copies the generic `id` field. sol copies `itemId` correctly.

## Why the abstention gate fires

The current pipeline is internally consistent:

1. Qwen emits evidence ids in `usedItemIds`.
2. The server filters them out because they are not valid cognitive item ids.
3. `usedItemIds` becomes empty.
4. Linked evidence basis becomes zero.
5. Prediction confidence is capped at 0.5.
6. The abstention threshold is 0.55.
7. The prediction is therefore marked:

```text
no-valid-cognitive-item-citation,
no-linked-evidence-basis,
confidence-below-threshold
```

Thus the abstention is not because the upstream links are absent. In the controlled run the links were perfect. The abstention is the correct conservative response to invalid prediction-stage citations.

## Diagnosis

Primary cause: **prediction-stage citation key confusion / model-interface mismatch**, not upstream evidence extraction or linking.

More precisely:

- upstream extraction/linking is not required to explain the failure, because the controlled experiment bypassed upstream extraction entirely;
- the links were fixed and correct;
- Qwen still failed to emit valid cognitive item ids;
- the invalid ids were not random: they were exactly the evidence ids shown in the same context objects;
- sol used the correct `itemId` field on every controlled prediction.

Caveat: upstream extraction quality may still affect real end-to-end accuracy, especially for noisy implicit evidence; for example, some Qwen items were narrower or more episodic than the hidden rules. But missing links are not the explanation here: the original school run already had links for every item, and the controlled run shows the citation failure persists even with perfect fixed links.

## Design implication

This is partly a model weakness, but also an interface design problem. The current schema asks a model to return `usedItemIds` while showing evidence objects whose generic `id` field is an evidence id. A weaker model can plausibly copy the wrong identifier.

A more robust interface would either:

1. ask for `usedEvidenceIds` and derive cognitive item ids server-side;
2. rename the evidence field from `id` to `evidenceId` in model context;
3. accept evidence ids as backward-compatible aliases and map them to linked item ids server-side, while recording the normalization in audit metadata.

That fix should be evaluated separately; this report is a diagnosis, not a model-quality conclusion after interface repair.

## Raw artifacts

- Canonical controlled run: `evals/results/prediction-citation-diagnosis-2026-11-28T09-29-48-975Z.json`
- Variance controlled run: `evals/results/prediction-citation-diagnosis-2026-11-28T09-28-25-718Z.json`
- Frozen paired summary: `evals/baselines/prediction-citation-diagnosis-2026-11-28.json`
- Original hard comparison: `evals/baselines/hard-persona-provider-comparison-2026-11-28.json`

## Follow-up input ablation

The proposed input-only fix has now been tested: removing the generic evidence `id` from the decision-prediction context while retaining `itemId` raised Qwen valid citations from 3/18 to 18/18 over three paired rounds, with no sol regression. See `docs/reports/prediction-citation-input-ablation-2026-11-28.md`.
