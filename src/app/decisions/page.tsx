import { AppShell } from '@/components/app-shell';
import { DecisionLab } from '@/components/workflows';
import { prisma } from '@/lib/db/prisma';
import { getDemoUserId } from '@/lib/api';
import { getProvider } from '@/lib/services/shared';
export default async function DecisionsPage() { const scenarios = await prisma.decisionScenario.findMany({ where: { userId: await getDemoUserId(), status: { not: 'archived' } }, orderBy: { createdAt: 'asc' } }); return <AppShell provider={getProvider().label}><section className="stack"><header className="page-heading"><div><p className="eyebrow">决策实验 · 盲测</p><h1>先作答，再揭晓</h1><p>预测先写入数据库，答案提交并完成评估前，界面不会请求或渲染预测内容。</p></div></header><DecisionLab scenarios={scenarios.map((s) => ({ id: s.id, title: s.title, prompt: s.prompt, options: s.options as string[] }))}/></section></AppShell>; }
