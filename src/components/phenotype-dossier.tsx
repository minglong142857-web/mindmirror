'use client';

import Link from 'next/link';
import { Download, Sparkles } from 'lucide-react';
import type { NeuroCognitiveDossier, PhenotypeDomain } from '../../core/neuro-cognition/types';
import { CognitiveRadarPentagon, ForestWhiskerRow } from './neuro-visuals';

const DOMAIN_SECTIONS: Array<{
  key: PhenotypeDomain;
  numeral: string;
  titleZh: string;
  titleEn: string;
  description: string;
}> = [
  {
    key: 'valuation',
    numeral: 'Ⅰ',
    titleZh: '神经经济学与主观价值编码',
    titleEn: 'Valuation & Risk Neuroeconomics · vmPFC / Ventral Striatum Functional Analogues',
    description: '剥离默认 AI 的线性期望值假设，定量刻画你对下行回撤痛感（λ）、边际收益曲率（ρ）、黑箱概率模糊性（η）、等待时间折现（k）以及自主控制权（γ_ctrl）的真实主观效用函数。',
  },
  {
    key: 'dynamics',
    numeral: 'Ⅱ',
    titleZh: '执行控制与漂移扩散决策动力学',
    titleEn: 'Executive Control & Drift-Diffusion Dynamics · dlPFC / dACC',
    description: '基于毫秒级反应时分布与高冲突试次选项往返轨迹，闭式解算前额叶模型基推演主导权重（ω）、证据积累漂移率（v）、拍板审慎阈限（a）与替代性试错摇摆指数（VTE）。',
  },
  {
    key: 'flexibility',
    numeral: 'Ⅲ',
    titleZh: '信念更新与认知灵活性（计算精神病学 RDoC 功能维）',
    titleEn: 'Asymmetric Belief Updating & Volatility Adaptation · Non-Clinical RDoC Constructs',
    description: '通过环境潜规则反转序列，分离正/负预测误差学习率（α₊/α₋）、确认偏误不对称度（CAI）、规则突变适应速度（α_vol）与路径依赖固着度（π）。',
  },
  {
    key: 'metacognition',
    numeral: 'Ⅳ',
    titleZh: '元认知监控与内省校准',
    titleEn: 'Metacognitive Sensitivity & Epistemic Calibration · Anterior PFC',
    description: '采用二阶信号检测论（Type-2 ROC）评估主观把握度对内在偏好一致性的真实区分效率（AUROC₂），以及过度自信或过度保守偏差（δ_conf, ECE）。',
  },
  {
    key: 'twin_fidelity',
    numeral: 'Ⅴ',
    titleZh: '心理语言学语用指纹与数字孪生同步率',
    titleEn: 'Psycholinguistic Pragmatic Vector & Cryptographic Twin Fidelity',
    description: '量化真实文本表达的四维语用结构（L₄），并以 SHA-256 先封存后开牌盲测检验你的仿生数字孪生相对无表型路人 AI 的净命中增益（TFS）。',
  },
];

export function PhenotypeDossierView({ dossier }: { dossier: NeuroCognitiveDossier }) {
  const { twinFidelity } = dossier;

  return (
    <div className="stack">
      <section className="panel monograph-hero">
        <div className="monograph-summary">
          <span className="node-tag">Computational Cognitive Phenotype Dossier · 非临床功能表型分析</span>
          <h2>个体计算认知表型综合综述</h2>
          <p className="signature-lead">{dossier.cognitiveSignatureSummaryZh}</p>

          <div className="fidelity-kpi-strip">
            <div>
              <span>数字孪生综合同步率 TFS</span>
              <strong>{twinFidelity.twinFidelityScore} / 100</strong>
            </div>
            <div>
              <span>密封盲测孪生命中率</span>
              <strong>{twinFidelity.twinAccuracy !== null ? `${Math.round(twinFidelity.twinAccuracy * 100)}%` : '待开牌'}</strong>
            </div>
            <div>
              <span>相对路人 AI 净增益 ΔAcc</span>
              <strong>
                {twinFidelity.netLift !== null
                  ? `${twinFidelity.netLift >= 0 ? '+' : ''}${Math.round(twinFidelity.netLift * 100)}%`
                  : '—'}
              </strong>
            </div>
            <div>
              <span>反共识特异题命中率</span>
              <strong>
                {twinFidelity.idiosyncraticAccuracy !== null
                  ? `${Math.round(twinFidelity.idiosyncraticAccuracy * 100)}% (n=${twinFidelity.idiosyncraticCount})`
                  : '—'}
              </strong>
            </div>
          </div>

          <div className="monograph-actions">
            <Link className="button primary" href="/twin-lab">
              <Sparkles size={14} /> 进入校准舱与三方盲测擂台
            </Link>
            <a className="button quiet" href="/api/neuro/report?format=markdown" download>
              <Download size={14} /> 导出完整 Markdown 科研报告
            </a>
            <a className="button quiet" href="/api/neuro/report?format=json" download>
              <Download size={14} /> 导出原始参数 JSON
            </a>
          </div>
        </div>

        <div className="monograph-radar-col">
          <CognitiveRadarPentagon latent={dossier.latent} />
          <small className="radar-legend">
            实线青绿：你的个体计算表型（θ_user） · 虚线灰蓝：默认理性基线（Homo Economicus）
          </small>
        </div>
      </section>

      {DOMAIN_SECTIONS.map((sec) => {
        const domainMetrics = dossier.metrics.filter((m) => m.domain === sec.key);
        return (
          <section className="panel domain-monograph" key={sec.key}>
            <header className="domain-header">
              <div className="domain-title-row">
                <span className="domain-numeral">{sec.numeral}</span>
                <div>
                  <h2>{sec.titleZh}</h2>
                  <small>{sec.titleEn}</small>
                </div>
              </div>
              <p>{sec.description}</p>
            </header>

            <div className="forest-list">
              {domainMetrics.map((metric) => (
                <ForestWhiskerRow key={metric.id} metric={metric} />
              ))}
            </div>
          </section>
        );
      })}

      <p className="privacy-note">
        科学边界说明：全部 18 项参数均由本机确定性数学模型（累积前景理论、双曲折现、EZ-Diffusion 随机游走闭式方程、不对称强化学习、二阶 ROC）根据实际行为试次与语料实时解算，代表非临床决策与认知加工功能偏好，不构成任何医学、神经科或精神科临床诊断。
      </p>
    </div>
  );
}
