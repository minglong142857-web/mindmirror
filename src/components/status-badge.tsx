const labels: Record<string, string> = {
  hypothesis: '待验证', supported: '有支持', confirmed: '多来源支持', disputed: '存在冲突', rejected: '已否定', expired: '已失效',
  low: '低敏感', medium: '中敏感', high: '高敏感', support: '支持', counter: '反例', context: '背景', denial: '否定',
  draft: '草稿', completed: '已完成', observation: '观察', shadow_edit: '任务修订', interview: '访谈', decision: '决策', user_correction: '用户更正',
};

export function StatusBadge({ value }: { value: string }) {
  const tone = value === 'confirmed' || value === 'support' || value === 'completed' ? 'positive'
    : value === 'disputed' || value === 'counter' || value === 'medium' ? 'caution'
      : value === 'rejected' || value === 'denial' || value === 'high' || value === 'expired' ? 'negative'
        : value === 'hypothesis' || value === 'context' ? 'info' : 'neutral';
  return <span className={`status-badge status-${tone}`}>{labels[value] ?? value}</span>;
}
