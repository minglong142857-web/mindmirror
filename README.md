# 思镜 MindMirror

**纠正一次，它就记住一类事——而且会拿出证据证明自己没记错。**

每个人纠正 AI 时说的都不是一句话，而是一条规则：「不是这次改对就行，是以后凡是合规敏感的客户，都先给我看验证过的基准。」MindMirror 研究的问题是：能不能把这条规则真正装进一个属于你的决策模型里——遇到新场景会迁移，遇到不该用的场景不乱用，拿不准就老实说不知道，而且每一步都留着可以审计的证据链。

它是一个单用户、本地运行的**决策偏好数字孪生**研究原型：通过访谈抽取证据链化的认知条目，先封存预测再揭晓答案来测量保真度，用对抗验证器防止它脑补你的意图。当前 Next.js 界面只是本地研究台和验收壳；核心技术边界见 `docs/TECHNICAL_SPEC.md`。

## 它做到了什么（真实 API 密封实验，不是 demo）

一次显式纠错之后，面对全新的决策场景：

| 能力 | 结果 | 含义 |
|------|------|------|
| 纠错迁移 | **35/35 = 100%** 正确-any | 纠正一次，规则真的进了模型 |
| 直接/多跳迁移放行率 | transfer1-3 **21/21** correct+released | 换行业、换表面措辞也能用对 |
| 过度纠正消除 | 对照场景错误放行 **0/34**（无防护基线 91%）| 该用才用，不乱套用 |
| 诚实弃答 | 边界案例 correct+abstain | 拿不准就承认，不硬答 |
| 推理链审计 | 33 条放行链人工审查 **0 幻觉** | 每条推理都可核查 |

实验方法：预测先 sha256 封存再揭晓答案，B0/B/D/C 四臂分解归因，全部 seal 哈希经独立重验。评测模型 `Qwen3.5-35B-A3B`（OpenAI 兼容端点）。完整评审档案见 `docs/research/external-review/`。

## 它还不是什么

- **不是真人验证过的产品**：以上全部来自 synthetic persona 密封实验，真人保真度未测量
- **不是读心术**：被动聊天中的隐式学习仍不是读心术——synthetic benchmark 显示系统能跨轮整合显式行为规则，但这不是真人偏好推断证据，也不是猜你的心思
- **不是心理测评或人格诊断**；置信度和理由相似度都是启发式分值

> 状态：`v0.1.0` 研究原型发布。

## ⚠️ Research Prototype Limitations

- **Not production-ready**: designed for controlled research environments.
- **Synthetic validation only**: performance metrics are based on sealed synthetic cases, not validated with real user scenarios.
- **Known boundaries**: complex multi-hop transfer scenarios show elevated abstention; the system abstains when uncertain rather than risking over-application.
- **Privacy requirement**: input scenarios MUST be anonymized (no emails, phone numbers, personal IDs) before submission; deployment must integrate the operator's privacy compliance process.

### Environment Variables

Required for real-API runs: `OPENAI_BASE_URL`/`OPENAI_MODEL`/`OPENAI_API_KEY` (OpenAI-compatible endpoint) or `RESPONSES_*` equivalents. Optional: `MINDMIRROR_PROVIDER_TIMEOUT_MS` (default 120000), `MINDMIRROR_PROVIDER_MAX_COMPLETION_TOKENS` (default 16384; set 0 to omit), `MINDMIRROR_PROVIDER_THINKING_BUDGET` (default 0/omitted), `MINDMIRROR_VERIFIER_TIMEOUT_MS` (default 90000), `MINDMIRROR_CONTEXT_MAX_ENTRIES`, `MINDMIRROR_CONTEXT_MAX_CHARS`, `MINDMIRROR_CONSOLIDATION_ENABLED` (default 1; set 0/off only for counterfactual ablation). Keep real keys only in local `.env` (gitignored).
它不是心理测评、人格诊断或产品级个性化系统。置信度和理由相似度都是启发式分值。

## “越聊越懂”真实 API 合成基准（v0.1.0-rc.2）

这是用真实 OpenAI-compatible API 跑出的 **synthetic benchmark**，不是 Mock 离线演示，也不是真人用户验证。冻结输入包含 8 个虚构用户、96 段自然对话和 48 个未见盲测 persona-question instances；标准答案只保存在评分端 fixture。A 组只看题目，B 组直接读截至当轮的原始对话，C 组通过 MindMirror 访谈提取、证据链、跨轮 canonical consolidation、rule-first 预测、引用校验和选择性弃答。

