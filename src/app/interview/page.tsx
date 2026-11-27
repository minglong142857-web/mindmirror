import { AppShell } from '@/components/app-shell';
import { InterviewForm } from '@/components/workflows';
import { prisma } from '@/lib/db/prisma';
import { getDemoUserId } from '@/lib/api';
import { getProvider } from '@/lib/services/shared';
export default async function InterviewPage() { const userId = await getDemoUserId(); const recent = await prisma.evidence.findMany({ where: { userId, sourceType: 'interview' }, orderBy: { createdAt: 'desc' }, take: 5 }); return <AppShell provider={getProvider().label}><section className="stack"><header className="page-heading"><div><p className="eyebrow">记录经历 · 形成假设 · 主动验证</p><h1>访谈与证据</h1><p>记录具体情境，让每条认知都能回到原始证据。</p></div></header><InterviewForm/><section className="panel"><h2>最近记录</h2>{recent.length ? recent.map((item) => <article className="evidence-row" key={item.id}><p>{item.quote}</p><small>{item.createdAt.toLocaleString('zh-CN')} · {item.kind} · 敏感度 {item.sensitivity}</small></article>) : <p className="empty-state">尚无访谈证据。</p>}</section></section></AppShell>; }
