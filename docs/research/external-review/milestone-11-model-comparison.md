# Milestone 11 model comparison: qwen3.8-flash learning-curve rerun

## Purpose and design

This milestone reran the frozen `learning-curve-v1` benchmark with `qwen3.8-flash` through Alibaba DashScope's OpenAI-compatible interface and compared it with the committed `Qwen3.5-35B-A3B` baseline. The question was whether the earlier negative passive-learning result was primarily a weak-model artifact or a persistent MindMirror methodology result.

The scientific objects were unchanged:

- public input fixture `evals/fixtures/learning-curve-public.fixture.json`;
- scoring fixture `evals/fixtures/learning-curve-scoring.fixture.json`;
- protocol `evals/protocols/learning-curve-v1.md`;
- A/B/C arms, confidence threshold, citation policy, sealed scoring semantics, and reversal-pair construction.

No fixture, scoring rule, or answer key was changed. The comparison remains synthetic and does not establish real-user personalization.

## Harness compatibility work disclosed before scoring

The first qwen3.8-flash attempt was scientifically invalid: 357/576 rows ended as `provider-output-validation-error` (352 opaque HTTP 400 failures, 4 premature JSON endings, and 1 aborted stream). Those rows are not used as behavioral evidence.

Direct probes then showed that this reasoning-oriented hybrid model can spend most or all of a small completion allowance on hidden reasoning before visible JSON. With a 512-token completion cap one probe returned no visible answer and finished for length; the same style of prompt succeeded with a larger allowance. The exact cause of the clustered HTTP 400 responses remains unproven because the old provider discarded response bodies, but the operational failure modes were clear.

The harness was therefore made model-compatible rather than benchmark-specific:

- configurable provider timeout `MINDMIRROR_PROVIDER_TIMEOUT_MS` (benchmark value 180000 ms);
- configurable total completion allowance `MINDMIRROR_PROVIDER_MAX_COMPLETION_TOKENS` (benchmark value 16384, including reasoning tokens where the endpoint accounts for them there);
- optional reasoning cap `MINDMIRROR_PROVIDER_THINKING_BUDGET` (benchmark value 8192);
- streamed body-read failures now join the retry loop;
- retryable HTTP statuses now include the observed transient 400 class, and final HTTP errors retain a truncated response body;
- malformed visible JSON is converted into the normal structured-output validation retry path instead of escaping as a raw parse exception;
- provider telemetry is captured before final schema validation, including failed structured outputs that still consumed tokens;
- benchmark reports now include ingestion audits, per-row usage accounting, provider configuration, and counts of failed C decision rows.

This is a measurement-comparability disclosure, not a claim that retrying HTTP 400 is universally correct. If a future error body proves a permanent client error, that class should be narrowed again. The reasoning cap also means this run measured bounded reasoning, not the provider's unconstrained maximum reasoning mode; the same setting applied to every arm and stage.

## Run validity

A one-persona pilot completed 72/72 rows with zero provider validation errors and zero ingestion errors before the full run. The full run then completed:

| validity check | result |
|---|---:|
| rows completed | 576/576 |
| provider-output-validation-error rows | 0 |
| ingestion errors | 0 |
| interview rounds ingested | 168 |
| interview model runs | 168 |
| cognitive items created | 168 |
| stage-0 stages with no items | 8/8, as expected before ingestion |
| C rows with citations after ingestion | 144/144 across stages 3/6/12 |

Extraction is therefore no longer a null-path artifact: evidence rows, cognitive items, citations, and model-run telemetry were actually produced. However, item count exactly equals round count at stage 12, indicating weak consolidation: the pipeline still tends to store one new hypothesis per round rather than merging episodic observations into stable conditional rules.

## Main result: negative round-12 result persists, but attenuates

Units are C minus B per 100 unseen questions; positive correct deltas and negative wrong deltas favor MindMirror.

| dialogue round | Qwen3.5 correct delta | qwen3.8 correct delta | Qwen3.5 wrong delta | qwen3.8 wrong delta |
|---:|---:|---:|---:|---:|
| 0 | 0.0 | -56.3 | -16.7 | -27.1 |
| 3 | +2.1 | +4.2 | 0.0 | -4.2 |
| 6 | 0.0 | +2.1 | -2.1 | -2.1 |
| 12 | -14.6 | -8.3 | +14.6 | +8.3 |

Stage 0 is a methodological control: C has no citations yet and is required to abstain, so its large negative correct delta is expected rather than evidence of extraction failure.

The substantive rounds show a split result:

- at rounds 3 and 6 the stronger model turns the curve slightly positive for C (+4.2 and +2.1 correct per 100, with fewer wrong releases);
- at round 12, after correction and boundary information accumulate, the result remains negative: C releases 8.3 fewer correct answers and 8.3 more wrong answers per 100 than raw transcript reading;
- the round-12 penalty is smaller than in the weak-model baseline (-8.3 versus -14.6 correct; +8.3 versus +14.6 wrong), but it does not flip positive.

**Verdict: the negative passive-learning result persists at the primary round-12 endpoint. The model was a real compatibility bottleneck, but not the sole causal bottleneck. The remaining bottleneck is MindMirror's extraction/consolidation/calibration methodology.**