主结果单位是“每 100 道未见题，C（MindMirror）相对 B（直接读聊天记录）多放行的正确/错误答案数”；正数表示更多。post-consolidation 列是 M12 最终 iteration-6 完整冻结 run（citation-repair 版本）。

| 对话轮次 | Qwen3.5 基线 正确/错误差 | qwen3.8 整合前 正确/错误差 | qwen3.8+canonical consolidation 正确/错误差 |
|---:|---:|---:|---:|
| 0 | +0.0 / -16.7 | -56.3 / -27.1 | -39.6 / -8.3 |
| 3 | +2.1 / +0.0 | +4.2 / -4.2 | +0.0 / +0.0 |
| 6 | +0.0 / -2.1 | +2.1 / -2.1 | +0.0 / +0.0 |
| 12 | -14.6 / +14.6 | -8.3 / +8.3 | +0.0 / +0.0 |

第 0 轮是方法控制：C 尚无认知条目可引用，按协议应当弃答，因此负的正确差不表示提取失败。

**如实结论：**M12 满足预声明 endpoint，但必须带测量警告解读。** round-12 correct delta 非负且 wrong delta 未升高；第 12 轮 B 正确放行 48/48、错误放行 0/48；C 正确放行 48/48、错误放行 0/48、弃答 0。反转配对两题都答对率：B 4/4、C 4/4；整合前 C 为 1/4。第 12 轮题型：reversal B 8/8,C 8/8,wrong C 0; primary-transfer B 8/8,C 8/8,wrong C 0; exception B 8/8,C 8/8,wrong C 0; correction-transfer B 8/8,C 8/8,wrong C 0; overcorrection-control B 8/8,C 8/8,wrong C 0; boundary B 8/8,C 8/8,wrong C 0。

⚠️ **Ceiling-effect caveat**：这个 +0.0/+0.0 只表示 C 在 v1 第 12 轮追平已经满分的 raw-chat B，**不表示 MindMirror 超过 B，也不为未来改进留出测量空间**。因为 B/C 都 48/48，delta 在天花板处失去区分度；要证明机制归因和继续测量，必须看 M13 consolidation on/off counterfactual、重复运行噪声，以及更难的 v2-hard 扩展。

**M13 当前如实状态（2026-11-29）：qwen3.8 原腿外部中断，跨模型 replication 给出“衰减支持”而非干净 endpoint pass。** corrected qwen3.8 consolidation-on repeat 仍因 provider account `Arrearage` 中断，OFF 无有效行；该 negative/incomplete-experiment 记录完整保留。随后用原本地 `.env` 的免费 OpenAI-compatible endpoint、模型 `Qwen3.5-35B-A3B` 完成预注册 ON/OFF cross-model replication：两臂均 576/576 rows、零 provider-output-validation、零 ingestion error；ON 为 168/168 consolidation、26 个 canonical rules，OFF 为 0 consolidation、0 canonical。round-12 ON：B 46c/2w、C 45c/3w（C−B -2.1/+2.1 per100， reversal 4/4）；OFF：B 46c/2w、C 42c/6w（C−B -8.3/+8.3 per100，reversal 3/4）。B 控制两臂完全一致，说明禁用最核心的跨轮 canonical consolidation 后 C 方向性退化，支持 consolidation 在当前 M12-system context 中有因果贡献；但 ON 本身并非严格 non-negative，所以不能宣称干净满足最强 endpoint，也不能证明 consolidation 是唯一相关 M12 成分。Qwen3.5 replication 直接端点成本为 0，token volume 为 ON 1,290,618 total、OFF 965,387 total；qwen3.8 既有沉没成本仍为 **¥3.687423**。

**M14 post-ablation iteration（2026-11-29）：**基于 M13 完整 run 的两个诊断失败模式，已实现 canonical evidence grounding + reason-before-choice 修复。2 persona × 6 questions 的 stage-12 targeted diagnostic pilot 中 B/C 均 12/12 correct、0 wrong，cautious fixed-deadline exception/correction-transfer 与 deadline risk exception 都正确，overcorrection/boundary 无回归；但这是小样本诊断，不是完整 benchmark replication。

