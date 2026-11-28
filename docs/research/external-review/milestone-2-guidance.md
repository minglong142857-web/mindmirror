## Milestone 1 评审

**总体判定：条件合格。**

核心骨架完整：访谈→预测→落库→seal→作答→纠错摄入的链路跑通，`predictionSealedBeforeAnswer=true` 是防造假的关键保证，`traceFieldsPresent=true` 说明结构化字段到位。但有两个硬缺口：

1. **transfer/control 题未执行**——这不是边缘路径，是 human-trial 的核心验证对象。initial 题只测基线，transfer 测迁移，control 测边界抵抗，三类缺一不可。
2. **纠错摄入的闭环未验证**——字段写入≠真正作为新证据影响后续预测。摄入逻辑是否被调用、是否改变了后续题目的 context，smoke 没有覆盖。

---

## Milestone 2 最小验收标准

**核心目标：transfer/control 执行 + 纠错迁移可验证 + 防造假加固**

**必须通过的验收项（全部 pass 才算合格）：**

**1. 题型完整性**
- transfer 题至少 2 道执行完整流程（预测→seal→作答→纠错）
- control 题至少 1 道执行完整流程
- smoke 新增字段：`questionTypeCoverage: ["initial","transfer","control"]`

**2. 纠错迁移可验证**
- 在 transfer/control 题中，系统预测的 context 必须包含前序纠错记录的引用（字段 `priorCorrections: [...]`）
- 至少 1 道题的预测与"无纠错摄入时的预测"可对比（建议 dry-run 模式或 log diff）
- smoke 新增字段：`correctionFedIntoContext=true`

**3. 防造假加固**
- 验证 seal 时间戳早于任何 answer 写入时间戳（已有），追加：验证 seal 内容 hash 在作答后未变（`sealIntegrityPostAnswer=true`）
- 纠错字段 `wrong/why/correct/evidence` 不可由用户在作答时直接覆盖，只能由系统基于 answer 生成

**4. 边界**
- control 题作答"正确"时，纠错字段应为空或标记 `noCorrection`，不能伪造纠错

**不在 M2 范围**：多用户并发、持久化存储切换、UI。保持 CLI smoke 形式即可。
