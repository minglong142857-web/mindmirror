import { AppShell } from '@/components/app-shell';
import { ShadowWorkspace } from '@/components/workflows';
import { prisma } from '@/lib/db/prisma';
import { getDemoUserId } from '@/lib/api';
import { getProvider } from '@/lib/services/shared';
export default async function ShadowPage() { const tasks = await prisma.shadowTask.findMany({ where: { userId: await getDemoUserId() }, orderBy: { updatedAt: 'desc' } }); return <AppShell provider={getProvider().label}><section className="stack"><header className="page-heading"><div><p className="eyebrow">草稿 · 自主编辑 · 反馈</p><h1>影子任务</h1><p>观察镜像草稿与你的最终版本差在哪里，把修改原因留成数据。</p></div></header><ShadowWorkspace tasks={tasks}/></section></AppShell>; }
