# Milestone 17: unified dual-layer twin — bridging canonical semantic memory into the neuro-cognitive simulator

**Status: implemented and verified offline. Three architectural bridges connecting the M12–M16 canonical semantic-memory layer with the neuro-cognitive phenotyping twin are committed, covered by 13 new deterministic tests (169/169 passing across 31 files), green lint/typecheck/production build, and a green isolated-browser e2e run. No live-provider or real-user validation of the bridges has been performed yet.**

## Purpose

Before this milestone the repository contained two independently developed cognitive-modeling layers that did not exchange information in either direction:

1. **The semantic memory layer (M1–M16).** Interview evidence is extracted into evidence-linked cognitive items, consolidated across rounds into canonical conditional rules (`CognitiveItem.canonicalRule`: primary trigger/action/polarity, exceptions with conjunctive trigger-condition checklists), and applied to new decisions through the rule-first prediction contract with adversarial trigger verification. This layer is validated on sealed synthetic benchmarks (M8–M15) but is entirely LLM-mediated and episodic-LLM in character.
2. **The neuro-cognitive phenotyping layer (the neuro-twin merge).** A deterministic computational engine — CPT loss aversion, Ellsberg ambiguity aversion, hyperbolic discounting, controllability premium, EZ-DDM dynamics, reversal learning, Type-2 metacognition, 4D psycholinguistic profiling — fits a latent parameter vector θ_user from calibration trials and drives a five-stage digital-twin simulator plus a SHA-256-sealed three-way blind-duel arena. This layer is deterministic and LLM-free inside `core/`, but its only personalization inputs were calibration trials, manually imported corpus, and episodic cases; the consolidated canonical rules were invisible to it, and its duel corrections never fed back into semantic memory.

Milestone 17 implements the unification phase: three bridges that wire the two layers together without violating either layer's architectural invariants (determinism inside `core/`, blind-seal hygiene, offline/Mock operability, high-sensitivity exclusion).

## The three bridges

### Bridge 1 — LLM neuroeconomic coordinate mapping with deterministic fallback

**Problem.** Custom free-text duel/sandbox scenarios require neuroeconomic coordinates (gain, probGain, loss, probLoss, ambiguity, delayDays, reversibility, sys1Cue) for each option. The pre-existing `inferOptionSpecFromText` assigns them through hardcoded regex keyword matching, which is crude for complex or negated natural language (e.g. an option framed as *not* doing something risky).

**Design.** A new model purpose `neuro_option_mapping` (registered in `src/lib/llm/types.ts`, instruction and JSON contract in `prompts.ts`, zod schema in `schemas.ts`, deterministic mid-range placeholder in the Mock provider) maps the scenario prompt plus both free-text options into the eight normalized coordinates per option, with the same numeric ranges and units as the heuristic. In `src/lib/services/neuro-twin.ts` the custom-scenario path (`mapCustomScenarioOptions`, exercised by both `simulateTwinSandbox` and `prepareBlindDuel`):

- when a real external provider is configured (Responses API or OpenAI-compatible, same construction logic as the interview/decision services), the mapping is attempted through `runStructured` with validation retry;
- on **any** failure — no key, network error, schema validation error — the path falls back *silently* to the deterministic keyword heuristic;
- template scenarios from `DUEL_SCENARIO_BANK` keep their hand-curated coordinates untouched;
- provenance is recorded as an additive `optionMappingSource` field (`llm`/`heuristic`/`template`) on the persisted five-stage trace and in the sandbox response meta. No existing response keys were removed or retyped.

Offline and Mock-driven flows (vitest, e2e, fresh clones without keys) therefore never block and never attempt a network call.

### Bridge 2 — canonical cross-round rules inside the five-stage simulator

**Problem.** The simulator's Stage-1 "hippocampal" recall only used raw episodic cases (the last 12 interview/shadow/decision evidence rows bridged as episodes). The cross-round canonical rules — the system's most consolidated, correction-aware representation of the user — were unused.

**Design.**

