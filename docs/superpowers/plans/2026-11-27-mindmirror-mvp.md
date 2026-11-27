# MindMirror MVP Implementation Plan

> **For agentic workers:** Use superpowers:subagent-driven-development. Complete one task at a time with a focused test, an implementation report, and an independent review.

**Goal:** Build a local-first Chinese cognitive agent MVP that stores evidence-backed hypotheses and tests them through interviews, blind decision predictions, and shadow tasks.

**Architecture:** Next.js App Router serves the product UI and JSON route handlers. Prisma/SQLite owns durable, user-scoped records; domain services own confidence updates, evidence links, evaluation, and privacy filtering; a purpose-aware provider interface uses an explicit local mock by default and OpenAI-compatible HTTP only when configured.

**Tech Stack:** Next.js 16, React, TypeScript, Prisma 7 with SQLite adapter, Zod, Vitest, Lucide React, Tailwind CSS.

**Spec:** `/Users/researcher/Desktop/个人认知代理_Codex详尽任务书_20261127.md`

## Global Constraints

- Keep every persisted product record scoped to a `userId`.
- Treat confidence as a transparent heuristic in the range 0–1, never as a scientific probability.
- Predictions must be persisted before an answer and omitted from all pre-answer responses.
- Keep mock mode visibly labeled and never present it as real AI modeling.
- Do not send high-sensitivity evidence to a model by default; do not log API keys or full prompts.
- Validate external inputs and structured model output with Zod; retry invalid model output once and persist no derived cognition if it remains invalid.
- Keep all real-world actions as drafts or suggestions; never execute them automatically.
- Do not store core memory in localStorage.

---

## File Structure

- `src/app/`: App Router pages, shared shell, styles, and route handlers.
- `src/components/`: reusable navigation, evidence, confidence, and form controls.
- `src/lib/db/`: Prisma client and seed/bootstrap helpers.
- `src/lib/domain/`: pure cognition, decision scoring, diff, and metric functions.
- `src/lib/llm/`: provider contract, OpenAI-compatible and mock providers, prompts, schemas, and context redaction.
- `src/lib/services/`: persistence workflows for interviews, decisions, shadow tasks, corrections, export, and dashboard metrics.
- `prisma/schema.prisma`: relational SQLite schema for the task-book entities.
- `tests/`: unit and database-backed integration tests.
- `README.md`: setup, provider configuration, privacy boundaries, current limits, and roadmap.

## Task 1: App and Persistent Data Foundation

**Files:**
- Create: `package.json`, `tsconfig.json`, `next.config.ts`, `postcss.config.mjs`, `src/app/layout.tsx`, `src/app/globals.css`
- Create: `prisma/schema.prisma`, `prisma.config.ts`, `.env.example`, `.gitignore`
- Create: `src/lib/db/prisma.ts`, `src/lib/db/seed.ts`
- Test: `tests/db/schema.test.ts`

**Interfaces:**
- `prisma` exports one development-safe `PrismaClient` configured with the SQLite driver adapter.
- The schema contains `User`, `Conversation`, `Message`, `Evidence`, `CognitiveItem`, `CognitiveItemEvidence`, `DecisionScenario`, `Prediction`, `DecisionSample`, `PredictionEvaluation`, `ShadowTask`, `ModelRun`, and `UserCorrection`.
- All user-owned tables have `userId`; evidence links preserve support, counter, and context polarity.

- [x] Create the app manifest with scripts `dev`, `build`, `start`, `lint`, `typecheck`, `test`, `db:migrate`, `db:seed`, and `db:setup`; install Next, React, Prisma 7, SQLite adapter, Zod, Vitest, Tailwind, and Lucide React.
- [x] Define Prisma relations, enum-like string fields, indexes, and deletion behavior. Keep predictions, answers, and evaluations in separate tables.
- [x] Configure the Prisma 7 adapter and singleton, then create the first migration and seed script.
- [x] Add a database integration test that creates a user, evidence, and linked cognitive item and verifies cascading link cleanup without deleting the evidence record. Owner-boundary insert/update and optional-delete behavior are covered as well.
- [x] Run the migration, seed, and `npm run test -- tests/db/schema.test.ts`; verify a fresh database contains one clearly fictional demo user.

