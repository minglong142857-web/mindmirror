'use client';

import type {
  FiveStageThoughtTrace,
  LatentCognitiveVector,
  ParameterMetric,
  PosteriorCurvePoint,
} from '../../core/neuro-cognition';

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function PosteriorSparkline({
  curve,
  mean,
  ci95,
  scaleMin,
  scaleMax,
  height = 54,
}: {
  curve: PosteriorCurvePoint[];
  mean: number;
  ci95: [number, number];
  scaleMin: number;
  scaleMax: number;
  height?: number;
}) {
  if (!curve.length) return null;
  const width = 220;
  const padX = 6;
  const padY = 6;
  const span = Math.max(1e-6, scaleMax - scaleMin);
  const toX = (x: number) => padX + clamp((x - scaleMin) / span, 0, 1) * (width - padX * 2);
  const toY = (d: number) => height - padY - clamp(d, 0, 1) * (height - padY * 2);

  const linePts = curve.map((pt) => `${toX(pt.x).toFixed(1)},${toY(pt.density).toFixed(1)}`).join(' ');
  const areaPts = `${toX(curve[0]!.x).toFixed(1)},${height - padY} ${linePts} ${toX(curve[curve.length - 1]!.x).toFixed(1)},${height - padY}`;
  const meanX = toX(mean);
  const ciLoX = toX(ci95[0]);
  const ciHiX = toX(ci95[1]);

  return (
    <svg className="posterior-svg" viewBox={`0 0 ${width} ${height}`} role="img" aria-label="贝叶斯后验概率密度曲线">
      <rect
        x={ciLoX}
        y={padY}
        width={Math.max(2, ciHiX - ciLoX)}
        height={height - padY * 2}
        fill="#0d746e"
        fillOpacity={0.11}
        rx={2}
      />
      <polygon points={areaPts} fill="#0d746e" fillOpacity={0.18} />
      <polyline points={linePts} fill="none" stroke="#0d746e" strokeWidth={1.8} />
      <line x1={meanX} y1={padY - 2} x2={meanX} y2={height - padY + 2} stroke="#0a4f4b" strokeWidth={1.5} strokeDasharray="2 2" />
    </svg>
  );
}

export function ForestWhiskerRow({ metric }: { metric: ParameterMetric }) {
  const span = Math.max(1e-6, metric.scaleMax - metric.scaleMin);
  const pct = (val: number) => clamp(((val - metric.scaleMin) / span) * 100, 0, 100);

  const normLeft = pct(metric.normRange[0]);
  const normWidth = Math.max(1.5, pct(metric.normRange[1]) - normLeft);
  const ciLeft = pct(metric.ci95[0]);
  const ciWidth = Math.max(1, pct(metric.ci95[1]) - ciLeft);
  const pointLeft = pct(metric.value);

  const outsideNorm = metric.value < metric.normRange[0] || metric.value > metric.normRange[1];

  return (
    <article className="forest-row">
      <div className="forest-meta">
        <div className="forest-title-line">
          <code className="math-symbol">{metric.symbol}</code>
          <div>
            <h4>{metric.nameZh}</h4>
            <span className="forest-en">{metric.nameEn}</span>
          </div>
        </div>
        <small className="forest-source">
          样本 n={metric.sampleSize} · {metric.paradigmSource}
        </small>
      </div>

      <div className="forest-track-col">
        <div className="forest-track" title={`常模区间 [${metric.normRange[0]}, ${metric.normRange[1]}] · 95% CI [${metric.ci95[0]}, ${metric.ci95[1]}]`}>
          <div className="forest-norm-band" style={{ left: `${normLeft}%`, width: `${normWidth}%` }} />
          <div className="forest-ci-bar" style={{ left: `${ciLeft}%`, width: `${ciWidth}%` }} />
          <span
            className={`forest-point${outsideNorm ? ' outlier' : ''}`}
            style={{ left: `${pointLeft}%` }}
          />
        </div>
        <div className="forest-scale-labels">
          <span>{metric.scaleMin}</span>
          <span className="norm-caption">常模参考带 [{metric.normRange[0]}–{metric.normRange[1]}]</span>
          <span>{metric.scaleMax}</span>
        </div>
        {metric.posteriorCurve ? (
          <PosteriorSparkline
            curve={metric.posteriorCurve}
            mean={metric.value}
            ci95={metric.ci95}
            scaleMin={metric.scaleMin}
            scaleMax={metric.scaleMax}
            height={40}
          />
        ) : null}
      </div>

      <div className="forest-readout">
        <div className="forest-score-box">
          <strong className="tabular-score">{metric.displayValue}</strong>
          <code className="ci-badge">95% CI [{metric.ci95[0]}, {metric.ci95[1]}]</code>
        </div>
        <p className="forest-interp">{metric.interpretationZh}</p>
      </div>
    </article>
  );
}

