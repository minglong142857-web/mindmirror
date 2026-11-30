import Link from 'next/link';
import { AppShell } from '@/components/app-shell';
import { NeuroLabClient } from '@/components/neuro-lab-client';
import { getDemoUserId } from '@/lib/api';
import { getProvider } from '@/lib/services/shared';
import { getNeuroWorkspaceState } from '@/lib/services/neuro-twin';

export const dynamic = 'force-dynamic';

export default async function TwinLabPage() {
  const userId = await getDemoUserId();
  const state = await getNeuroWorkspaceState(userId);

  return (
    <AppShell provider={getProvider().label}>
      <section className="stack">
        <header className="page-heading">
          <div>
            <p className="eyebrow">计算神经科学 × 决策心理学 × 加密盲测验证</p>
            <h1>仿生认知校准与数字孪生实验舱</h1>
            <p>
              通过贝叶斯自适应博弈（ADO）与毫秒级反应时测定你的个体认知参数 θ_user，驱动五阶仿生脑回路，并在 SHA-256 密封擂台上与你本人真身同题对决。
            </p>
          </div>
          <Link className="button quiet" href="/phenotype">
            查看完整 18 项表型森林图谱 →
          </Link>
        </header>
        <NeuroLabClient initialState={state} />
      </section>
    </AppShell>
  );
}
