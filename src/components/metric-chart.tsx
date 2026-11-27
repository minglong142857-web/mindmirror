export interface MetricPoint { label: string; value: number | null; format?: 'percent' | 'count' | 'score'; detail?: string }

export function MetricChart({ title, description, series }: { title: string; description?: string; series: MetricPoint[] }) {
  const hasValue = series.some((point) => point.value !== null);
  return <section className="metric-block" aria-label={title}>
    <div className="metric-heading"><div><h3>{title}</h3>{description && <p>{description}</p>}</div></div>
    {!hasValue ? <p className="empty-state">尚无已记录结果；完成一次评估后，这里会显示实际指标。</p> : <div className="metric-series">
      {series.map((point) => {
        if (point.value === null) return <div className="metric-row" key={point.label}><span>{point.label}</span><span className="metric-missing">暂无数据</span></div>;
        const raw = point.format === 'percent' ? Math.round(point.value * 100) : point.value;
        const width = Math.max(0, Math.min(100, raw));
        const formatted = point.format === 'percent' ? `${raw}%` : point.format === 'score' ? `${point.value.toFixed(2)}` : `${point.value}`;
        return <div className="metric-row" key={point.label}>
          <div className="metric-row-label"><span>{point.label}</span><strong>{formatted}</strong></div>
          {point.format === 'percent' && <div className="metric-track" aria-hidden="true"><span style={{ width: `${width}%` }} /></div>}
          {point.detail && <small>{point.detail}</small>}
        </div>;
      })}
    </div>}
  </section>;
}