## Task 2: Domain Rules and Provider Boundary

**Files:**
- Create: `src/lib/domain/cognition.ts`, `src/lib/domain/decisions.ts`, `src/lib/domain/shadow.ts`, `src/lib/domain/metrics.ts`
- Create: `src/lib/llm/types.ts`, `src/lib/llm/schemas.ts`, `src/lib/llm/prompts.ts`, `src/lib/llm/context.ts`, `src/lib/llm/providers/mock.ts`, `src/lib/llm/providers/openai-compatible.ts`, `src/lib/llm/index.ts`
- Test: `tests/domain/cognition.test.ts`, `tests/domain/decisions.test.ts`, `tests/domain/shadow.test.ts`, `tests/llm/context.test.ts`, `tests/llm/provider.test.ts`

**Interfaces:**
- `updateConfidence(current, polarity, distinctContext?)` returns a clamped confidence and a status transition.
- `evaluatePrediction(prediction, answer)` returns choice correctness, reason score, and calibration error.
- `compareDrafts(draft, finalText)` returns normalized edit distance and similarity.
- `ModelProvider.run<T>(purpose, input, schema)` validates every structured result; the caller may retry once.
- `buildModelContext()` includes only relevant low/medium-sensitivity summaries unless the request explicitly opts in; high sensitivity stays excluded by default.

- [x] Write failing tests for confidence clamping, explicit denial, counter-evidence, prediction scoring, edit distance, and metric denominators.
- [x] Run each focused test and confirm it fails because the domain functions are missing.
- [x] Implement the pure functions and verify the focused tests pass.
- [x] Define Zod schemas and purpose-specific prompt builders for chat reply, extraction, hypothesis update, probe design, decision prediction, shadow generation, and evaluation.
- [x] Implement the deterministic mock provider with restrained hypotheses and an explicit provider label; implement OpenAI-compatible fetch from environment variables only.
- [x] Test malformed structured output retry behavior and assert that the context builder excludes high-sensitivity evidence and raw full-history messages.

## Task 3: Persistence Workflows and API Contracts

**Files:**
- Create: `src/lib/services/interview.ts`, `src/lib/services/decisions.ts`, `src/lib/services/shadow.ts`, `src/lib/services/cognition.ts`, `src/lib/services/metrics.ts`, `src/lib/services/export.ts`
- Create: `src/app/api/dashboard/route.ts`, `src/app/api/interview/route.ts`, `src/app/api/cognition/[id]/route.ts`, `src/app/api/decisions/route.ts`, `src/app/api/decisions/[id]/answer/route.ts`, `src/app/api/shadow/route.ts`, `src/app/api/shadow/[id]/route.ts`, `src/app/api/export/route.ts`, `src/app/api/account/route.ts`
- Test: `tests/services/interview.test.ts`, `tests/services/decisions.test.ts`, `tests/services/shadow.test.ts`, `tests/services/privacy.test.ts`

**Interfaces:**
- `submitInterview(userId, text, context)` persists the user message, source evidence, candidate hypothesis, evidence links, and at most one best probe.
- `prepareDecision(userId, scenarioId)` persists a prediction before returning only scenario details and answer options.
- `answerDecision(userId, scenarioId, choice, reason)` evaluates the stored prediction and returns the reveal only after saving the answer.
- `saveShadowResult(userId, taskId, finalText, rating, feedback)` saves the final text and creates evidence/correction when the user made a meaningful edit.
- `exportUserData(userId)` returns JSON containing all user-owned records; account deletion removes them transactionally.

- [x] Write service tests proving pre-answer decision responses contain no prediction fields, answer uses the already-saved prediction, and denial creates auditable correction/counter-evidence.
- [x] Run tests to confirm they fail on the missing service workflows.
- [x] Implement service transactions and route handlers with Zod request parsing and non-sensitive errors.
- [x] Add delete/edit/expire operations for cognitive items and evidence; recompute linked item confidence/state when evidence is removed.
- [x] Add metric queries using persisted prediction evaluations and shadow task outcomes, not fixture constants.
- [x] Run service and privacy tests against a disposable SQLite database.

