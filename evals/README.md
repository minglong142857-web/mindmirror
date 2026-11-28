# Evaluation harness

This directory is part of the technical core, not the demo UI. It measures whether predictions are accurate, calibrated, evidence-linked, and corrected.

## Commands

```sh
npm run eval:prediction
npm run eval:prediction -- path/to/observations.json
npm run verify:responses
npm run verify:responses -- --live --all --repeat=3
npm run verify:responses -- --live
```

`eval:prediction` reads JSON observations and prints aggregate metrics separated by provenance (`real`, `seed`, `mock`, `synthetic`, or custom labels). Core metrics:

- accuracy;
- mean confidence;
- Brier score;
- expected calibration error with bounded bins;
- correction rate;
- evidence coverage and mean evidence count.

`report:cost` aggregates token usage stored in modelRun telemetry and estimates cost under explicit simple pricing assumptions.

`export:predictions` converts persisted answered predictions into observations, expanding `usedItemIds` into linked evidence IDs. `verify:decision-loop` runs the application-level prepare-answer-evaluate loop; dry-run by default, live only with `--live`.

`verify:responses` is a provider contract check. Inputs are frozen in `evals/benchmarks/synthetic-provider-contract.v1.json` so repeated measurements are comparable. Without `--live` it only prints the exact synthetic input and redacted configuration. With `--live` it sends small non-personal scenarios; `--repeat=N` repeats the contract benchmark and reports per-purpose success rate, latency, input/output tokens to the configured Responses provider, validates the returned schema, records latency and usage, and writes a local report under `evals/results/`. That results directory is gitignored.

## Observation format

```json
[
  {
    "id": "example-1",
    "predictedChoice": "A",
    "actualChoice": "A",
    "confidence": 0.7,
    "provenance": "real",
    "evidenceIds": ["evidence-id"],
    "corrected": false
  }
]
```

The harness intentionally does not treat “sounds plausible” as success. A prediction is useful only when it was stored before the answer, can be compared with the answer, and can be grouped separately from seed/mock data.