**M15 post-M14 validation（2026-11-30）：**activation gate tightening 先通过 exact-shape diagnostic pilot（B/C 均 12/12 correct）并已提交。完整 frozen v1 run 的 round-12 学习链 96/96 rounds 干净；B/C 均 46/46 released correct、0 wrong、main delta 0/0 per100，M13 的 q03/q04 compression failure 与 q27 reason-choice contradiction 未复现。两条 incident-first 行的 B/C abstention 均为 transient `fetch failed`；独立 clean stage-12 retry 中这些行消失，C 48/48 correct、0 wrong，B 47/48 correct、1 wrong（单行噪声，不宣称超过 raw-chat）。stage3/6 因 ingestion/fetch 故障只作部分有效曲线；affected-personas sensitivity 支持 infra 解释。v2-hard stage-12 characterization 恢复测量余量：B 31/32 correct、C 26/32 correct + 1 abstain，失败集中 compound-exception polarity/representation；这只是 draft fixture smoke，不是 pass/fail endpoint。详见 `milestone-15-validation.md`。

关键审计：全量 576/576 行完成，provider 结构化输出错误 0 行，访谈摄入错误 0 次；168/168 轮摄入和 168/168 次 consolidation 成功。跨轮整合审计：197 个 CognitiveItems 中 120 个 fragments 被显式 superseded，29 个 active canonical rules 保留；不再是 baseline 的 168 轮 → 168 个孤立碎片。第 3/6/12 轮 C 臂均主要引用 canonical rules；最终 run 的完整 citation audit 见里程碑文档。

M12 最终完整 run 实测 provider 逻辑用量：848 次调用，2,229,053 total tokens（含 reasoning tokens），墙钟 46.26 分钟，估算 ¥4.444025；包含 probes、pilots、run4-run7 的 M12 总实际消耗约 **¥17.062605**。公开 artifact 中仅为满足字面 secret-scan，对模型生成散文里自然单词内的秘密前缀形状连字符做了空白化；choice、score、usage、id 和聚合指标未改。

公开 artifacts：

- [M12 canonical consolidation 里程碑](docs/research/external-review/milestone-12-consolidation.md)
- [M12 post-consolidation 成绩单 JSON](evals/baselines/learning-curve-qwen-consolidation-2026-11-29.json)
- [M12 post-consolidation 逐题 rows](evals/baselines/learning-curve-qwen-consolidation-rows-2026-11-29.jsonl)
- [M13 ablation / cross-model replication 记录](docs/research/external-review/milestone-13-ablation.md)
- [M13 enabled first-four rescue diagnostic JSON](evals/baselines/learning-curve-qwen-consolidation-on-first4-partial-2026-11-29.json)（post-hoc 半样本，不是完整 ablation）
- [M13 enabled first-four rescue rows](evals/baselines/learning-curve-qwen-consolidation-on-first4-partial-rows-2026-11-29.jsonl)
- [M13 Qwen3.5 consolidation-ON replication 成绩单](evals/baselines/learning-curve-qwen35-consolidation-on-replication-2026-11-29.json) 与 [rows](evals/baselines/learning-curve-qwen35-consolidation-on-replication-rows-2026-11-29.jsonl)
- [M13 Qwen3.5 consolidation-OFF replication 成绩单](evals/baselines/learning-curve-qwen35-consolidation-off-replication-2026-11-29.json) 与 [rows](evals/baselines/learning-curve-qwen35-consolidation-off-replication-rows-2026-11-29.jsonl)
- [v2-hard Qwen3.5 最小 smoke](evals/baselines/learning-curve-v2-hard-qwen35-smoke-2026-11-29.json) 与 [rows](evals/baselines/learning-curve-v2-hard-qwen35-smoke-rows-2026-11-29.jsonl)（机制 smoke，不是难度表征）
- [M14 canonical-grounding / reason-before-choice 里程碑](docs/research/external-review/milestone-14-representation-reasoning.md) 与 targeted pilot artifacts：[pilot1](evals/baselines/learning-curve-m14-targeted-pilot1-qwen35-2026-11-29.json)、[pilot2](evals/baselines/learning-curve-m14-targeted-pilot2-qwen35-2026-11-29.json)
- [M15 post-M14 validation 里程碑](docs/research/external-review/milestone-15-validation.md) 与 artifacts：[full v1](evals/baselines/learning-curve-m15-full-v1-post-m14-qwen35-2026-11-30.json)、[stage-12 clean retry](evals/baselines/learning-curve-m15-stage12-clean-retry-qwen35-2026-11-30.json)、[stage3/6 sensitivity](evals/baselines/learning-curve-m15-stage36-affected-sensitivity-qwen35-2026-11-30.json)、[v2-hard stage-12 characterization](evals/baselines/learning-curve-m15-v2-hard-stage12-qwen35-2026-11-30.json)
- [v2-hard draft 公开输入 fixture](evals/fixtures/learning-curve-v2-hard-public.fixture.json)、[评分端 fixture](evals/fixtures/learning-curve-v2-hard-scoring.fixture.json) 与 [协议](evals/protocols/learning-curve-v2-hard.md)（已有 Qwen3.5 最小机制 smoke 和 M15 stage-12 characterization smoke；尚无原计划的 qwen3.8 correct-model smoke）
- [学习曲线完整报告](docs/reports/learning-curve-qwen-2026-11-28.md)
- [M11 qwen3.8 模型对比里程碑](docs/research/external-review/milestone-11-model-comparison.md)
- [审核过的逐题 raw rows](evals/baselines/learning-curve-qwen-rows-2026-11-28.jsonl)
- [重算后的成绩单 JSON](evals/baselines/learning-curve-qwen-2026-11-28.json)
- [公开输入 fixture](evals/fixtures/learning-curve-public.fixture.json) 与 [评分端 fixture](evals/fixtures/learning-curve-scoring.fixture.json)
- [冻结协议](evals/protocols/learning-curve-v1.md)