- `loadCanonicalRuleSummaries(userId)` projects active canonical items (`archivedAt` null, `supersededById` null, status not rejected/expired, parseable `canonicalRule` payload) into compact summaries carrying the payload fields plus up to 3 latest linked evidence quotes.
- `core/neuro-cognition/canonical-rules.ts` implements a **deterministic, LLM-free** lexical matcher `matchCanonicalRulesForScenario`: bilingual token overlap (shared CJK-bigram + Latin-word tokenizer, the same one used by episodic retrieval) of the scenario text against primary-trigger and exception-trigger tokens, scored as weighted coverage (0.78 primary / 0.22 exception), top 1–3 returned with scores and matched terms.
- `simulateFiveStageTwinDecision` accepts optional `canonicalRules` matches and modifies two stages:
  - **Stage 1** lists matched canonical rules (title, resonance score, matched trigger terms) alongside episodic cases in the trace, and the circuit UI renders them in the Stage-1 node.
  - **Stage 3** applies a rule-prior directional pull: for the top match above score threshold 0.30, the operative action is the rule's primary action — or an exception action when the exception's trigger conditions are *affirmatively present* in the scenario text under the same conservative conjunctive gate semantics as the canonical layer. The pull direction is decided by graded lexical alignment between the action phrase and each option text (same tokenizer); positive polarity pulls toward the aligned option, negative polarity away. The pull is an additive delta on subjective value capped at ±0.35 total swing and is documented in `divergenceDriversZh` with score, alignment strength, action source, and polarity.
  - **Conservative gray zone**: partial exception-condition presence (some but not all required-present conditions matched) yields an `uncertain` activation state in which **no rule pull is applied at all** — mirroring the canonical gate's silence-satisfies-neither semantics. A definite required-absent violation or total trigger absence is cleanly `inactive`, in which case the primary rule governs.
  - **Provenance**: the trace carries `drivingSource` — `canonical_rule` when the rule pull flipped the choice relative to the no-rule baseline, `hybrid` when a pull was applied but agreed with the phenotype baseline, `phenotype` when no pull was applied. The Stage-3 UI node shows the corresponding badge (规则记忆驱动 / 双层协同 / 计算表型驱动).
- Both sandbox and blind-duel preparation compute matches once per scenario and pass them in; duel traces persisted server-side therefore carry the full canonical layer, while the sealed pre-answer responses continue to expose nothing (verified by regression test).

### Bridge 3 — bidirectional data loop

**Corpus loop.** `getNeuroWorkspaceState` now additionally loads up to 30 recent interview-round evidence rows with sensitivity ≠ high and appends their text to the corpus samples fed into `analyzePsycholinguisticCorpus`, deduplicated by exact content match against explicitly imported `CorpusSample` rows. Rationale: interview rounds are first-person decision language and are legitimate psycholinguistic input; high-sensitivity rounds are never mixed in. The style-summary labeling inside the analyzer is unchanged.

**Duel-correction loop.** `answerBlindDuel`, when the human answer contradicts the twin prediction *and* a non-empty rationale is supplied, now additionally persists an `Evidence` row (sourceType `decision`, kind `counter`, low sensitivity) capturing the scenario, the twin's wrong prediction, the human's actual choice, and the rationale — inside the same transaction as the reveal, so it is atomic with it. After commit, memory consolidation (`consolidateUserMemory`, the M12 canonical entry point) is fired **non-blocking** with errors swallowed, but only when a real provider is configured and consolidation is enabled; with no real provider it is skipped silently. The reveal response can never fail or block because of the loop.

## Verification evidence

All verification is deterministic and offline; no paid or external calls were made.

| gate | result |
|---|---|
| `npm run lint` | clean |
| `npm run typecheck` (`next typegen` + `tsc --noEmit`) | clean |
| `npx vitest run` | **31 files / 169 tests passing** (baseline before milestone: 29 files / 156) |
| `npm run build` (production, webpack) | clean |
| `npm run test:e2e` (isolated SQLite + Mock + Chromium) | 2/2 passing, including the sealed-duel flow |

