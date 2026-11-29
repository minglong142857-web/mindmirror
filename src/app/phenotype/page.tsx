import { AppShell } from '@/components/app-shell';
import { PhenotypeDossierView } from '@/components/phenotype-dossier';
import { getDemoUserId } from '@/lib/api';
import { getProvider } from '@/lib/services/shared';
import { getNeuroWorkspaceState } from '@/lib/services/neuro-twin';

export const dynamic = 'force-dynamic';

export default async function PhenotypePage() {
  const userId = await getDemoUserId();
  const state = await getNeuroWorkspaceState(userId);

  return (
    <AppShell provider={getProvider().label}>
      <section className="stack">
        <header className="page-heading">
          <div>
            <p className="eyebrow">5 大计算认知维度 · 18 项定量参数与 95% 可信区间</p>
            <h1>计算认知表型与孪生同步率图谱</h1>
            <p>
              汇总累积校准试次（n={state.dossier.totalCalibrationTrials}）、个人真实语料（n={state.dossier.corpusSampleCount}）与密封盲测战绩（n={state.dossier.twinFidelity.evaluatedDuelCount}）的实算参数矩阵。
            </p>
          </div>
        </header>
        <PhenotypeDossierView dossier={state.dossier} />
      </section>
    </AppShell>
  );
}
