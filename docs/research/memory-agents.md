# Memory-augmented agents

## Generative Agents

Park et al., *Generative Agents: Interactive Simulacra of Human Behavior*, UIST 2023 / arXiv:2304.03442. https://arxiv.org/abs/2304.03442

Core design: memory stream, retrieval, reflection, planning. Retrieval surfaces relevant memories because the full stream cannot fit in context. Important limitation for MindMirror: retrieval and reflection improve believability but do not establish correctness; retrieval misses and fabricated embellishments remain failure modes.

Implication: MindMirror must store raw evidence and derived hypotheses separately. Reflection/hypothesis generation is not evidence. Retrieval quality and evidence provenance must be auditable.

## MemGPT

Packer et al., *MemGPT: Towards LLMs as Operating Systems*, arXiv:2310.08560. https://arxiv.org/abs/2310.08560

Core design: OS-like hierarchy of main context and external context; external memory must be explicitly moved into the prompt. Important limitation: writable memory creates persistence and prompt-injection risk; derived working memory can silently replace raw facts.

Implication: MindMirror should treat model context as a controlled view, not the database. Writes to durable memory need validation, evidence links, and privacy boundaries.

## MemoryBank

Zhong et al., *MemoryBank: Enhancing Large Language Models with Long-Term Memory*, AAAI 2024 / arXiv:2305.10250. https://arxiv.org/abs/2305.10250

Core design: long-term memory updating, memory reinforcement/forgetting inspired by the Ebbinghaus curve, user-personality adaptation in companion dialogue. Important limitation: personality inference from dialogue can become overconfident and is hard to validate; simulated users are not proof of real personalization.

Implication: MindMirror should not claim stable personality from few interactions. Forgetting/expiry is useful, but confidence must be evidence- and correction-based, not merely time-based.
