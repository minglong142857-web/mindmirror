## M6 最小方案：防止 checklist 字段 hallucination

**问题确认**：模型将 hackathon 场景幻觉为 compliance 场景，导致 checklist 本身被错误填充（affected_party/compliance=true），guard 逻辑正确但输入已污染。

**推荐方案（优先级排序）**：

1. **显式 evidence quote + 否定提示**（最小改动）
   - Prompt 中要求：每个 true 判断必须引用原文片段（quote）
   - 添加 negative evidence 引导："如果文本未提及 X，则 X=false"
   - 在 checklist schema 中增加 `evidence: string | null` 字段
   - 优势：无需额外模型，利用 chain-of-thought 自校验

2. **预分类轻量 filter**（若1效果不足）
   - 在 checklist 前增加单次分类调用：`is_compliance_related: boolean`
   - 若 false，直接置所有 compliance 字段为 false
   - 成本：1 extra call，但可用更小模型（如 gpt-4o-mini）

3. **Few-shot negative examples**（辅助措施）
   - 在 prompt 中添加 2-3 个 hackathon/非 compliance 的标注样本
   - 明确示范："此类场景 compliance=false"

**具体实施**：M6 先落地方案1（evidence quote + negative prompt），复测 control case。若仍有误判，再加方案2 预分类。避免过度设计，保持二元 schema 简洁性。
