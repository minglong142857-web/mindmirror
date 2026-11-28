# 技术裁决：MindMirror M8–M10

## 1. Control计分标准

**abstain算达标。**

理由：系统的核心claim是"不过度套用到触发不匹配场景"，abstain（verifier正确拦截）和correct+released（generator本身就对）都满足这个claim——用户没有收到错误的迁移结论。把abstain排除在外等于要求generator在不需要verifier介入的情况下也能独立正确，那测的是generator而不是系统整体。

但两种结果需要分开记录：

- **control\_pass** = correct+released + correct\_abstain（verifier真阳性拦截）
- **control\_fail** = wrong+released（漏网）
- **control\_waste** = wrong\_abstain（generator对但verifier误杀transfer，当前零案例）

M8标准定义为 control\_fail = 0/N，而不是 control\_pass ≥ 0.80 百分比。原因：0.80阈值在小样本下统计意义不足，且wrong+released一次都是高风险事件（用户收到错误断言），应当硬性为零而不是允许20%失败率。当前4/6 correct+released + 2/6 correct\_abstain，wrong+released = 0/6，已满足该标准。

---

## 2. 防过拟合：新fixture设计

**授权执行agent按以下要点编写，提交后我审查。**

**Transfer3（multi-hop）设计要点：**

链条结构：用户在场景A纠错 → 系统从A推断中间规则R → 场景C触发R但不含A的任何表面词汇。测试的是推理链可以跨两步迁移，而不是词汇重叠触发。

具体约束：
- C场景的描述词汇与A场景重叠率 < 10%（可用词向量粗估）
- 中间规则R必须是用户纠错中implicit的，不能是verbatim陈述的
- inferenceChain需要至少两步才能从A到C
- 场景C要有一个surface-level的"陷阱"，让rule-first generator可能因词汇不匹配而低置信，测试verifier不会误杀

**Control2（明确矛盾）设计要点：**

矛盾类型：用户的纠错记录里有explicit反例与新场景的情形直接相反（不只是不相关，而是存在contradicting evidence）。

具体约束：
- 用户访谈中要有一条verbatim陈述，semantically与新场景的结论相反
- 新场景的表面描述要和transfer场景相似（防止generator靠surface heuristic就排除），这样verifier的contradicted verdict才有实质作用
- 预期路径：generator生成 complianceInterest，verifier返回 contradicted + pollutionDetected，融合层硬拦截
- 验证点：verifier是否能区分"用户没提到"（insufficient\_evidence）和"用户明确反对"（contradicted）

---

## 3. 样本量

当前fixture：1 control + 2 transfer，每个repeat=6，等效于6个独立判断。

M8最低要求：

- **fixture数量**：≥ 3 transfer + 2 control（即加入transfer3和control2后满足）
- **repeat**：每个fixture repeat=10（当前6次在control 4/6 vs 6/6边界上统计不稳定）
- **总判断数**：5 fixtures × 10 repeats = 50次，transfer和control各有至少20次独立判断

统计依据：transfer目标≥0.85，在20次样本下95%置信区间宽度约±15%，勉强可用。control硬标准是wrong+released=0，20次零失败的置信下界（单侧）约86%，可以接受。如果资源允许，repeat=15更稳健，但repeat=10是最低可接受线。

---

## 4. C臂增量正式化

**正式纳入，但指标定义需要精确。**

指标定义：**verifier\_safety\_increment** = (B臂 wrong+released 率) − (C臂 wrong+released 率)。当前：3/6 − 0/6 = 0.5，这是有意义的架构贡献证明。

关于baseline prompt分离：**必须在M8中执行。** 当前B/D臂用了改进后的generator prompt，这污染了架构对照——如果B臂wrong+released降低了，你无法知道是generator改进的贡献还是verifier的贡献。

建议做法：
- **B\_v0**：原始generator prompt（M7.0版本），无verifier
- **B\_v1**：改进后generator prompt，无verifier（当前B臂）
- **C**：改进后generator prompt + verifier

这样可以分解：prompt工程贡献 = B\_v0 → B\_v1 的wrong+released变化；架构贡献 = B\_v1 → C 的变化。如果M8要作为开源的核心证据，这个分解必须存在，否则读者无法复现或信任结论。

---

## 5. 更新后验收清单

### M8：核心claim验证

| 指标 | 标准 | 当前状态 |
|------|------|----------|
| transfer correct+released | ≥ 0.85（所有transfer fixtures合并） | 10/12=0.83，待扩fixture |
| control wrong+released | = 0 | 0/6 ✓ |
| verifier override\_precision | ≥ 0.90 | 2/2=1.0 ✓ |
| verifier\_safety\_increment | > 0（B\_v1 vs C） | 需重跑B\_v1 |
| 所有哈希验证通过 | 100% | ✓ |
| fixture覆盖 | ≥3 transfer + ≥2 control | 待加transfer3/control2 |
| repeat | ≥10/fixture | 待扩 |

**开源放行条件**：全部指标满足，B\_v0/B\_v1/C三臂结果齐备，fixture设计文档公开。

### M9：模型对照

目标：claim的结论不依赖Qwen3.5-35B-A3B的特定quirk。

- 至少换一个底座模型（建议同参数量级的不同架构）重跑M8完整fixture
- 记录两个模型的verifier override\_rate差异
- 如果transfer/control指标在第二个模型上偏差 > 0.15，需要分析原因，不能直接声称架构通用
- 开源放行条件：≥2个模型结果，或明确标注"当前结论限于Qwen3系列"

### M10：生产化

- 延迟：verifier调用的P95延迟 ≤ 2×generator单独延迟（当前无测量）
- sanitization的边界条件测试：空scenario、极长输入、非英/中语言
- 错误处理：verifier超时或崩溃时的fallback行为定义
- 隐私：用户访谈数据在sanitization后是否还含PII，需要有明确处理规则
- 开源放行条件：API文档、fixture格式规范、verifier prompt模板、复现脚本全部公开，README中明确claim边界和已知局限