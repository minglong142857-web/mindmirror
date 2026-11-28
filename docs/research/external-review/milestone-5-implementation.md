# Milestone 5 implementation and negative result

Implemented independent-review M5-A checklist design:

- `affectedPartyPresent` and `affectedPartyComplianceInterest` added to rule-first schema/prompt.
- C-side deterministic guard: stakeholder/compliance exception is blocked when either checklist answer is false.
- Five local trigger-boundary tests added.
- Verification: lint pass, typecheck pass, 24 test files / 85 tests pass.

Real API correction-transfer rerun remained sealed and hash-valid. Transfer questions stayed correct, but control still failed: the model hallucinated that hackathon builders implied compliance-minded stakeholders and filled both checklist fields as true. Thus the guard logic was correct, but its model-generated inputs were polluted. C still showed no independent benefit over B/D.

independent-review M6 guidance: require evidence quotes for true checklist answers, add negative prompting, and only if that fails add a lightweight pre-classifier.