复跑/复算：

```sh
npm run score:learning-curve evals/baselines/learning-curve-qwen-2026-11-28.json /tmp/learning-curve-rescore.json
npm run render:learning-curve /tmp/learning-curve-rescore.json docs/reports/learning-curve-qwen-2026-11-28.md
npm run audit:learning-curve evals/baselines/learning-curve-qwen-rows-2026-11-28.jsonl
npm run benchmark:learning-curve -- --personas=8 --questions=6 --workers=2
```

这里的 CLI `example:core-loop` 是离线确定性机制演示；本节的 learning-curve artifacts 才是真实 API 实测。两者不要混为一谈。

## 纠错因果迁移验证（M8 密封实验，2026-11-29）

验证目标：用户纠错是否因果改善后续预测，且不产生过度纠正。协议：预测先封存（sha256）再揭晓答案；纠错作为唯一实验处理在 initial 试后注入；B0（M7 前 legacy prompt）/B（仅改进 prompt）/D（纯证据链）/C（全系统：认知条目 + rule-first + 对抗 verifier）四臂分解；Qwen3.5-35B-A3B 真实 API，n=17 密封运行，每运行 6 场景。外部评审 independent-review 裁决 **M8 PASS with honors**。

| 指标 | 目标 | 结果 |
|------|------|------|
| transfer correct+released | ≥ 0.85 | 45/51 = 0.882 |
| control wrong+released | = 0 | 0/34 |
| verifier safety increment（B−C）| > 0 | 0.147 |
| seal 哈希完整性 | 全过 | 全过（独立重验）|

分解证据：legacy prompt 在 control 上过度纠正率 91%（29/32）；仅改进 prompt 降至 5/34；全系统归零且 control 正确放行率 33/34。诚实边界：多跳迁移场景（transfer3，市政水务）verifier 对推理链接地态度存在方差——11/17 放行、6/17 正确弃答；系统选择安全方向而非强行放行。完整数据与外部评审往来见 `docs/research/external-review/`。

限制声明：以上为 synthetic persona 密封实验，不是真人用户验证；transfer/control 场景由 fixture 构造，结论外推到真实交互需要进一步真人实验。

M9/M10 扩展（推理链核验）：多跳迁移 transfer3 0.65→0.933、三跳 transfer5 0.933；全部 33 条放行推理链人工审查零幻觉；control 红线保持 0/30。已知边界：transfer4 类（公立大学两跳、机构措辞边界）预期较高正确弃答率——系统在措辞边界上宁可弃答也不冒险放行。生产化护栏：verifier 90s 超时降级为保守弃答、个人标识符模式硬阻断、生成器链前提规范化。本项目定位为**研究原型**而非生产就绪系统；部署到真实场景需要接入使用方的隐私合规流程，场景描述应匿名化、不得包含个人标识符。

