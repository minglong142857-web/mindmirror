# Contributing

MindMirror is a local-first research framework for auditable personal cognitive modeling. Contributions should improve evidence chains, hypothesis discipline, active probing, prediction evaluation, correction loops, privacy, or provider portability. The Next.js app is a validation workbench, not the core product.

## Required checks

```sh
npm run lint
npm run typecheck
npm run test
npm run build
npm run eval:prediction
npm run verify:responses
```

`verify:responses` must stay safe by default: dry-run only unless `--live` is explicitly passed. Do not commit API keys, local `.env` files, SQLite databases, or files under `evals/results/`.

## Technical rules

- Predictions must be persisted before answers are shown.
- Model output must be schema-validated.
- Real, seed, mock, and synthetic observations must remain separable by provenance.
- High-sensitivity evidence must not enter model context by default.
- UI claims must not exceed measured evidence.
