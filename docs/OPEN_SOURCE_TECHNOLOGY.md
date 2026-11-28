# MindMirror 开源技术路线

MindMirror 的目标不是做一个“聊天 + 标签”的界面，而是开源一套可验证的个人认知建模技术。当前 Next.js 界面只是本地研究台和验收壳；真正要沉淀的是下面的技术核心。

## 核心问题

大模型很容易根据一两句话生成似是而非的人格判断。MindMirror 要解决的问题是：如何让 AI 对用户思维模式的理解**有证据、有反例、有预测、有纠错、有置信边界**。

## 技术支柱

### 1. Evidence Graph（证据图）

所有认知条目必须连接到原始证据。证据不是 embedding 里的匿名碎片，而是可审计的记录：来源、时间、敏感度、原文、支持/反对方向、过期状态。

近期要做：

- 证据版本与纠错链；
- 支持/反对/无效证据的统计口径；
- 证据簇聚类，但仍保留原文索引；
- 面向开源用户的本地 SQLite/JSON 导出格式。

### 2. Hypothesis Engine（假设引擎）

模型只提出候选假设，不把单次表达当稳定人格。每条假设有状态：候选、支持、争议、否认、过期。

近期要做：

- extraction / hypothesis_update 的结构化 prompt 与 schema；
- 竞争假设合并与拆分；
- 假设—证据一致性评分；
- 明确标注“用户直述 / 模型推断”。

### 3. Active Probe（主动追问）

不是被动聊天，而是根据竞争假设选择一个最有区分度的问题。

近期要做：

- probe_design 的信息增益近似；
- 追问预算和停止条件；
- 反例优先策略；
- 高敏内容本地豁免。

### 4. Prediction Test（预测测试）

在用户作答前，系统先把预测落库；用户作答后再揭晓并评估。这是判断“是否真的学到用户思维”的核心，而不是看模型说得像不像。

近期要做：

- 标准化决策情境格式；
- predicted choice / confidence / used evidence 的审计表；
- 预测准确率、Brier score、校准误差、证据覆盖率；
- 真人题与合成题分离。

### 5. Correction Loop（纠错更新）

用户否认、修改、补充都必须改变后续模型上下文，而不是只改 UI 文案。

近期要做：

- correction 事件溯源；
- 纠错后假设回滚/降级；
- 纠错样本进入后续 probe；
- 防止一次纠错过度泛化。

### 6. Provider Abstraction（模型提供方抽象）

开源项目不能绑定单一供应商。当前支持：

- deterministic Mock：用于测试，不做真实建模；
- OpenAI-compatible Chat Completions；
- OpenAI-compatible Responses API：可配置 sol 等 Responses 端点。

近期要做：

- 统一的结构化输出契约；
- token/成本/延迟账本；
- provider 质量回归评测；
- 本地模型适配。

## 评价标准

MindMirror 不能用“看起来像懂我”作为验收。最低技术标准应该是：

1. 每条认知都有证据链；
2. 预测先于答案落库；
3. 揭晓前预测不可见、不可导出；
4. 用户纠错会真实影响后续上下文；
5. mock、种子数据、真实数据在指标里明确分离；
6. 所有模型输出有 schema 校验；
7. 高敏数据默认不出本机。

## 当前状态与缺口

`v0.1.0-rc.1` 已完成的研究版基础：

- 七个本地工作台视图；
- SQLite/Prisma 证据、认知、预测、纠错模型；
- 预测先落库再揭晓；
- 种子、lint/typecheck/test/build/E2E；
- deterministic Mock、OpenAI-compatible Chat Completions、OpenAI-compatible Responses API；
- `core/prediction-quality.ts` 纯函数评测核心：accuracy、mean confidence、Brier score、ECE、correction rate、evidence coverage，并按 provenance 分组；
- `npm run eval:prediction` fixture 评测入口；
- `npm run verify:responses` provider 合约检查；sol/gpt-6.2-sol 在 2026-11-28 的 synthetic contract benchmark 中做过 7 类 purpose × 3 次复测，21/21 schema valid，但这只是结构化输出可靠性检查；
- `Prediction.usedItemIds` 与 `provenance` 已落库；决策上下文默认 `item-only`，不再向模型暴露证据行通用 `id`；
- 默认 `rule-first` decision prompt：模型先声明适用用户规则、触发条件和 `ruleItemId`，再做选择；
- `core/selective-abstention.ts`：无有效 cognitive item 引用、无链接证据基础或最终置信度低于 0.55 时弃答；弃答原因进入预测与评估审计；
- `core/context-budget.ts`：按 polarity、uncertainty、sensitivity、recency 和显式字符/条数预算裁剪模型上下文；interview 与 decision 都已接入；
- `core/confidence-calibration.ts` + evidence-count cap：预测置信度先受证据数量约束，再在最近评估显示过自信时向 0.5 收缩；
- `core/hypothesis-dedupe.ts`：保守 lexical 近重复 guard，避免模型重复创建同一候选假设；
- `core/risk-coverage.ts`：预测评测输出 selective risk-coverage curve，为 coverage/accuracy 权衡提供测量基础；
- provider telemetry 聚合一次业务工作流内所有模型调用，并可用 `npm run report:cost` 做本地 token/成本汇总；
- probe provider call 会在没有开放/候选假设时跳过；probe target 会写入 metadata，用于后续 repetition penalty。

已有合成验证证据（全部不是真实用户结论）：

- 固定 simulated-user 输入三次复测：Qwen-compatible engine 表面准确率略高但证据引用不稳定；sol grounded accuracy 与证据引用率更高。该结果早于 rule-first 默认化，只是历史基线。
- hard implicit personas 曾暴露 Qwen 把 evidence id 错当 cognitive item id。`item-only` 输入后，三轮配对复测中 Qwen 有效引用从 3/18 提升到 18/18，sol 无回归。
- rule-first 初始受控题改善 Qwen 成对全对率；未用于调试的 4 组新成对题上 baseline 和 rule-first 均达到上限，因此不能证明额外收益，只能说明没有观察到伤害。
- `Expert disagreement` 回归说明仍可能存在 trigger-boundary interpretation 问题：模型知道规则，但可能判断弱直觉不构成 contextual personal knowledge。

仍未完成：

- 真实用户数据上的端到端质量评估；当前没有真实用户准确率、校准度或纠错效果结论；
- 语义级假设合并/拆分；当前仅有保守 lexical dedupe guard；
- 更大规模真实数据评测，以及 real/seed/mock provenance 的完整录入路径；
- 登录、鉴权、数据库加密；
- proactive 的预作答 selective abstention UX；当前弃答会落库并在揭晓后显示，但不会在做题前主动提示；
- 论文引用的系统复核；`docs/research/` 是实施导向笔记，不是完整 systematic review；
- GitHub 公开发布与 Release 创建仍需维护者确认。

## 开源形态

建议最终仓库把界面放轻，把技术放重：

```text
mindmirror/
  core/             # 证据图、假设、probe、prediction、correction
  providers/        # mock / chat-completions / responses / local
  evals/            # 预测校准、证据覆盖、纠错有效性
  schemas/          # JSON/schema 合约
  apps/workbench/   # 当前 Next.js 本地研究台
  docs/             # 协议、评估、隐私、威胁模型
```

在没有达到评价标准前，不宣传“AI 已经懂你”；只宣传“一套可审计的个人认知建模实验框架”。
