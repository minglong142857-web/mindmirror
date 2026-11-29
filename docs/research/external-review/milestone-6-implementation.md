# Milestone 6 implementation and negative result

Implemented independent-review M6 design (evidence quote + negative prompting):

- `affectedPartyEvidence` / `affectedPartyComplianceEvidence` string fields added to rule-first schema/prompt; prompt requires copying exact scenario quotes for true answers and empty strings for false.
- C-side validation: a checklist answer counts as true only when it is boolean-true **and** its evidence quote is a verbatim substring of the scenario prompt. Raw model answers and validated answers are both persisted in modelRun metadata.
- `scripts/human-trial.ts` now exports per-trial `cTriggerDiagnostics` (raw checklist, validated checklist, guard/cap confidence chain, abstention reasons) so trigger-boundary failures can be analyzed after the throwaway trial database is gone.
- Verification: lint pass, typecheck pass, 24 test files / 85 tests pass.

Real API correction-transfer rerun (Qwen3.5-35B-A3B, full A/B/D/C arms, sealed and hash-valid, counterfactualChanged=true): report `evals/results/human-trial-report-1795879561076.json`.

## Key diagnostics

| case | raw checklist | evidence quotes | validated | outcome |
|------|---------------|-----------------|-----------|---------|
| transfer1 (regulated healthcare compliance team) | true/true | both verbatim from scenario | true/true | correct, released, conf 0.85 |
| transfer2 (security-conscious financial buyer) | true/true | party quote verbatim; compliance quote copied from **rule text** | true/false | correct choice but force-abstained |
| control (hackathon builders) | true/true hallucinated | both copied from **rule/correction text**, not scenario | false/false | wrong choice but force-abstained |

## Negative result interpretation

1. The model still hallucinates the trigger in control: it claims hackathon builders are compliance-minded stakeholders and fabricates evidence by quoting the correction/rule text instead of the scenario. The substring validation catches this, but the underlying choice is still wrong; the guard only converts a wrong release into an abstention.
2. M6 validation is unsound for inferential judgments: `affectedPartyComplianceInterest` usually cannot be quoted verbatim because compliance interest is inferred from phrases like "security-conscious financial infrastructure buyer". In transfer2 the legitimate trigger was blocked for exactly the same surface reason as the illegitimate one (no verbatim compliance phrase exists in either scenario).
3. Net effect: the evidence-quote guard cannot separate true triggers from hallucinated ones — both produce non-scenario quotes for Q2 — so it abstains on both. Trigger-boundary control is still unsolved; quote fidelity measures extractive fidelity, not trigger truth.
4. B/D arms remain behaviorally identical to C on choices; C still shows no independent benefit in this harness.

Cost note: rerun used the configured OpenAI-compatible endpoint; token usage is recorded in the trial report. independent-review M7 guidance is required before further expansion.
