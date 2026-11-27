import Link from 'next/link';
import { AppShell } from '@/components/app-shell';
import { StatusBadge } from '@/components/status-badge';
import { ConfidenceBar } from '@/components/confidence-bar';
import { getDashboard } from '@/lib/services/metrics';
import { getDemoUserId } from '@/lib/api';
import { getProvider } from '@/lib/services/shared';

export default async function Home() {
  const data = await getDashboard(await getDemoUserId());
  const meta = data.latestProbe?.resultMeta;
  const probe = meta && typeof meta === 'object' && !Array.isArray(meta) && typeof meta.bestProbe === 'string' ? meta.bestProbe : null;
  return <AppShell provider={getProvider().label}><section className="stack">
    <header className="page-heading"><div><p className="eyebrow">思镜 · 证据先于结论</p><h1>今天，先验证一个假设</h1><p>把真实选择留成可追溯的证据，再观察认知是否经得起反例。</p></div><Link className="button primary" href="/interview">记录一条证据</Link></header>
    <div className="stat-grid"><Stat label="认知条目" value={data.metrics.cognitiveItemCount}/><Stat label="证据记录" value={data.metrics.evidenceCount}/><Stat label="已完成盲测" value={data.metrics.evaluationCount}/><Stat label="预测命中率（含演示样本）" value={data.metrics.choiceAccuracy === null ? '—' : `${Math.round(data.metrics.choiceAccuracy * 100)}%`}/></div>
    <div className="two-column"><section className="panel"><div className="section-heading"><div><p className="eyebrow">建议下一步</p><h2>待验证的认知</h2></div><Link href="/cognition">查看全部 →</Link></div>{data.openItems[0] ? <><h3>{data.openItems[0].title}</h3><p>{data.openItems[0].description}</p><ConfidenceBar value={data.openItems[0].confidence}/><p className="muted">关联证据 {data.openItems[0].evidence.length} 条；请先确认支持与反例。</p></> : <p className="empty-state">还没有可验证假设。先在访谈中记录真实经历。</p>}</section><section className="panel"><p className="eyebrow">最近的预测实验</p><h2>校准来自已作答样本</h2>{data.latestEvaluation ? <><StatusBadge value={data.latestEvaluation.choiceCorrect ? 'confirmed' : 'disputed'}/><p>{data.latestEvaluation.choiceCorrect ? '最近一次预测与实际选择一致。' : '最近一次预测未命中，纠正已写入证据链。'}</p><small>理由相似度 {Math.round(data.latestEvaluation.reasonScore * 100)}%</small></> : <p className="empty-state">暂无已评估预测；盲测完成前不会显示预测内容。</p>}<Link className="text-link" href="/decisions">进入盲测实验 →</Link></section></div>
    <section className="panel"><div className="section-heading"><h2>下一条验证问题</h2><Link href="/interview">记录验证结果 →</Link></div><p>{probe ?? '回想最近一次没有按这个习惯行事的情况：当时有什么不同？'}</p><small className="muted">{probe ? `来自最近一次访谈 · ${data.latestProbe?.provider}` : '通用追问 · 暂无访谈建议'}</small></section>
  </section></AppShell>;
}
function Stat({ label, value }: { label: string; value: number | string }) { return <article className="stat-card"><span>{label}</span><strong>{value}</strong></article>; }
