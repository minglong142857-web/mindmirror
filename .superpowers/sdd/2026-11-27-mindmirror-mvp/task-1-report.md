# Task 1 Report: App and Persistent Data Foundation

## Result

Implemented and committed the MindMirror app foundation, Prisma 7 SQLite persistence layer, initial fictional demo user, and database integration test.

## Files Changed

- `package.json`, `package-lock.json`: Next.js 16/React 19, TypeScript, Prisma 7 with `better-sqlite3` adapter, Zod, Vitest, Tailwind, Lucide; dev/build/start/lint/typecheck/test/database scripts.
- `tsconfig.json`, `next.config.ts`, `postcss.config.mjs`, `eslint.config.mjs`, `next-env.d.ts`: app and tool configuration.
- `.env.example`, `.gitignore`: local SQLite configuration and generated/runtime exclusions.
- `src/app/layout.tsx`, `src/app/globals.css`, `src/app/page.tsx`: root shell baseline only.
- `prisma/schema.prisma`: all thirteen scoped entities and relations, indexes, string enum-like states, separate predictions/answers/evaluations, and deletion behavior.
- `prisma.config.ts`, `prisma/migrations/20261127132456_init/migration.sql`, `prisma/migrations/20261127132749_item_evidence_cascade/migration.sql`, `prisma/migrations/migration_lock.toml`: Prisma 7 configuration and initial/corrective migrations.
- `src/lib/db/prisma.ts`: development-safe singleton using PrismaBetterSqlite3.
- `src/lib/db/prepare.ts`: creates the local SQLite file and parent directory before Prisma CLI migration.
- `src/lib/db/seed.ts`: idempotent fictional demo user seed.
- `tests/db/schema.test.ts`: verifies deleting a cognitive item cascades its evidence link while preserving evidence.

## Verification

- Red test: `DATABASE_URL='file:./prisma/dev.db' npm run test -- tests/db/schema.test.ts` failed at the restrictive CognitiveItem-to-link foreign key (`Foreign key constraint violated on the foreign key`).
- Green test: same command passed: `Test Files 1 passed`, `Tests 1 passed`.
- Fresh database: `DATABASE_URL='file:/tmp/mindmirror-task1-fresh.db' npm run db:setup` applied both migrations and ran the seed successfully.
- Seed verification: fresh database contained exactly one user, `demo@mindmirror.invalid`, named `Mira Example (fictional demo)`; rerunning the seed succeeded without adding a duplicate.
- `npm run lint`: passed with no warnings or errors.
- `npm run typecheck`: passed.
- `npm run build`: passed; Next.js generated the root and not-found static routes.
- `git diff --check`: passed.

## Self-Review

- Every user-owned model (Conversation, Message, Evidence, CognitiveItem, CognitiveItemEvidence, DecisionScenario, Prediction, DecisionSample, PredictionEvaluation, ShadowTask, ModelRun, UserCorrection) carries a `userId` relation to User.
- Evidence-to-cognition links carry a `polarity` field and cascade on deletion of either linked record; deleting a cognitive item does not delete its source evidence.
- User deletion cascades through all user-scoped product records. Optional source/correction references use `SetNull` where retaining the parent record is preferable.
- Prediction, DecisionSample, and PredictionEvaluation are separate records. The Task 1 schema does not implement any domain/provider behavior.

## Concerns

- Prisma's schema engine in this environment returned an empty error when the configured SQLite file did not yet exist. The `db:migrate` script now initializes the file with `better-sqlite3`; a fresh-database `db:setup` verified this path.
- The database test uses the configured local SQLite database. Run tests serially if additional suites share the same database file.

## Commit

`19a3713f48a4c51e79de3201d6feaf9d6b6cdd74` (`feat(mindmirror): add app and sqlite data foundation`).

## Fix Round 1: User-Owned Relation Integrity

### Change

- Added compound `[parentId, userId]` relations and matching unique keys for Message→Conversation, CognitiveItemEvidence→CognitiveItem/Evidence, Prediction→DecisionScenario, DecisionSample→DecisionScenario/Prediction, and PredictionEvaluation→Prediction/DecisionSample.
- Evidence→Conversation/Message and UserCorrection→CognitiveItem/Evidence remain optional `SetNull` relations. Their SQLite migration adds insert/update triggers that reject a target owned by another user while preserving the existing behavior of clearing only the optional target id when its parent is deleted.
- Audited every relation edge in the thirteen models. Edges to User are direct user ownership FKs; edges to other user-owned models are covered by compound FKs or the four optional-reference trigger pairs above.
- Added integration coverage for cross-user Message, Evidence, and UserCorrection inserts. The original cognitive item/evidence cascade-and-preserve test remains covered.

### Red-Green Evidence

