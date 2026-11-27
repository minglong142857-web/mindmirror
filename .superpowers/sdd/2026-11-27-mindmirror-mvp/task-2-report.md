# Task 2 Report: Domain Rules and Provider Boundary

## Delivered

- Added transparent confidence defaults from the task book: explicit statement `0.45`, behavior evidence `0.50`, unverified inference `0.25`, and corrected rewrite `0.55`. Support adds `0.05`, distinct-context support adds `0.10` and marks `confirmed`, counter-evidence subtracts `0.15` and marks `disputed`, context leaves confidence unchanged, and explicit denial sets confidence to `0` and status to `rejected`. Values are clamped to `[0, 1]`.
- Added prediction choice/reason/calibration evaluation, normalized Levenshtein draft comparison, and metric aggregation with explicit evaluation and correction denominators. Reason scoring uses token Dice overlap and supports Chinese word segmentation.
- Added Zod output contracts for all seven model purposes, purpose-specific prompt instructions, a context builder that serializes only relevant low/medium summaries by default, deterministic mock results labeled as mock, and an environment-configured OpenAI-compatible provider.
- Added a reusable two-attempt validation helper. Provider and caller schemas parse structured outputs; after invalid output remains invalid, the helper throws without returning data. No database writes or Task 3 workflows were added.
- The OpenAI-compatible provider reads only `OPENAI_API_KEY`, `OPENAI_BASE_URL`, and `OPENAI_MODEL`; it does not log prompts or credentials.

## TDD Evidence

- RED: `npm test -- tests/domain tests/llm` exited 1 before implementation. Vitest reported 6 failed suites because the requested domain and LLM modules did not exist.
- GREEN focused: `npm test -- tests/domain tests/llm` exited 0; 6 files and 16 tests passed.
- Full tests: `npm test` exited 0; 7 files and 22 tests passed.
- Lint: `npm run lint` exited 0.
- Types: `npm run typecheck` exited 0.

The domain and LLM focus suite was rerun after the final metric and Chinese-tokenization changes and remained green.

## Fix-Round 1: Bound Repeated-Token Reason Scores

- RED command: `npm test -- tests/domain/decisions.test.ts` exited 1. Exact failing output:

  ```text
  × keeps reason similarity within zero and one when a token repeats
  AssertionError: expected 1.333333 to be 1
  Test Files  1 failed (1)
  Tests  1 failed | 3 passed (4)
  ```

- The fix normalizes both reason token lists to sets before calculating Dice overlap. The regression asserts the repeated-token score is exactly `1` and also checks the score stays within `[0, 1]`; the existing ordinary-token score remains covered.
- GREEN command: `npm test -- tests/domain/decisions.test.ts` exited 0. Exact summary:

  ```text
  Test Files  1 passed (1)
  Tests  4 passed (4)
  ```

- Final verification: `npm test` exited 0 (`7` files, `23` tests passed); `npm run lint` and `npm run typecheck` both exited 0.
- Retry-helper review: the initial helper retried and masked provider/network failures. Fix-Round 2 below resolves this by retrying only schema validation failures and preserving provider errors unchanged.

## Fix-Round 2: Preserve Provider Errors

- RED command: `npm test -- tests/llm/provider.test.ts` exited 1. Exact failing output:

  ```text
  × propagates provider failures unchanged without retrying
  AssertionError: expected ModelOutputValidationError: Model output … to be Error: upstream unavailable
  - "message": "upstream unavailable"
  + "message": "Model output did not match the required structured response."
  Test Files  1 failed (1)
  Tests  1 failed | 4 passed (5)
  ```

- The helper now awaits provider execution outside the schema-parse catch. Provider exceptions propagate unchanged after one call; only `ZodError` from output validation triggers the single retry. Invalid output after the retry still fails closed with `ModelOutputValidationError`.
- GREEN command: `npm test -- tests/llm/provider.test.ts` exited 0. Exact summary:

  ```text
  Test Files  1 passed (1)
  Tests  5 passed (5)
  ```

- Final verification: `npm test` exited 0 (`7` files, `24` tests passed); `npm run lint` and `npm run typecheck` both exited 0.

## Scope Notes

- High-sensitivity context can be included only by an explicit `includeHighSensitivity` opt-in; raw messages are never placed in the model context by this builder.
- The mock provider is deterministic and intentionally returns empty extraction/update results when it has no evidence; it does not claim to perform real AI modeling.
- The validation retry helper provides the requested one-retry capability for orchestration. Persistence on success/failure remains outside scope for Task 3.
