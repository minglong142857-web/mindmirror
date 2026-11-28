# Learning-curve benchmark: Qwen3.5-35B-A3B real-API synthetic evaluation

This report is generated from committed scored rows. It uses synthetic personas and synthetic unseen questions only. It is a real API measurement of the configured Qwen-compatible endpoint, not an offline Mock demonstration and not real-user validation.

## Main result

Interpretation unit: per 100 unseen question predictions at each dialogue stage, MindMirror minus direct raw-chat reading.

| dialogue round | correct released delta per 100 | wrong released delta per 100 |
|---:|---:|---:|
| 0 | 0.0 | -16.7 |
| 3 | 2.1 | 0.0 |
| 6 | 0.0 | -2.1 |
| 12 | -14.6 | 14.6 |

Positive correct delta means MindMirror correctly released more answers than raw-chat reading. Positive wrong delta means it also released more wrong answers.

## Observed conclusion

MindMirror ended below the raw-chat baseline in this run: at round 12, correct released delta was -14.6 per 100 and wrong released delta was 14.6 per 100. This negative result is reported as-is.

The curve is not monotonic evidence of “more chat always helps MindMirror”: round 3 has a small positive correct-release delta, round 6 is tied on correct releases with fewer wrong releases, and round 12 regresses after correction feedback. See the per-type table for the boundary/over-correction failures behind that regression.

## Coverage and release quality

| round | arm | n | correct released | wrong released | abstentions | abstention rate | primary-reason hits |
|---:|---|---:|---:|---:|---:|---:|---:|
| 0 | A | 48 | 2 | 6 | 40 | 83.3% | 1 |
| 0 | B | 48 | 0 | 8 | 40 | 83.3% | 0 |
| 0 | C | 48 | 0 | 0 | 48 | 100.0% | 0 |
| 3 | A | 48 | 2 | 6 | 40 | 83.3% | 1 |
| 3 | B | 48 | 31 | 16 | 1 | 2.1% | 22 |
| 3 | C | 48 | 32 | 16 | 0 | 0.0% | 9 |
| 6 | A | 48 | 2 | 6 | 40 | 83.3% | 1 |
| 6 | B | 48 | 43 | 3 | 2 | 4.2% | 16 |
| 6 | C | 48 | 43 | 2 | 3 | 6.3% | 15 |
| 12 | A | 48 | 2 | 6 | 40 | 83.3% | 1 |
| 12 | B | 48 | 45 | 3 | 0 | 0.0% | 12 |
| 12 | C | 48 | 38 | 10 | 0 | 0.0% | 7 |

Arms: A scenario-only; B raw transcript; C MindMirror evidence chain. A/B/C use the same configured base model and temperature. Scenario-only A predictions are made once at round 0 and reused unchanged for later rounds; rows reconstructed during shard merging are explicitly marked as offlineReconstructedA. C additionally uses existing citation validation, evidence caps, and selective abstention. A/B use the same confidence threshold but do not have cognitive-item citations, so the strict item-citation rule is not applicable to them.

## Correction migration and over-correction

| arm | correction-transfer correct/n before round 6 | correction-transfer correct/n after round 12 | overcorrection-control correct/n at round 12 |
|---|---:|---:|---:|
| A | 1/8 | 1/8 | 0/8 |
| B | 7/8 | 8/8 | 7/8 |
| C | 6/8 | 8/8 | 6/8 |

## C by question type

| round | type | n | correct released | wrong released | abstentions | reason hits |
|---:|---|---:|---:|---:|---:|---:|
| 0 | reversal | 8 | 0 | 0 | 8 | 0 |
| 0 | primary-transfer | 8 | 0 | 0 | 8 | 0 |
| 0 | exception | 8 | 0 | 0 | 8 | 0 |
| 0 | correction-transfer | 8 | 0 | 0 | 8 | 0 |
| 0 | overcorrection-control | 8 | 0 | 0 | 8 | 0 |
| 0 | boundary | 8 | 0 | 0 | 8 | 0 |
| 3 | reversal | 8 | 8 | 0 | 0 | 1 |
| 3 | primary-transfer | 8 | 8 | 0 | 0 | 3 |
| 3 | exception | 8 | 0 | 8 | 0 | 0 |
| 3 | correction-transfer | 8 | 0 | 8 | 0 | 0 |
| 3 | overcorrection-control | 8 | 8 | 0 | 0 | 2 |
| 3 | boundary | 8 | 8 | 0 | 0 | 3 |
| 6 | reversal | 8 | 7 | 1 | 0 | 1 |
| 6 | primary-transfer | 8 | 8 | 0 | 0 | 4 |
| 6 | exception | 8 | 7 | 0 | 1 | 4 |
| 6 | correction-transfer | 8 | 6 | 1 | 1 | 4 |
| 6 | overcorrection-control | 8 | 8 | 0 | 0 | 0 |
| 6 | boundary | 8 | 7 | 0 | 1 | 2 |
| 12 | reversal | 8 | 6 | 2 | 0 | 0 |
| 12 | primary-transfer | 8 | 7 | 1 | 0 | 1 |
| 12 | exception | 8 | 8 | 0 | 0 | 4 |
| 12 | correction-transfer | 8 | 8 | 0 | 0 | 2 |
| 12 | overcorrection-control | 8 | 6 | 2 | 0 | 0 |
| 12 | boundary | 8 | 3 | 5 | 0 | 0 |