- Red: `DATABASE_URL='file:./prisma/dev.db' npm run test -- tests/db/schema.test.ts` failed because the cross-user Message insert resolved instead of rejecting (`promise resolved`); the pre-fix behavior reproduced the ownership gap.
- Green on the populated development DB: same command reported `Test Files 1 passed` and `Tests 4 passed` after applying the owner-aware migration.
- Populated migration data-retention check: applied migrations 1 and 2, inserted linked User/Conversation/Message/Evidence/CognitiveItem/CognitiveItemEvidence/DecisionScenario/Prediction/DecisionSample/PredictionEvaluation rows, then executed migration 3. It retained `Message 1`, `CognitiveItemEvidence 1`, `Prediction 1`, `DecisionSample 1`, and `PredictionEvaluation 1`.

### Fresh Database Verification

Command: `DATABASE_URL='file:/tmp/mindmirror-task1-fix1-fresh.db' npm run db:setup && DATABASE_URL='file:/tmp/mindmirror-task1-fix1-fresh.db' npm run test -- tests/db/schema.test.ts && DATABASE_URL='file:/tmp/mindmirror-task1-fix1-fresh.db' npx prisma validate`

Observed output: all three migrations applied; `Your database is now in sync with your schema.`; seed completed; `Test Files 1 passed`, `Tests 4 passed`; `The schema at prisma/schema.prisma is valid`.

- `npm run typecheck`: passed.
- `git diff --check`: passed.

### Follow-Up Concern

- Confidence remains a `Float` without a database-enforced 0–1 bound. Keep domain validation/clamping in Task 2, as requested by review; it is not included in this fix round.

### Fix Commit

`fix(mindmirror): enforce user-owned relation boundaries` (fix-round commit; see branch history).

## Fix Round 2: Optional-Reference Parent Ownership Updates

### Change

- Added migration `20261127134900_guard_optional_reference_owner_updates` with `BEFORE UPDATE OF userId` guards on Conversation, Message, CognitiveItem, and Evidence. A parent cannot change owner while an Evidence or UserCorrection owned by a different user still points to it.
- Added DB tests for owner changes across all four optional-reference parent edges and for deletion behavior. Deleting Conversation/Message still clears Evidence's optional ids; deleting CognitiveItem/Evidence still clears UserCorrection's optional ids while preserving each child row and its `userId`.

### Red-Green Evidence

- Red command: `DATABASE_URL='file:./prisma/dev.db' npm run test -- tests/db/schema.test.ts`.
- Red output before the fix: `tests/db/schema.test.ts (6 tests | 1 failed)`; `rejects changing ownership of optional-reference parents while they are referenced` failed because the Conversation ownership update promise resolved instead of rejecting.
- Green command after applying the migration: `DATABASE_URL='file:./prisma/dev.db' npx prisma migrate deploy && DATABASE_URL='file:./prisma/dev.db' npm run test -- tests/db/schema.test.ts && DATABASE_URL='file:./prisma/dev.db' npx prisma validate`.
- Green output: migration `20261127134900_guard_optional_reference_owner_updates` applied; `Test Files 1 passed`, `Tests 6 passed`; `The schema at prisma/schema.prisma is valid`.

### Fresh Database Verification

Command: `DATABASE_URL='file:/tmp/mindmirror-task1-fix2-fresh.db' npm run db:setup && DATABASE_URL='file:/tmp/mindmirror-task1-fix2-fresh.db' npm run test -- tests/db/schema.test.ts && DATABASE_URL='file:/tmp/mindmirror-task1-fix2-fresh.db' npx prisma validate && npm run typecheck && git diff --check`

Observed output: migrations `20261127132456_init`, `20261127132749_item_evidence_cascade`, `20261127133700_owner_aware_relations`, and `20261127134900_guard_optional_reference_owner_updates` applied; `Your database is now in sync with your schema.`; seed completed; `Test Files 1 passed`, `Tests 6 passed`; Prisma schema valid; TypeScript typecheck and `git diff --check` exited successfully.

### Fix Commit

`fix(mindmirror): guard optional-reference parent ownership updates` (fix-round commit; see branch history).

## Fix Round 3: Explicit SetNull Survival Assertions

- Strengthened the optional-reference deletion test to assert immediately after Conversation deletion (and its Message cascade) that Evidence still exists with `userId` intact and both `conversationId` and `messageId` set to `null`.
- Asserted UserCorrection remains after CognitiveItem deletion with only `cognitiveItemId` cleared, then remains after Evidence deletion with `evidenceId` also cleared.
- No migration changes were needed.

Command: `DATABASE_URL='file:./prisma/dev.db' npm run test -- tests/db/schema.test.ts`

Observed output:

```text
 RUN  v4.1.12 /Users/researcher/Documents/Codex/2026-11-27/zh-x/outputs/mindmirror

 Test Files 1 passed (1)
      Tests 6 passed (6)
```

### Fix Commit

`test(mindmirror): assert optional-reference deletion survival` (fix-round commit; see branch history).