## Round-12 behavior

| arm | released | correct released | wrong released | abstentions | reason hits |
|---|---:|---:|---:|---:|---:|
| B raw transcript | 48/48 | 40 | 8 | 0 | 7 |
| C MindMirror | 48/48 | 36 | 12 | 0 | 5 |

By question type at round 12, correct/wrong counts out of 8 were:

| question type | B correct | B wrong | C correct | C wrong |
|---|---:|---:|---:|---:|
| reversal | 8 | 0 | 5 | 3 |
| primary-transfer | 8 | 0 | 8 | 0 |
| exception | 8 | 0 | 8 | 0 |
| correction-transfer | 8 | 0 | 8 | 0 |
| overcorrection-control | 8 | 0 | 7 | 1 |
| boundary | 0 | 8 | 0 | 8 |

Reversal-pair both-correct rate across all stage/arm pairs was 43.8% (21/48), close to the baseline's 41.7%. At round 12 specifically, B solved 4/4 reversal pairs while C solved 1/4.

Only four round-12 choices differed between B and C, and all four were C-worse:

1. `incident-first-responder` q17 (overcorrection control): C cited an overgeneralized rule that unfamiliar or irreversible incidents require a written blast-radius check, even though the scenario said the familiar-incident trigger was the only clear condition and the exception was absent.
2. `incident-planner` q19 (reversal): C inferred that a familiar recurring queue incident implied a known reversible mitigation. Raw B correctly refused that inference because the scenario did not state a known reversible mitigation.
3. `expert-deferrer` q37 (reversal): C trusted contextual evidence where the corrected primary rule required deferring to expert judgment.
4. `validation-guardian` q31 (reversal): C over-applied the public-deadline broad-demo exception instead of preserving the validation-first primary rule.

The boundary result needs separate interpretation. Both B and C answered all eight boundary questions incorrectly by choosing the explicit abstain/ask option, while the scoring key expects application of the primary rule under partial trigger evidence. This cancels in the C-minus-B comparison, but it also reveals a calibration/rubric ambiguity that should be adjudicated before expanding the benchmark.

## Cost and runtime

Full-run provider accounting uses the qwen3.8-flash prices specified for this experiment: input ¥1 per million tokens and output ¥3 per million tokens. Output tokens include reasoning tokens where reported by the provider.

| metric | full run |
|---|---:|
| wall-clock time | 42.94 min |
| serialized provider latency | 9682.8 s |
| provider calls | 753 |
| input tokens | 637,695 |
| output tokens | 981,552 |
| total tokens | 1,619,247 |
| estimated cost | ¥3.582351 |

The successful one-persona pilot added 96 calls and 198,939 total tokens (estimated ¥0.437057). Small direct compatibility probes added minor additional usage outside the benchmark report.

## Interpretation

1. **Provider compatibility was real.** The original run was dominated by validation failures; after timeout, token-budget, stream-read retry, validation-retry, and telemetry fixes, the full rerun had zero validation failures.
2. **A stronger model improves early learning.** At rounds 3 and 6 C becomes slightly better than B, rather than merely less bad. Structured extraction plus citations can help when the dialogue contains a clean primary rule and limited correction history.
3. **The model upgrade does not solve late-stage correction integration.** Round 12 still favors raw transcript reading. The failure is concentrated in reversal and overcorrection-control questions, not in primary-transfer, exception, or correction-transfer questions.
4. **Extraction quality is the main remaining bottleneck.** Items are created, but they are often narrow episodic hypotheses or overbroad trigger paraphrases. Storing only the first hypothesis and weakly consolidating across rounds can preserve polarity errors or invite unsupported exception inferences.
5. **Raw transcript reading is a strong ceiling for this benchmark.** With only 12 rounds of concise synthetic dialogue, a strong model can directly reconstruct the rule structure. MindMirror must beat that ceiling through accurate consolidation, not merely through citation formatting.

## Next methodological steps

1. Split episodic observations from stable conditional rules in the extraction schema; store trigger polarity, exception conditions, correction status, and confidence separately rather than selecting only the first hypothesis.
2. Strengthen cross-round consolidation and dedupe so stage-12 contexts contain a small number of maintained rules rather than one new item per round.
3. Add verifier or predictor penalties for unstated reversibility, unknown mitigation, and trigger-polarity inversion; require explicit textual support before treating an exception as active.
4. Adjudicate the boundary-question rubric: either teach partial-trigger release consistently or revise the expected answers so the benchmark measures the intended behavior.
5. Repeat only after these methodology changes; simply increasing model reasoning further is unlikely to address the round-12 reversal/overcorrection failure mode.

## Provenance

Raw local artifacts from the completed run are `evals/results/learning-curve-rows-2026-11-29T04-29-03-132Z.jsonl` and `evals/results/learning-curve-report-2026-11-29T04-29-03-132Z.json`. The results directory remains intentionally local/gitignored; this document is the public comparison record. The committed weak-model baseline remains `evals/baselines/learning-curve-qwen-2026-11-28.json` with its reviewed rows beside it.