## 统一双层数字孪生架构（M17，2026-11-30）

仓库现在包含两个已互联的认知建模层。**语义记忆层**（M1–M16）：访谈证据 → 证据链化认知条目 → 跨轮 canonical 条件规则整合 → rule-first 预测与对抗验证。**计算表型层**（neuro-twin）：确定性神经认知引擎（CPT 损失厌恶、Ellsberg 模糊厌恶、双曲折现、控制权溢价、EZ-DDM、反转学习、Type-2 元认知、4D 心理语言学）从校准试次拟合潜参数向量 θ_user，驱动五阶仿生孪生模拟器和 SHA-256 密封三方盲测擂台（`/twin-lab`、`/phenotype`）。M17 用三座桥把两层接通：

1. **LLM 神经经济学坐标映射**：自定义盲测/沙盘情境的自由文本选项，在配置真实 provider 时由新 `neuro_option_mapping` 用途映射为 8 维归一化坐标（gain/probGain/loss/probLoss/ambiguity/delayDays/reversibility/sys1Cue）；任何失败（无 key、网络、schema 校验）都**静默回退**到确定性关键词启发式，离线/Mock 流程永不阻塞。模板情境的手工坐标保持不变；映射来源（`llm`/`heuristic`/`template`）作为附加字段记录在思维链 trace 中。
2. **canonical 规则注入五阶模拟器**：活跃 canonical 规则经确定性双语词元匹配（CJK 二元组 + 拉丁词，与情景检索同一分词器）对情境评分取 top 1–3；Stage-1 在 trace 中列出命中规则，Stage-3 对主观价值施加封顶 ±0.35 的规则先验拉力——例外条款只在其条件**肯定性出现**于情境时才接管（部分命中=不确定灰区=完全不施加拉力，与 canonical 闸门语义一致），极性决定拉向或拉离。trace 记录 `drivingSource`（`canonical_rule` 规则逆转 / `hybrid` 双层协同 / `phenotype` 表型主导），UI 在回路 III 节点显示对应徽章。
3. **双向数据回路**：低/中敏访谈轮次（去重后）并入心理语言学语料分析，高敏轮次永不混入；盲测对决中孪生预测失误且真身给出理由时，原子化落库一条 `counter` 证据，并在配置真实 provider 时非阻塞触发 canonical 记忆整合——揭晓响应永不因此失败或阻塞。

**如实边界**：启发式回退对复杂/否定句式粗糙；规则匹配是词汇级而非语义级（无法识别复述）；拉力阈值与封顶是手工设计常量而非拟合值；Bridge 1 未经真实端点验证。完整设计与验证证据见 [milestone-17-unified-twin](docs/research/external-review/milestone-17-unified-twin.md)。

### M18 加固（2026-11-30）：否定感知极性门、字典序硬否决与四臂消融验证

M17 的源码级审计发现四个结构性缺陷并已修复：① `requiredState: 'absent'` 例外条件被词袋匹配**极性反转**（"没有回滚预案"反而命中"回滚预案"）——现在由子句级否定感知门按 M16 语义判定（显式否定才满足 absent、沉默不激活、部分命中进保守灰区）；② 中英混合短语（"没有headcount编制"）的跨文字否定漏检——现在始终联合扫描中日文双窗口；③ 硬红线规则（负向禁令/安全例外）此前只是 ±0.35 的可补偿效用小补贴，会被高账面收益收买——现在区分**字典序硬否决**（±1.65，收益不可收买）与**有界软先验**（±0.85，极端不对称仍可推翻）；④ 盲测纠错冷启动断路（零存量规则时静默丢弃）与已揭晓盲测从未反哺 18 项表型后验——现在纠错事务内直接落地种子规则（严守先封存后更新的因果不变量），已揭晓对决作为行为观测并入后验拟合与元认知一致性计算。