## Task 4: Product Interface

**Files:**
- Create: `src/app/page.tsx`, `src/app/interview/page.tsx`, `src/app/cognition/page.tsx`, `src/app/decisions/page.tsx`, `src/app/shadow/page.tsx`, `src/app/memory/page.tsx`, `src/app/metrics/page.tsx`
- Create: `src/components/app-shell.tsx`, `src/components/status-badge.tsx`, `src/components/evidence-list.tsx`, `src/components/confidence-bar.tsx`, `src/components/metric-chart.tsx`, `src/components/toast.tsx`
- Modify: `src/app/globals.css`
- Test: `tests/ui/smoke.spec.ts`

**Interfaces:**
- `AppShell` provides route navigation, active route state, a visible mock/provider indicator, and a responsive mobile navigation.
- `EvidenceList` shows quote, source, evidence kind, sensitivity, and polarity.
- `MetricChart` accepts computed metric series and labels empty states without inventing values.

- [x] Build the shared shell and dashboard using server-persisted counts, one high-value probe, latest prediction outcome, and visible mock status.
- [x] Build the interview and cognition views with hypothesis status, confidence, scope, support/counter evidence, probe, edit, deny, expire, and delete controls.
- [x] Build the decision view so the sealed prediction is never rendered before answer submission; reveal choice, reason, confidence, and correction controls only after evaluation.
- [x] Build the shadow task draft/final/feedback workflow, the memory audit filters and JSON export, and a metrics view backed by real persisted outcomes.
- [x] Add responsive layout, keyboard labels, clear loading/error/empty states, and restrained research-tool styling with multi-color status/metric visuals.
- [x] Run the UI smoke tests against the running local app and verify all seven routes render.

## Task 5: Seed, Documentation, and End-to-End Verification

**Files:**
- Modify: `src/lib/db/seed.ts`, `package.json`, `README.md`
- Create: `tests/e2e/core-loop.spec.ts`

- [x] Seed fictional evidence and cognitive items with both support and conflict, three scenarios including one evaluated prediction, and one completed shadow task.
- [x] Document local setup, SQLite location, mock mode, Qwen and DeepSeek OpenAI-compatible environment examples, schema overview, evidence loop, privacy controls, limits, and next steps.
- [x] Add a Playwright flow that submits interview evidence, denies a hypothesis, completes one blind decision test, saves a shadow edit, and downloads JSON export.
- [x] Run `npm run lint`, `npm run typecheck`, `npm run test`, `npm run build`, and the Playwright flow; fix failures before proceeding.
- [x] Start one long-lived dev server, record its reported port, confirm the port is listening and exact preview URL returns HTTP successfully, then inspect desktop and mobile browser renders and console errors.

Final recheck (2026-11-28): lint, typecheck, 42 Vitest tests, webpack build, and Playwright (1/1) passed. Playwright used an isolated temporary SQLite database and fictional seed data. Preview: `http://127.0.0.1:3212/` returned HTTP 200 and was confirmed listening. Desktop (1440×900) and mobile (390×844) renders showed the Mock label, no horizontal overflow, and no page errors. CUA browser access was unavailable in this session; screenshots were inspected from the repository's installed Chrome via Playwright. No external model endpoint was called.

## Self-Review

- Spec coverage: the interview/evidence loop, cognition controls, blind prediction, user correction, shadow task, metrics, audit/export, mock mode, privacy filtering, seed, README, and automated checks each have an implementation task.
- Deferred by scope: multi-user login, vector search, local-model integration, advanced text-diff visualization, and calibration curves beyond a computed mean error.
- Priority reconciliation: the task book marks ShadowTask P1 but requires a working shadow-task path in acceptance criteria; this plan includes the basic draft/edit/feedback flow and defers advanced style analytics.
- Data privacy check: high-sensitivity material is structurally supported, omitted from provider context by default, and excluded from prompt logs.
- Decision integrity check: prediction persistence occurs before answer, and the pre-answer response contract does not contain prediction data.
