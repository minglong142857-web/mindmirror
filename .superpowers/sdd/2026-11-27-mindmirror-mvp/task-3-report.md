# Task 3 Report: Persistence Workflows and API Contracts

## Implemented

- Added user-scoped interview, decision, shadow-task, cognition, metrics, export, and deletion services.
- Interview submission validates extraction and probe output before opening a write transaction. It persists the user message, source evidence, one candidate assumption, its evidence link, and at most one best probe. High-sensitivity evidence is omitted from model context by default.
- Blind decisions persist predictions before returning only scenario details and answer options. Answer submission reads the pending prediction from storage, saves the answer and evaluation transactionally, then returns the reveal. A mismatch creates counter-evidence and an auditable correction without deleting earlier evidence.
- Added scoped edit, deny, expire, and delete operations for cognitive items and evidence. Evidence deletion recomputes linked item confidence/status from remaining evidence.
- Shadow completion persists the final text and records significant edits as evidence and corrections. Metrics use saved evaluations, corrections, and shadow outcomes. JSON export includes only user-owned data; account deletion uses a database transaction and cascades owned rows.
- Added API handlers that resolve the fictional demo user server-side, validate request fields at service boundaries, and return sanitized errors. No route accepts `userId` as authority from request JSON.
- Added a Vitest config with file parallelism disabled because the SQLite adapter uses a single local connection and concurrent file-level transactions timed out during integration testing.

## Test-Driven Evidence

Before implementation, `DATABASE_URL=file:/tmp/mindmirror-task3-red.db npm test -- tests/services` failed with four expected module-resolution errors for the missing service modules. After implementation, service integration tests passed against a migrated disposable SQLite database.

## Verification

Database bootstrap and migration:

```text
DATABASE_URL=file:./prisma/task3-test.db npx tsx src/lib/db/prepare.ts
DEBUG='prisma:*' DATABASE_URL=file:./prisma/task3-test.db npx prisma migrate deploy
```

Result: all four existing migrations applied successfully to `prisma/task3-test.db`; the seeded development database was not used for integration tests.

Final verification commands and results:

```text
DATABASE_URL=file:./prisma/task3-test.db npm test
11 test files passed; 34 tests passed.

npm run lint
Passed with no warnings or errors.

npm run typecheck
Passed.

DATABASE_URL=file:./prisma/task3-test.db npm run build
Passed. Next.js production build included all Task 3 API routes.

git diff --check
Passed.
```

The disposable database file was removed after verification. No seed scenarios were added.

## Concerns

- Account deletion is exposed as a server-side demo-user `DELETE` route because the MVP has no authentication; this matches the requested single-demo-user API contract but should be revisited when login is introduced.

## Fix-Round 1

Review findings addressed:

- High-sensitivity interview submissions now persist locally and skip every provider call by default. They create no candidate cognition unless `allowThirdPartyProcessing: true` is explicitly supplied. The local-only response identifies that path.
- The deterministic mock now chooses the first supplied scenario option with 0.05 confidence and an explicit mock-only placeholder reason. Decision model output is refined with a scenario-specific Zod rule, so a provider choice outside the supplied options is retried once and rejected without persistence.
- Interview prior evidence queries and decision cognition contexts exclude evidence with `expiresAt <= now`; decision context also excludes expired cognition status items.

TDD evidence: before the fix, the new focused tests failed on five expected findings: the high-sensitivity submission called the provider; expired evidence appeared in interview and decision contexts; the mock persisted an empty choice; and an out-of-options model choice was accepted.

Disposable database preparation and migration:

```text
DATABASE_URL=file:./prisma/fix1-test.db npx tsx src/lib/db/prepare.ts
DEBUG='prisma:*' DATABASE_URL=file:./prisma/fix1-test.db npx prisma migrate deploy
```

Result: all four existing migrations applied successfully to `prisma/fix1-test.db`.

Fix-round verification:

```text
DATABASE_URL=file:./prisma/fix1-test.db npm test -- tests/services
4 test files passed; 16 tests passed.

DATABASE_URL=file:./prisma/fix1-test.db npm test
11 test files passed; 40 tests passed.

npm run lint
Passed with no warnings or errors.

npm run typecheck
Passed.

DATABASE_URL=file:./prisma/fix1-test.db npm run build
Passed. The production build included all API routes.

git diff --check
Passed.
```

The fix-round disposable database file was removed after verification. No real-model behavior was exercised because API credentials were not configured.

## Fix-Round 2

Preserved scenario option strings exactly in decision prediction validation and answer validation. Options containing only whitespace remain invalid. This keeps the predicted value identical to the option returned to the client, and answer submission validates the original choice string without trimming it.

TDD evidence: the new padded-option regression initially failed with `ModelOutputValidationError` because validation trimmed the stored option but the provider returned its original padded value. After the fix, the test confirmed the returned option, stored prediction, and saved answer all match exactly and the evaluation marks that choice correct.

Disposable database setup:

```text
DATABASE_URL=file:./prisma/fix2-test.db npx tsx src/lib/db/prepare.ts
DATABASE_URL=file:./prisma/fix2-test.db npx prisma migrate deploy
```

Result: all four existing migrations applied successfully to `prisma/fix2-test.db`.

Fix-round 2 verification:

```text
DATABASE_URL=file:./prisma/fix2-test.db npm test -- tests/services/decisions.test.ts
1 test file passed; 6 tests passed.

npm run lint
Passed with no warnings or errors.

npm run typecheck
Passed.
```

The fix-round 2 disposable database file was removed after verification.