New tests (13):

- `tests/evals/neuro-canonical-bridge.test.ts` (7): matcher hits primary-trigger scenarios and ignores unrelated ones; exception activation is `active` only under affirmative presence, `inactive` under absence, `uncertain` under partial mention; graded option-action alignment; the simulator **flips** its choice (A→B) when an injected matching rule pulls against the phenotype baseline with `drivingSource: canonical_rule` and a documented capped delta; exception action governs over primary when affirmatively active; the uncertain gray zone applies no pull (`drivingSource: phenotype`); agreement yields `hybrid`.
- `tests/services/neuro-twin-bridges.test.ts` (6): heuristic fallback when no provider exists, when the provider throws, and when it returns invalid output; LLM-coordinate happy path with provenance; canonical summary loading excludes rejected/superseded items and carries evidence quotes; end-to-end duel preparation embeds the canonical match in the persisted server-side trace with `optionMappingSource: 'heuristic'` offline; **seal-hygiene regression** — serialized sealed duel objects, workspace-state sealed rows, and the user data export contain no `twinChosenKey`/`baseChosenKey`/`thoughtTrace`; mismatch-plus-rationale reveal creates the counter `Evidence` row atomically; corpus loop counts low-sensitivity interview rounds, excludes high-sensitivity rounds and non-interview sources, and dedupes exact-repeat content.

## Honest limitations

1. **The heuristic fallback is crude.** When no LLM is configured, negation-unaware regex keyword matching can misassign coordinates for complex options (e.g. an option about *avoiding* risk still contains risk keywords). The LLM path exists precisely because of this, but the fallback remains the default experience for offline users, and its errors propagate into valuation.
2. **Rule matching is lexical, not neural.** The CJK-bigram/Latin-word overlap matcher cannot understand paraphrase, semantic equivalence, or — critically — **negation**. A scenario that *negates* an exception condition ("没有固定截止日期") still contains the condition's bigrams and can affirmatively activate the exception. This is a known, structural limitation of deterministic lexical matching; the conservative conjunctive gate bounds but does not eliminate it. Matching quality is also sensitive to how compressed the canonical trigger labels are.
3. **The pull cap is a design prior, not a fitted quantity.** ±0.35 swing, the 0.30 score threshold, and the 0.78/0.22 coverage weighting are hand-chosen constants with no empirical calibration; there is no evidence they are optimal, only that they are bounded and deterministic.
4. **No live-provider verification of Bridge 1.** The `neuro_option_mapping` purpose has been validated only against its zod contract and test doubles, never against a real model endpoint; schema adherence and coordinate quality of real models are unmeasured.
5. **No real-user validation.** Nothing in this milestone is evidence about real human users. Even the synthetic validation that backs M8–M15 does not cover these bridges; behavioral validation of the unified architecture (does canonical-rule injection actually improve twin fidelity on sealed duels?) is entirely future work.
6. **Fire-and-forget consolidation is best-effort.** In the duel-correction loop, consolidation runs detached after the reveal commits; it can be lost on process shutdown and is unobserved beyond local ModelRun audit rows. This is deliberate (the reveal must never block) but means the loop is not guaranteed delivery.
7. **Fire-and-forget timing in serverless-like deployments** would be unreliable; the prototype targets a long-running local process where detached promises do run to completion.

## Files

- Core: `core/neuro-cognition/canonical-rules.ts`, `core/neuro-cognition/text-tokens.ts` (new); `core/neuro-cognition/twin-simulator.ts`, `core/neuro-cognition/index.ts` (extended).
- LLM interface: `src/lib/llm/types.ts`, `prompts.ts`, `schemas.ts`, `providers/mock.ts`.
- Service: `src/lib/services/neuro-twin.ts`, `src/lib/services/shared.ts`.
- UI: `src/components/neuro-visuals.tsx`.
- Tests: `tests/evals/neuro-canonical-bridge.test.ts`, `tests/services/neuro-twin-bridges.test.ts` (new).
