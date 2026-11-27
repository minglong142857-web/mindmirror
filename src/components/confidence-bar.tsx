export function ConfidenceBar({ value, label = '启发式置信度' }: { value: number; label?: string }) {
  const percent = Math.round(Math.max(0, Math.min(1, value)) * 100);
  return <div className="confidence">
    <div className="confidence-heading"><span>{label}</span><strong>{percent}%</strong></div>
    <div className="confidence-track" role="meter" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent}>
      <span style={{ width: `${percent}%` }} />
    </div>
    <small>启发式分值，不代表科学概率</small>
  </div>;
}