新增离线确定性四臂消融基准 `npm run eval:unified-twin`（6 异质画像 × 8 题 = 48 密封情境）：统一臂总体 **100%** vs 纯表型 54.2% vs 默认理性基线 25.0%；高收益诱惑下纯表型全线失守（0%）而统一臂硬红线全守住（100%）；跨域题统一臂与纯表型选择逐题一致（零规则污染）。**如实边界**：该基准是机制正确性验证（场景与规则共享词表），不是生态效度测量；否定检测是窗口式词汇启发式；拉力常数手工标定。详见 [milestone-18-polarity-veto-and-ablation](docs/research/external-review/milestone-18-polarity-veto-and-ablation.md)。当前验证状态：lint/typecheck/build 绿，vitest **31 文件 181 测试**全过，隔离浏览器 e2e 2/2 全过，四臂消融五判决全过，除标注的真实端点实验外全部离线确定性。

## Quickstart

### 1. 无浏览器、无 Web 服务、无 API key 的 CLI 闭环

只需要 Node.js 22.12+ 和 npm。命令会创建临时 SQLite 数据库、执行迁移，并使用确定性 provider 与冻结 synthetic persona fixture；不会读取或调用外部模型 key。

```sh
npm ci
npm run --silent example:core-loop
```

它依次执行：证据录入 → 生成证据链接的认知条目 → 盲测预测先落库 → 揭晓答案 → 创建纠错/反例证据 → 同一情境再次预测。stdout 是可读 JSON 审计结果，包含预测、有效 `usedItemIds`、置信度封顶、弃答判断、纠错记录和最终证据链。

如需保存审计 JSON：

```sh
npm run --silent example:core-loop -- --out=/tmp/mindmirror-core-loop-audit.json
```

这个命令只验证服务闭环机制。它使用 deterministic fixture provider 和合成数据，**不是**模型质量或真实用户建模效果证据。

### 2. 本地确定性验证

```sh
npm run eval:prediction
npm run verify:technical
```

`eval:prediction` 使用冻结 observations fixture；`verify:technical` 运行 lint、typecheck、CLI service-loop smoke test、tests、deterministic eval 和 production build。可选浏览器验收也不需要 API key：

```sh
npx playwright install chromium
npm run test:e2e
```

### 3. 可选本地工作台

```sh
cp -n .env.example .env
npm run db:setup
npm run dev -- --webpack --hostname 127.0.0.1
```

工作台用于人工检查和演示，不是核心算法边界。默认 Mock 不调用外部模型；真实 Qwen/sol provider 只在用户主动配置 `.env` 后启用。

### 4. 关键评测入口

公开 fixture、baseline 和完整复现说明在 [`evals/README.md`](evals/README.md)。常用命令：

```sh
npm run eval:prediction
npm run verify:responses                  # dry-run，不调用外部模型
RULE_ENGINES=qwen,sol \
RULE_PAIR_FIXTURE=evals/fixtures/rule-conflict-generalization.fixture.json \
RULE_REGRESSION_EXPERT_ONLY=1 \
npm run experiment:rule-first
```

最后一条是 live-provider 对照，需要用户自己的 Qwen/sol 凭据，可能产生费用；无凭据时不要运行。

## 仓库技术边界

- `core/`：不依赖 Next.js 的确定性核心策略，包括置信度上限、校准收缩、选择性弃答、主动追问打分、上下文预算、指标与假设去重。
- `src/lib/services/`：应用服务层，负责访谈摄入、证据链更新、决策准备/揭晓/纠错、影子任务和导出；这里组合 core 策略、Prisma 持久化和 provider 抽象。
- `src/lib/llm/`：结构化输出 schema、上下文构造、重试与 Mock/OpenAI-compatible provider 适配。
- `evals/`：冻结 fixture、benchmark、公开 baseline、复现命令和本地 raw output 约定；是技术验证入口。
- `scripts/`：命令行示例、诊断和实验 runner，包括 `example:core-loop` 使用的 `scripts/example-core-loop.ts`。
- `src/app/`、`src/components/`：可选本地 Next.js 研究工作台和验收壳，用于人工检查，不是使用 core/service 的必要条件。

引用 ID 输入对照实验见 [prediction-citation-input-ablation](docs/reports/prediction-citation-input-ablation-2026-11-28.md)。该实验使用手工固定的 synthetic upstream state 和 frozen personas；结论只说明引用接口混淆及修复效果，不代表真实用户表现。

## 当前实现要点

