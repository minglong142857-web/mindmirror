# 技术裁决

**M6失败的根因不是quote机制设计问题，而是Qwen3.5-35B在逻辑推理边界上的能力饱和。** quote校验只是把"错误放行"变成"错误弃答"，模型仍把hackathon builders幻觉成compliance stakeholder。Q2（compliance interest判断）本质是推理任务而非抽取任务，verbatim quote要求与任务性质不匹配。

**建议立即转向生成-验证分离架构（M7），而非继续修补单模型prompt。**

---

# M7最小方案（优先级排序）

## Priority 1: 生成-验证分离架构

**执行指令：**
1. 保留现有场景分类API（`classifyScenario`），作为Generator角色
2. 新增独立Verifier API（`verifyTriggerConditions`）：
   - 输入：scenario原文 + Generator输出的classification
   - 输出：每个触发条件的三元判断（`supported` / `contradicted` / `insufficient_evidence`）+ verbatim引用supporting/contradicting evidence
   - Prompt策略：你是adversarial reviewer，任务是证伪Generator的判断；只有scenario**显式支持**时才返回supported
3. C端融合逻辑：
   ```
   if verifier.any(contradicted): final = false
   elif verifier.all(supported): final = generator.result
   else: final = abstain (insufficient evidence)
   ```

**验收证据：**
- control用例：Verifier必须对"hackathon builders → compliance interest"返回`contradicted`或`insufficient_evidence`，附引用"explore ideas quickly"作为contradicting evidence
- transfer2用例：Verifier对"financial infrastructure → compliance interest"返回`supported`，附推理链："security-conscious + buyer decision → implies regulatory concern"（允许推理标注，不强制verbatim）
- 新增metric：`verifier_override_rate`（Verifier推翻Generator的比例）应在10-30%区间

**技术rationale：** 单模型self-critique已被M4-M6证明无效（幻觉在critique阶段复现）。独立API调用强制模型加载不同角色context，architectural separation比prompt engineering更可靠。类似constitutional AI的critic模式。

---

## Priority 2: 触发条件判断schema重构

**执行指令：**
针对Q2（affectedPartyComplianceInterest）改为结构化推理输出：
```typescript
{
  complianceInterest: {
    claim: boolean,
    scenarioEvidence: string,  // 原文短语，可多条用|分隔
    inferenceChain: string | null,  // 若无显式mention，必填推理依据
    confidence: "explicit" | "strong_inference" | "weak_inference"
  }
}
```

Verifier专门检查：
- 若`confidence=explicit`但`scenarioEvidence`不是verbatim → 判`contradicted`
- 若`confidence=weak_inference`且`inferenceChain`包含纠错文本关键词（"compliance", "verify"）→ 判`contradicted`（污染检测）

**验收证据：**
- control用例：Generator输出`weak_inference` + inferenceChain包含污染 → Verifier降级为false
- transfer2用例：Generator输出`strong_inference` + 干净推理链 → Verifier维持true

---

## Priority 3: 负例few-shot注入（仅Generator侧）

**执行指令：**
在Generator的system prompt中添加2个标注负例：
```
Negative Example 1:
Scenario: "hackathon team exploring tracing tools"
Wrong reasoning: "They need compliance verification" ❌
Correct: affectedPartyPresent=true, complianceInterest=false (exploration context, no regulatory mention)

Negative Example 2:
Scenario: "startup founder demoing to angel investors"
Wrong reasoning: "Investors are stakeholders needing verification" ❌
Correct: affectedPartyPresent=true, complianceInterest=false (unless investor explicitly raises compliance concerns)
```

**验收证据：**
- control用例Generator输出的`complianceInterest.claim`直接为false（无需Verifier纠正）
- 若无效（Generator仍输出true），说明Qwen对negative example不敏感，依赖Priority 1的Verifier兜底

**技术rationale：** 负例成本低，但Qwen系列对few-shot sensitivity不如GPT系列。设为P3是因为即使失败也不阻塞P1/P2。

---

# C臂增量价值判断

**暂时降级C臂优先级，但保留测试桩。**

理由：
1. M6数据显示B/D/C三臂选择行为完全一致，C未体现证据链的独立贡献
2. 当前瓶颈在trigger boundary（逻辑判断），不在evidence recall（信息检索）
3. 证据链价值可能在M8+显现（如多轮澄清、反事实解释），但M7应聚焦trigger precision

**具体动作：**
- 保留C臂代码和测试用例（`evaluateWithMindMirror`），但M7复测只跑A/B/D三臂
- 在M7 Verifier中埋"evidence chain consult"接口桩：若Verifier判`insufficient_evidence`，可选调用C臂寻找supporting evidence（未来激活）
- C臂重新评估时机：M8达到transfer≥0.85 + control≥0.80后，测试C臂能否进一步提升confidence calibration或减少abstention rate

---

# 开源验收标准（最低里程碑）

## Milestone 8: 核心claim验证通过
**必须指标：**
1. Transfer accuracy ≥ 0.85（Wilson 95% lower bound）
2. Control accuracy ≥ 0.80（同上）
3. Counterfactual causality maintained（所有测试用例hash验证通过）
4. Verifier override precision ≥ 0.70（推翻的案例中真阳性占比）

**交付物：**
- `docs/TECHNICAL_VALIDATION.md`：包含M7完整实验日志（API traces、confusion matrix、failure case analysis）
- Sealed evaluation harness可复现（`npm run eval:sealed`一键跑完）

## Milestone 9: 对照实验完成
**必须对照组：**
1. Qwen-baseline (当前) vs. GPT-4o-mini（平价档）
2. 若Qwen M7仍失败但4o-mini通过 → 在README明确标注"requires capable reasoning model"
3. 若两者都通过 → Qwen可作为"cost-effective option"

**交付物：**
- `docs/MODEL_COMPATIBILITY.md`：不同底座的性能表格 + cost/latency分析

## Milestone 10: 生产化准备
**代码质量：**
1. 所有API endpoint有rate limit + error boundary
2. PII scrubbing（若访谈数据包含敏感信息）
3. Verifier cache layer（相同scenario不重复调用）
4. `examples/quickstart.ts`可在5分钟内跑通demo

**文档：**
- `README.md`：30秒elevator pitch + architecture diagram + quick start
- `docs/RESEARCH_CLAIMS.md`：从claim到validation evidence的完整映射
- `CHANGELOG.md`：M4-M10的decision log（已有commit可自动生成）

## 开源时机判断
**可以开源：** M8+M9通过，M10完成80%  
**理由：** 核心claim已验证，对照实验证明可复现性，代码质量达到"research prototype"标准（不要求production-grade）

**不建议开源：** M8任一指标<0.75  
**理由：** transfer/control准确率过低会被质疑"数字孪生是否成立"，损害项目credibility

**当前距离：** 假设M7三周内完成 → 最快开源窗口在M7验收后4-6周（留时间跑M9对照+M10文档）

---

# 执行检查点

M7完成后回报：
1. Verifier API的3个control/transfer用例完整JSON output
2. `verifier_override_rate`和`verifier_override_precision`数值
3. 若M7仍失败：附Qwen vs. 4o-mini的对照结果，决定是否escalate到architectural change（如symbolic rule engine预过滤）

预计M7 token消耗：~150k (Generator 50k + Verifier 80k + 测试overhead 20k)，在你的200k budget内。开始吧。