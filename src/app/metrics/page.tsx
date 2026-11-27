import { AppShell } from '@/components/app-shell';
import { MetricChart } from '@/components/metric-chart';
import { getDemoUserId } from '@/lib/api';
import { getProvider } from '@/lib/services/shared';
import { getMetrics } from '@/lib/services/metrics';
export default async function MetricsPage() {
  const data = await getMetrics(await getDemoUserId());
  return <AppShell provider={getProvider().label}><section className="stack">
    <header className="page-heading"><div><h1>研究指标</h1><p>包含虚构种子和已保存的演示样本。</p></div></header>
    <div className="metric-grid">
      <MetricChart title="预测评估" description={`已完成 ${data.evaluationCount} 次盲测`} series={[
        { label: '选择命中率', value: data.choiceAccuracy, format: 'percent' },
        { label: '平均理由相似度', value: data.reasonScore, format: 'percent' },
        { label: '平均校准误差', value: data.calibrationError, format: 'score' },
      ]}/>
      <MetricChart title="认知与反馈" series={[
        { label: '认知条目', value: data.cognitiveItemCount, format: 'count' },
        { label: '证据条目', value: data.evidenceCount, format: 'count' },
        { label: '已否定认知', value: data.rejectedCount, format: 'count' },
        { label: '纠错记录', value: data.correctionCount, format: 'count' },
      ]}/>
      <MetricChart title="影子任务" description={`已完成 ${data.shadowTaskCount} 项`} series={[
        { label: '平均自评', value: data.averageShadowRating, format: 'score' },
        { label: '接受率', value: data.shadowAcceptanceRate, format: 'percent', detail: '自评达到 4 / 5' },
        { label: '平均修改程度', value: data.averageShadowEdit, format: 'percent', detail: '仅统计同时有草稿和终稿的任务' },
      ]}/>
      <MetricChart title="置信度最低的领域" description="每个领域取置信度最低的待验证认知" series={data.uncertainItems.map((item) => ({ label: item.scope, value: item.confidence, format: 'percent' }))}/>
    </div>
  </section></AppShell>;
}