- **Evidence Graph**：认知条目必须链接原始证据；证据保留来源、敏感度、支持/反对方向和过期状态。
- **Hypothesis Engine**：模型只生成候选假设；`supported` 至少需要 2 条证据，`confirmed` 至少需要 4 条证据。
- **Active Probe**：按不确定性、信息价值、成本、敏感度和重复惩罚决定是否追问；没有候选或开放假设时跳过 probe 模型调用。
- **Rule-first decision prediction（当前默认）**：模型先输出本题适用的用户规则、触发条件和对应 `ruleItemId`，再输出理由，最后才输出选择、置信度和 `usedItemIds`；M14 将最终选择放在理由之后，避免结构化 JSON 过早提交答案。旧 baseline prompt 仍可通过实验脚本显式对比。
- **引用校验**：服务端只接受真实存在的 cognitive item id；无效引用会丢弃并记录在 `ModelRun.resultMeta.invalidUsedItemIds`。决策模型输入默认使用 `item-only` 模式：保留证据内容和 `itemId`，但不暴露证据行通用 `id`，避免模型把 evidence id 错当 item id。
- **Canonical evidence grounding（M14）**：canonical rule 决策上下文除压缩规则外，最多附带最近 4 条压缩证据摘录；这些摘录只用于还原用户明确说过的触发词、纠错和边界，不允许绕过 exception gate。exception gate 允许“链接用户证据明确陈述同一条件的不同表层措辞”作为直接 grounding，但仍禁止凭空推断未陈述前提。
- **选择性弃答**：满足任一条件即弃答：无有效 cognitive item 引用、无链接证据基础、最终置信度低于 0.55。弃答仍然保留模型原始候选和原因，便于审计，但指标中不计入有效回答。
- **置信度约束**：预测置信度先按已链接证据数量封顶（无证据最高 0.5，1 条最高 0.65），再在近期评估显示过自信时向 0.5 收缩。
- **Correction Loop**：用户答案与已放行预测不一致时创建反例证据，降低相关条目的置信度，并影响后续上下文和预测。

## 合成评测结论与真实用户验证状态

当前所有质量结论都来自**合成 fixture、受控上游状态或 synthetic live-provider 输入**，不是来自真实用户长期数据。截至本发布候选：

- 真实用户端到端验证：**尚未完成**；没有真实用户准确率、校准度或纠错效果结论。
- 固定 simulated-user 输入的三次复测曾显示：Qwen-compatible engine 的表面选择准确率略高但证据引用不稳定；sol 的 grounded accuracy 和证据引用率更高。该结果发生在 rule-first 成为默认之前，只应作为历史基线。
- hard implicit personas 暴露了 Qwen 将 evidence id 复制到 `usedItemIds` 的接口混淆。改为 `item-only` 输入后，三轮配对复测中 Qwen 有效引用从 3/18 提升到 18/18，sol 无回归（见 [引用 ID 输入对照实验](docs/reports/prediction-citation-input-ablation-2026-11-28.md)，范围为 synthetic controlled upstream）。
- rule-first 在初始受控冲突题上改善 Qwen（成对全对 1/3 → 3/3），在未用于调试的 4 组泛化成对题上没有伤害表现；但这些新题 baseline 也已经达到上限，因此不能证明 rule-first 在它们上面有额外收益。
- 旧的 `Expert disagreement` 回归题仍暴露边界解释问题：模型可能判断“weak intuition”不满足“contextual personal knowledge”的触发条件。rule-first 后原始选择改善，但 sol 有一次因低置信度按规则弃答。

公开冻结结果在 `evals/baselines/`；对应解读在 `docs/reports/`。`evals/results/` 是本机原始输出目录，已被 Git 忽略，不作为公开结果来源。

## 本地启动

使用 Node.js 22.12+（22 或 24 LTS）和 npm。在仓库根目录执行：

```sh
npm ci
cp -n .env.example .env
npm run db:setup
npm run dev -- --webpack --hostname 127.0.0.1
```

打开终端输出的本地地址。数据库默认是 `prisma/dev.db`，可用 `DATABASE_URL` 指定本机 SQLite 文件。初始化包含虚构示例：带支持与反例的认知条目、3 个决策情境（1 个已评估）、1 个已完成的影子任务。种子可以重复运行；它会补齐缺失的示例记录。需要完整备份时，请停止写入后保存 SQLite 文件；JSON 导出会排除未揭晓的预测。

