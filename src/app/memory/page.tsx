import { AppShell } from '@/components/app-shell';
import { MemoryAudit } from '@/components/workflows';
import { prisma } from '@/lib/db/prisma';
import { getDemoUserId } from '@/lib/api';
import { getProvider } from '@/lib/services/shared';
import { listCognitiveItems } from '@/lib/services/cognition';

async function readAudit() {
  const userId = await getDemoUserId();
  const [records, items] = await Promise.all([
    prisma.evidence.findMany({ where: { userId }, orderBy: { createdAt: 'desc' } }),
    listCognitiveItems(userId),
  ]);
  return { records, items, asOf: Date.now() };
}

export default async function MemoryPage({ searchParams }: { searchParams: Promise<{ source?: string | string[] }> }) {
  const audit = await readAudit();
  const { source } = await searchParams;
  const initialSource = typeof source === 'string' && audit.records.some((item) => item.sourceType === source) ? source : '';
  return <AppShell provider={getProvider().label}><section className="stack">
    <header className="page-heading"><h1>记忆审计</h1></header>
    <MemoryAudit {...audit} initialSource={initialSource} />
  </section></AppShell>;
}