export function CognitiveRadarPentagon({ latent }: { latent: LatentCognitiveVector }) {
  const axes = [
    { label: '损失防御 λ', twin: clamp((latent.lossAversion - 0.6) / 3.4, 0.08, 1), base: (1.0 - 0.6) / 3.4 },
    { label: '反黑箱透明 η', twin: clamp((latent.ambiguityAversion + 0.3) / 1.5, 0.08, 1), base: (0.0 + 0.3) / 1.5 },
    { label: '控制权溢价 γ', twin: clamp(latent.controllabilityPremium / 1.0, 0.08, 1), base: 0.08 },
    { label: '前额叶推演 ω', twin: clamp(latent.modelBasedWeight, 0.08, 1), base: 0.9 },
    { label: '反转灵活性 α_vol', twin: clamp(latent.volatilityAdaptation, 0.08, 1), base: 0.5 },
  ];

  const cx = 135;
  const cy = 126;
  const rMax = 84;
  const angleAt = (idx: number) => -Math.PI / 2 + (idx * 2 * Math.PI) / axes.length;
  const pointAt = (idx: number, ratio: number) => {
    const a = angleAt(idx);
    return `${(cx + Math.cos(a) * rMax * ratio).toFixed(1)},${(cy + Math.sin(a) * rMax * ratio).toFixed(1)}`;
  };

  const rings = [0.25, 0.5, 0.75, 1.0];
  const twinPoly = axes.map((ax, i) => pointAt(i, ax.twin)).join(' ');
  const basePoly = axes.map((ax, i) => pointAt(i, ax.base)).join(' ');

  return (
    <svg className="radar-svg" viewBox="0 0 270 250" role="img" aria-label="个体计算认知表型与默认理性人五维对照图">
      {rings.map((r) => (
        <polygon
          key={r}
          points={axes.map((_, i) => pointAt(i, r)).join(' ')}
          fill="none"
          stroke="#d5e0e3"
          strokeWidth={1}
        />
      ))}
      {axes.map((ax, i) => {
        const a = angleAt(i);
        const lx = cx + Math.cos(a) * (rMax + 24);
        const ly = cy + Math.sin(a) * (rMax + 18);
        return (
          <g key={ax.label}>
            <line x1={cx} y1={cy} x2={cx + Math.cos(a) * rMax} y2={cy + Math.sin(a) * rMax} stroke="#dce5e7" />
            <text
              x={lx}
              y={ly}
              textAnchor="middle"
              dominantBaseline="middle"
              fontSize="10.5"
              fill="#32464e"
              fontWeight={500}
            >
              {ax.label}
            </text>
          </g>
        );
      })}
      <polygon points={basePoly} fill="#647c90" fillOpacity={0.12} stroke="#647c90" strokeWidth={1.4} strokeDasharray="4 3" />
      <polygon points={twinPoly} fill="#0d746e" fillOpacity={0.24} stroke="#0d746e" strokeWidth={2.2} />
      {axes.map((ax, i) => {
        const [px, py] = pointAt(i, ax.twin).split(',');
        return <circle key={ax.label} cx={px} cy={py} r={3.5} fill="#0d746e" />;
      })}
    </svg>
  );
}