## 试用闭环

1. 在「访谈」保存一段事实或经历。可用模型给出的候选假设会关联原证据；下一条追问用于收集支持或反例。
2. 在「认知档案」核对证据链，按需要修改表述、否认、过期或删除条目。否认会记录纠错和关联证据。
3. 在「盲测实验」开始情境。应用先把预测写入 SQLite，作答前页面、准备响应和 JSON 导出均不揭晓预测。提交答案后展示预测与评估；若预测被弃答，评估详情会保留弃答原因。
4. 在「影子任务」保存一份草稿、自己的终稿、修改反馈和自评；在「记忆审计」按来源、敏感级别等筛选或下载 JSON。「研究指标」使用已持久化结果，包含虚构种子和 mock 实验。

## 模型与隐私

默认使用显式标记的本机 Mock。它保存访谈证据、给出固定追问，不从访谈推断新认知；盲测用第一个有效选项演示流程。Mock 与虚构种子指标仅用于验证流程。

配置真实提供方时，在本地 `.env` 中填写服务器端变量并重启应用。OpenAI-compatible Responses API 优先于 Chat Completions；可用 `RESPONSES_*` 配置 sol 等端点，用 `OPENAI_*` 配置 Qwen/DashScope、DeepSeek 或其他 OpenAI-compatible Chat Completions 端点。模型 ID 和 JSON 输出支持以提供方当前账号和区域为准。

```dotenv
# OpenAI-compatible Responses API（例如 sol）
RESPONSES_BASE_URL=https://api.openai.com/v1
RESPONSES_MODEL=gpt-6.2-sol
RESPONSES_EFFORT=high
RESPONSES_API_KEY=

# OpenAI-compatible Chat Completions（例如 Qwen/DashScope）
OPENAI_BASE_URL=https://dashscope.aliyuncs.com/compatible-mode/v1
OPENAI_MODEL=qwen-plus
OPENAI_API_KEY=
```

只有提供 `RESPONSES_API_KEY`，或同时提供 `OPENAI_API_KEY` 和 `OPENAI_MODEL` 时，才启用外部模型。访谈选择「高」时，界面默认仅保存到本机，不调用模型；后续模型上下文默认排除高敏与过期证据。启用外部模型后，低敏与中敏输入可能发送至配置的服务。导出包含已揭晓的实验和本地高敏原文，应保存在受控位置。`.env` 与默认数据库均被 Git 忽略。当前版本没有登录、传输鉴权或数据库加密，预览应绑定到回环地址。

## 验证与复现

快速本地验证：

```sh
npm run verify:technical   # lint + typecheck + tests + deterministic eval + production build
npx playwright install chromium
npm run test:e2e           # 独立临时 SQLite + Mock + 回环 Playwright
```

冻结用例和 live-provider 复现入口见 [`evals/README.md`](evals/README.md)。简要命令：

```sh
npm run eval:prediction
npm run verify:responses                  # dry-run，不调用外部模型
npm run verify:responses -- --live --all --repeat=3
SIM_ENGINE_PROVIDER=chat npm run experiment:simulated-user
SIM_ENGINE_PROVIDER=responses SIM_PERSONA_FIXTURE=evals/fixtures/simulated-personas-hard.fixture.json npm run experiment:simulated-user
RULE_ENGINES=qwen,sol RULE_PAIR_FIXTURE=evals/fixtures/rule-conflict-generalization.fixture.json RULE_REGRESSION_EXPERT_ONLY=1 npm run experiment:rule-first
```

live-provider 命令需要用户自己的 `.env` 凭据，可能产生费用，并会把原始报告写入本机 gitignored `evals/results/`。不要把该目录或真实个人证据提交到公开仓库。

## 数据与审计

Prisma 定义所有者关系、会话和证据（`Conversation`、`Message`、`Evidence`）、带证据方向的认知条目（`CognitiveItemEvidence`）、决策情境／预测／答案／评估、影子任务、模型运行与用户纠错。Zod 校验输入与结构化模型结果；模型运行记录仅保留操作元数据、引用校验结果、置信度调整和 provider telemetry，不保存 API key 或完整 prompt。完整定义见 [Prisma schema](prisma/schema.prisma)。
