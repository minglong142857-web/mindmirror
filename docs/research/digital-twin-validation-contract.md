# MindMirror Digital Twin Validation Contract

This project may use “digital twin” only as a measurable engineering target, not as a metaphysical or psychometric claim.

## Target

A MindMirror digital-twin candidate is a local user model that, for a specific user:

1. ingests user-approved evidence through interviews and corrections;
2. stores evidence-linked cognitive rules rather than opaque profile labels;
3. predicts the user's choice and primary reason in an unseen decision scenario before seeing the answer;
4. abstains when evidence is insufficient instead of guessing;
5. after one user correction, improves on a related unseen scenario without overcorrecting on a different-trigger control scenario;
6. exposes enough raw rows for independent recomputation.

## Minimum validation bar

The claim “the digital twin outperforms raw transcript reading” requires paired evaluation against at least:

- A: scenario only;
- B: scenario plus raw transcript;
- D: scenario plus the same extracted evidence chain formatted as a plain prompt, without MindMirror's validation/abstention machinery;
- C: full MindMirror evidence chain, citation validation, rule-first prediction, confidence policy, and selective abstention.

B isolates unstructured context value. D isolates extraction/context compression value. C tests whether the full system adds reliable decision value.

Metrics must include correct released, wrong released, selective accuracy, coverage, abstention, reason hits, correction transfer, overcorrection control, latency, token usage, per-user results, and confidence intervals. Negative or null results must be published unchanged.

## Human-data requirement

Synthetic fixtures can validate plumbing only. No digital-twin effectiveness claim is valid until preregistered predictions are tested against real user answers. The first pilot may use one user for end-to-end debugging, but broader claims require at least 20 users, 4 rounds per user, and 20 unseen questions per user or an explicitly reported smaller sample with uncertainty.
