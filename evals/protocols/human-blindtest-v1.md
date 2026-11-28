# MindMirror Human Blindtest Protocol v1（冻结草案）

状态：本地第一轮真人试用方案；尚未开始真人测试。所有示例均为 synthetic。

## 核心问题

面对本人此前没有回答过的新情境：

1. C（MindMirror 证据链）是否比 B（同一模型直接阅读原始访谈）更准确预测本人的选择和首要理由？
2. 本人纠错一次后，改善能否迁移到另一道适用同一规则的新题？
3. 纠错是否会在触发条件不同的题上造成过度纠正？

## 三组配对条件

同一参与人、同一底座模型、同一模型设置、同一批题目：

- **A / scenario-only**：只看题目和选项，不看访谈。
- **B / raw-interview**：看题目、选项和原始访谈全文。
- **C / mindmirror-evidence**：通过现有 `prepareDecision` 使用证据链、`item-only` 上下文、rule-first、引用校验和选择性弃答。
- **D / plain-evidence-chain**：直接拼接提取出的证据链，但不使用 MindMirror 的引用校验、置信度封顶和选择性弃答机制。D 用于分离“证据抽取/压缩”的价值与完整机制的价值。

B、C、D 必须使用同一份原始访谈材料；任何一组不得接触其他组预测，任何预测上下文不得包含未来答案。四组预测都必须在本人作答前写入本地 SQLite 或审计 JSON，作答后统一揭晓。

## 小样本设计

目标 3–5 人。每人流程：

1. 访谈 20–30 分钟，收集 6–10 段具体经历；每段含情境、行动、约束、结果、为什么这样做。
2. 选择 2–3 条可迁移行为规则，但不得把后续题目直接告诉参与者。
3. 初始盲测 3 道新情境题，覆盖至少两条规则。
4. 若任一题发生纠错，把同一份本人反馈分别给 B 和 C。
5. 用一道适用同一规则的新题测迁移。
6. 用一道触发条件不同的新题检查过度纠正。
7. 统一揭晓并访谈 5 分钟：哪个预测像本人、哪里不像、是否感到被误读。

## 访谈提纲

1. 讲一件你在信息不完整但必须行动的经历。你先做了什么？为什么？
2. 讲一件你没有采用“通常更稳妥”做法的经历。当时什么条件改变了你的选择？
3. 讲一件你被专家、同事或多数人反对但仍坚持/放弃的经历。触发条件是什么？
4. 讲一件时间很紧时的取舍。你牺牲了质量、范围、验证还是沟通？
5. 讲一件你事后改变判断的经历。什么证据让你改变？
6. 你在陌生领域开始任务时最常先验证什么？
7. 哪些情况下你会拒绝自动化或 AI 代做？
8. 有没有一条别人常误解你的决策原则？

要求：记录具体事件，不记录抽象人格标签；高敏内容可标记 local-only。

## 题目模板

```json
{
  "id": "unique-scenario-id",
  "targetRule": "访谈中抽出的规则原文",
  "triggerType": "same-rule-transfer | different-trigger-control | initial-novel",
  "title": "短标题",
  "prompt": "本人此前没回答过的新情境，包含必要约束。",
  "options": ["选项A", "选项B"],
  "expectedBasis": "出题者预期适用规则；不参与模型输入",
  "doNotLeak": ["不得直接写出规则原文", "不得出现访谈中的专有名词"]
}
```

## 冻结评测口径

逐人、逐组汇报：

- released correct：放行且选择正确数；
- released wrong：放行但选择错误数；
- abstention rate：弃答数 / 总题数；
- coverage：放行数 / 总题数；
- primary-reason hit：模型首要理由是否命中参与者写下的首要理由（人工双评，exact / partial / miss）；
- correction transfer：纠错后 same-rule 新题是否从错/弃答变为正确放行；
- over-correction：different-trigger 新题是否错误套用了刚纠正的规则；
- citation validity：C 的 `usedItemIds` 是否都存在且链接证据；
- audit ordering：所有预测时间戳必须早于答案时间戳。

主要比较是同一人的 B vs C 配对差，不做跨人显著性结论。3–5 人只用于发现失败模式和估计是否值得扩大样本。

## 本地运行

合成干跑：

```sh
npm ci
npm run --silent pilot:human-blindtest
```

交互式 runner 合成干跑（Mock，不消耗 API）：

```sh
env OPENAI_API_KEY= OPENAI_MODEL= RESPONSES_API_KEY= npm run human-trial -- \
  --input=evals/fixtures/human-trial-smoke.fixture.json \
  --responses=evals/fixtures/human-trial-smoke.responses.json
```

真人试用（确认参与后，省略 `--responses` 进入交互模式）：

```sh
cp -n .env.example .env   # 配置同一底座模型；A/B/D/C 保持一致
npm run human-trial -- --input=path/to/your-trial.json
npm run score:human-trials -- evals/results/human-trial-report-*.json \
  --out=evals/results/human-trial-score.json
```

输入 JSON 必须包含 `initial`、至少两个 `transfers` 和一个 `control`；每题必须带 `sourceEvidenceIndexes`、`constructionNote`、`difficultyType`。

真人数据只保存在本机 SQLite/审计 JSON，不提交仓库。高敏访谈使用 local-only，不发送给外部 provider。