export function FiveStageCircuitView({ trace }: { trace: FiveStageThoughtTrace }) {
  const { stage1Hippocampal: s1, stage2DualProcess: s2, stage3Valuation: s3, stage4ConflictGate: s4, stage5PragmaticMonologue: s5 } = trace;

  return (
    <div className="circuit-stack">
      {s3.idiosyncraticDivergence ? (
        <div className="divergence-banner">
          <strong>反共识个体特异分歧已触发</strong>
          <span>
            路人理性 AI（Homo Economicus）按线性期望值会选 <b>选项 {s3.baseChosenKey}</b>，但你的计算认知表型（θ_user）将决策逆转为 <b>选项 {s3.twinChosenKey}</b>。
          </span>
        </div>
      ) : null}

      <div className="circuit-grid">
        <section className="circuit-node">
          <header>
            <span className="node-tag">回路 I · Hippocampus + 语义规则层</span>
            <h4>海马体情景模式补全与跨轮规则记忆</h4>
          </header>
          <p>{s1.summaryZh}</p>
          {s1.retrievedCases.length ? (
            <ul className="mini-case-list">
              {s1.retrievedCases.map((m) => (
                <li key={m.episode.id}>
                  <strong>{m.episode.title}</strong>
                  <span>共振 {Math.round(m.resonanceScore * 100)}% · ΔSV {m.somaticDeltaA >= 0 ? '+' : ''}{m.somaticDeltaA}</span>
                  <small>{m.episode.chosenAction}</small>
                </li>
              ))}
            </ul>
          ) : null}
          {s1.matchedCanonicalRules?.length ? (
            <ul className="mini-case-list canonical-rule-list">
              {s1.matchedCanonicalRules.map((rule) => (
                <li key={rule.ruleId}>
                  <strong>{rule.title}</strong>
                  <span>规则触发共振 {Math.round(rule.score * 100)}%</span>
                  {rule.matchedTerms.length ? <small>命中触发词：{rule.matchedTerms.slice(0, 5).join(' · ')}</small> : null}
                </li>
              ))}
            </ul>
          ) : null}
        </section>

        <section className="circuit-node">
          <header>
            <span className="node-tag">回路 II · Striatum vs dlPFC</span>
            <h4>双系统竞争与模型基仲裁（ω = {Math.round(s2.effectiveOmega * 100)}%）</h4>
          </header>
          <p>{s2.summaryZh}</p>
          <div className="dual-pill-row">
            <span className="sys-pill">快直觉 System 1 → 选项 {s2.system1PreferredKey}</span>
            <span className="sys-pill primary">慢推演 System 2 → 选项 {s2.system2PreferredKey}</span>
          </div>
        </section>

        <section className="circuit-node wide">
          <header>
            <span className="node-tag">回路 III · vmPFC Valuation</span>
            <h4>腹内侧前额叶主观价值折算（你的表型效用 SV vs 默认理性 AI）</h4>
            {s3.drivingSource ? (
              <div className="dual-pill-row">
                <span className={`sys-pill${s3.drivingSource === 'phenotype' ? '' : ' primary'}`}>
                  {s3.drivingSource === 'canonical_rule'
                    ? '规则记忆驱动：canonical 规则先验逆转了本局选择'
                    : s3.drivingSource === 'hybrid'
                      ? '双层协同：规则记忆与计算表型方向一致'
                      : '计算表型驱动：本局由 θ_user 参数模型主导'}
                </span>
              </div>
            ) : null}
          </header>
          <div className="valuation-compare">
            {(['A', 'B'] as const).map((key) => {
              const optSpec = key === 'A' ? trace.options[0] : trace.options[1];
              const twinBreak = key === 'A' ? s3.twinOptionA : s3.twinOptionB;
              const twinNet = key === 'A' ? s3.twinNetSvA : s3.twinNetSvB;
              const twinProb = key === 'A' ? s3.twinProbA : s3.twinProbB;
              const baseProb = key === 'A' ? s3.baseProbA : s3.baseProbB;
              const isTwinPick = s3.twinChosenKey === key;
              return (
                <div className={`val-card${isTwinPick ? ' chosen' : ''}`} key={key}>
                  <div className="val-card-head">
                    <strong>选项 {key}：{optSpec.labelNarrative}</strong>
                    <code>SV_twin = {twinNet.toFixed(2)}</code>
                  </div>
                  <div className="prob-bars">
                    <div>
                      <span>你的数字孪生倾向</span>
                      <div className="bar-bg"><i className="bar-twin" style={{ width: `${Math.round(twinProb * 100)}%` }} /></div>
                      <b>{Math.round(twinProb * 100)}%</b>
                    </div>
                    <div>
                      <span>默认理性 AI 基线</span>
                      <div className="bar-bg"><i className="bar-base" style={{ width: `${Math.round(baseProb * 100)}%` }} /></div>
                      <b>{Math.round(baseProb * 100)}%</b>
                    </div>
                  </div>
                  <div className="sv-terms">
                    <span>收益项 +{twinBreak.gainTerm.toFixed(2)}</span>
                    <span>损失惩罚 -{twinBreak.lossPenalty.toFixed(2)}</span>
                    <span>模糊调整 {twinBreak.ambiguityAdjustment >= 0 ? '+' : ''}{twinBreak.ambiguityAdjustment.toFixed(2)}</span>
                    <span>时间折现 ×{twinBreak.discountFactor.toFixed(2)}</span>
                    <span>控制溢价 +{twinBreak.controlBonus.toFixed(2)}</span>
                  </div>
                </div>
              );
            })}
          </div>
          <ul className="driver-list">
            {s3.divergenceDriversZh.map((d) => <li key={d}>{d}</li>)}
          </ul>
        </section>

        <section className="circuit-node">
          <header>
            <span className="node-tag">回路 IV · dACC & Metacognition</span>
            <h4>前扣带回冲突熵与反应时预判</h4>
          </header>
          <p>{s4.summaryZh}</p>
          <div className="telemetry-kv">
            <div><span>决策冲突熵 H</span><strong>{s4.conflictEntropyBits} bit</strong></div>
            <div><span>预判思考耗时</span><strong>{(s4.predictedRtMs / 1000).toFixed(1)} s ({s4.predictedHesitationMultiplier}×)</strong></div>
            <div><span>校准把握度</span><strong>{Math.round(s4.calibratedConfidence * 100)}%</strong></div>
          </div>
          {s4.activeProbeQuestionZh ? (
            <p className="probe-callout">主动验证追问：{s4.activeProbeQuestionZh}</p>
          ) : null}
        </section>

        <section className="circuit-node">
          <header>
            <span className="node-tag">回路 V · Pragmatic Broca Layer</span>
            <h4>个体心理语言学编码独白（CFI {s5.appliedStyleVector.conclusionFirstIndex} · PDI {s5.appliedStyleVector.pragmaticDirectness}）</h4>
          </header>
          <blockquote className="twin-monologue">{s5.innerMonologueZh}</blockquote>
          <small className="base-contrast">{s5.baseAiRationaleZh}</small>
        </section>
      </div>
    </div>
  );
}
