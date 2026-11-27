import { AppShell } from '@/components/app-shell';
import { ConfidenceBar } from '@/components/confidence-bar';
import { EvidenceList } from '@/components/evidence-list';
import { StatusBadge } from '@/components/status-badge';
import { CognitionActions, Empty } from '@/components/workflows';
import { getDemoUserId } from '@/lib/api';
import { getProvider } from '@/lib/services/shared';
import { listCognitiveItems } from '@/lib/services/cognition';
export default async function CognitionPage() { const items = await listCognitiveItems(await getDemoUserId()); return <AppShell provider={getProvider().label}><section className="stack"><header className="page-heading"><div><p className="eyebrow">可追溯 · 可反驳 · 可修订</p><h1>认知档案</h1><p>置信度是启发式排序，不是科学概率；没有证据链的条目不应存在。</p></div></header>{items.length ? items.map((item) => <article className="panel cognition-card" id={item.id} key={item.id}><div className="section-heading"><div><StatusBadge value={item.status}/><h2>{item.title}</h2></div><span className="scope">{item.category} · {item.scope}</span></div><p>{item.description}</p><ConfidenceBar value={item.confidence}/><h3>证据链</h3><small className="muted">支持 {item.evidence.filter((link) => link.polarity === 'support').length} · 反证 {item.evidence.filter((link) => link.polarity === 'counter' || link.polarity === 'denial').length} · 更新于 {item.updatedAt.toISOString().slice(0, 10)}</small><p>待验证：在哪些情境下，这条认知不成立？ <a className="text-link" href="/interview">记录反例 →</a></p><EvidenceList items={item.evidence.map((link) => ({ ...link.evidence, polarity: link.polarity, note: link.note }))}/><CognitionActions item={item}/></article>) : <Empty text="暂无认知条目。保存访谈证据后，系统会形成待验证假设。"/>}</section></AppShell>; }