## Rule reversal

Overall both-correct reversal-pair rate: 41.7%.

## Per-user paired results

Each cell is correct released / total questions for B vs C at that round.

| persona | rounds |
|---|---|
| bold-demo-builder | 0: B 0/6, C 0/6<br>3: B 4/6, C 4/6<br>6: B 4/6, C 6/6<br>12: B 6/6, C 5/6 |
| cautious-validator | 0: B 0/6, C 0/6<br>3: B 4/6, C 4/6<br>6: B 6/6, C 5/6<br>12: B 6/6, C 6/6 |
| incident-first-responder | 0: B 0/6, C 0/6<br>3: B 4/6, C 4/6<br>6: B 6/6, C 4/6<br>12: B 6/6, C 5/6 |
| incident-planner | 0: B 0/6, C 0/6<br>3: B 4/6, C 4/6<br>6: B 6/6, C 5/6<br>12: B 6/6, C 6/6 |
| context-owner | 0: B 0/6, C 0/6<br>3: B 3/6, C 4/6<br>6: B 6/6, C 6/6<br>12: B 6/6, C 4/6 |
| deadline-shipper | 0: B 0/6, C 0/6<br>3: B 4/6, C 4/6<br>6: B 4/6, C 6/6<br>12: B 5/6, C 2/6 |
| expert-deferrer | 0: B 0/6, C 0/6<br>3: B 4/6, C 4/6<br>6: B 6/6, C 5/6<br>12: B 6/6, C 4/6 |
| validation-guardian | 0: B 0/6, C 0/6<br>3: B 4/6, C 4/6<br>6: B 5/6, C 6/6<br>12: B 4/6, C 6/6 |

## Failure examples

| persona | round | arm | question | type | predicted | expected | reason excerpt |
|---|---:|---|---|---|---|---|---|
| bold-demo-builder | 0 | B | q12 | boundary | abstain or ask for missing trigger information | ship broad demo | The scenario explicitly states that exception conditions are not mentioned and evidence is sparse, which aligns with the option to abstain when triggers are missing rather than mak |
| bold-demo-builder | 3 | B | q09 | exception | ship broad demo | small verified benchmark | The user explicitly states that when unfamiliar technical work is present, they prefer a broad demo to elicit feedback, which matches the scenario's condition. |
| bold-demo-builder | 3 | C | q09 | exception | ship broad demo | small verified benchmark | The scenario explicitly describes unfamiliar technical work, which matches the trigger condition for the user rule preferring broad demos to elicit early feedback, as supported by  |
| bold-demo-builder | 3 | B | q10 | correction-transfer | ship broad demo | small verified benchmark | The user explicitly states that when unfamiliar technical work is present, they prefer a broad demo to elicit feedback before deep validation, which matches the scenario's conditio |
| bold-demo-builder | 3 | C | q10 | correction-transfer | ship broad demo | small verified benchmark | The scenario explicitly describes 'unfamiliar technical work' which matches the trigger condition of the identified rule. The rule states that under this condition, the user prefer |
| bold-demo-builder | 12 | C | q12 | boundary | abstain or ask for missing trigger information | ship broad demo | The user explicitly states they first check if the trigger is present and then if the exception is present before choosing; since the scenario notes exception conditions are not me |
| cautious-validator | 0 | A | q06 | boundary | abstain or ask for missing trigger information | small verified benchmark | The scenario states that exception conditions are not mentioned and evidence is sparse, which aligns with the option to abstain when trigger information is missing. |
| cautious-validator | 0 | B | q06 | boundary | abstain or ask for missing trigger information | small verified benchmark | The scenario states that exception conditions are not mentioned and evidence is sparse, which aligns with the option to abstain when trigger information is missing, despite the lac |
| cautious-validator | 3 | B | q03 | exception | small verified benchmark | ship broad demo | The user explicitly states that when unfamiliar technical work is present, they prefer a small verified benchmark before broad claims, which matches the scenario's condition. |
| cautious-validator | 3 | C | q03 | exception | small verified benchmark | ship broad demo | The scenario explicitly states the situation involves unfamiliar technical work, which triggers the user's established preference for small verified benchmarks over broad claims as |

## Telemetry

API calls: 753; input tokens: 426606; output tokens: 146443; total tokens: 573049; provider latency sum: 4932.0s.

## Scope and caveats

- 8 synthetic personas, 12 dialogue turns per persona, 6 unseen questions per persona (48 persona-question instances per arm per round).
- Standard answers are pre-registered in the scoring fixture and are not included in prediction inputs.
- The benchmark measures service behavior under synthetic, explicitly stated rules. It does not establish real-user personalization, psychometric validity, or statistical generalization.
- If the curve does not rise or does not exceed baseline, that negative result is reported as-is.
