# Calibration, abstention, and active learning

## Calibration

Guo, Pleiss, Sun, and Weinberger, *On Calibration of Modern Neural Networks*, ICML 2017. https://proceedings.mlr.press/v70/guo17a

Core claim: modern neural networks can be poorly calibrated; ECE/reliability bins measure whether confidence matches empirical correctness, and temperature scaling can improve calibration. MindMirror cannot directly temperature-scale hidden API logits, but it can still measure Brier score/ECE and penalize overconfident language.

Implication: prediction confidence must be treated as a measurable behavioral output. The project should report calibration separately by provenance and should prefer abstention or lower confidence when evidence is sparse.

## Selective prediction / abstention

Geifman and El-Yaniv, *Selective Classification for Deep Neural Networks*, NeurIPS 2017. https://arxiv.org/abs/1705.08500

Core claim: classifiers can trade coverage for lower risk by rejecting uncertain cases. The key product decision is not “always answer”; it is whether expected value justifies answering.

Implication: MindMirror needs explicit abstention for both predictions and probes. `core/active-probe.ts` implements a first probe abstention gate; decision prediction now also has a citation/evidence/confidence abstention gate, but the proactive pre-answer user experience remains incomplete.

## Active learning

Settles, *Active Learning Literature Survey*, Computer Sciences Technical Report 1648, University of Wisconsin–Madison, 2009; and Zhang, Strubell, and Hovy, *A Survey of Active Learning for Natural Language Processing*, EMNLP 2022 / arXiv:2210.10109. https://arxiv.org/abs/2210.10109

Core claim: uncertainty sampling selects cases near the decision boundary; query-by-committee selects cases maximizing disagreement among competing hypotheses. Querying has cost, so informativeness must be compared with cost.

Implication: MindMirror probes should not simply ask follow-up questions. They should distinguish competing hypotheses, prefer uncertain and under-evidenced claims, penalize repeated/sensitive questions, and abstain when expected information gain is too low.
