'use client';

import { useEffect, useRef, useState } from 'react';
import { Download, Lock, RotateCcw, ShieldCheck, Sparkles, Upload } from 'lucide-react';
import type {
  CalibrationStimulus,
  EpisodicCaseRecord,
  FiveStageThoughtTrace,
  NeuroCognitiveDossier,
  ParadigmId,
  PresentationMode,
} from '../../core/neuro-cognition';
import { CognitiveRadarPentagon, FiveStageCircuitView, PosteriorSparkline } from './neuro-visuals';
import { useToast } from './toast';

export interface NeuroWorkspaceData {
  hasSeedData: boolean;
  dossier: NeuroCognitiveDossier;
  paradigmQueues: Array<{
    paradigm: ParadigmId;
    totalCount: number;
    completedCount: number;
    nextStimulus: CalibrationStimulus | null;
    expectedInfoGainBits: number;
    predictiveProbA: number;
  }>;
  duelTemplates: Array<{
    id: string;
    title: string;
    category: string;
    prompt: string;
    options: Array<{ key: 'A' | 'B'; label: string }>;
  }>;
  activeSealedDuels: Array<{
    id: string;
    templateId: string | null;
    title: string;
    category: string;
    prompt: string;
    options: Array<{ key: 'A' | 'B'; label: string }>;
    sealHash: string;
    sealedAt: string;
    status: 'sealed';
  }>;
  revealedDuelHistory: Array<{
    id: string;
    title: string;
    category: string;
    prompt: string;
    options: Array<{ key: 'A' | 'B'; label: string }>;
    sealHash: string;
    sealedAt: string;
    revealedAt: string;
    provenance: string;
    twinChosenKey: 'A' | 'B';
    baseChosenKey: 'A' | 'B';
    humanChosenKey: 'A' | 'B';
    twinConfidence: number;
    baseConfidence: number;
    predictedRtMs: number;
    conflictEntropy: number;
    humanRtMs: number | null;
    humanOptionSwitches: number | null;
    humanConfidence: number | null;
    humanRationale: string | null;
    thoughtTrace: FiveStageThoughtTrace;
  }>;
  corpusSamples: Array<{
    id: string;
    title: string;
    contentPreview: string;
    charCount: number;
    sourceLabel: string;
    provenance: string;
    createdAt: string;
  }>;
  episodicCases: EpisodicCaseRecord[];
}

const PARADIGM_META: Record<ParadigmId, { title: string; subtitle: string; targetSymbols: string }> = {
  risk_loss_ambiguity: {
    title: '损益与黑箱博弈舱',
    subtitle: '累积前景理论 CPT & 艾尔斯伯格双罐范式',
    targetSymbols: 'λ · ρ · η',
  },
  intertemporal_control: {
    title: '跨期折现与控制权舱',
    subtitle: 'Mazur 双曲时间折现 & 可逆自主权溢价',
    targetSymbols: 'k · T½ · γ_ctrl',
  },
  dual_system_conflict: {
    title: '双系统限时冲突舱',
    subtitle: 'System-1 启发诱饵 vs dlPFC 二阶推演 + DDM',
    targetSymbols: 'ω · a · v · VTE',
  },
  reversal_volatility: {
    title: '潜规则暗中反转舱',
    subtitle: '计算精神病学不对称预测误差 & 波动率适应',
    targetSymbols: 'α₊/α₋ · CAI · α_vol · π',
  },
};

async function apiJson<T>(url: string, method = 'GET', body?: unknown): Promise<T> {
  const res = await fetch(url, {
    method,
    headers: body ? { 'Content-Type': 'application/json' } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  const json = await res.json();
  if (!res.ok) throw new Error(json.error ?? '操作失败');
  return json as T;
}

export function NeuroLabClient({ initialState }: { initialState: NeuroWorkspaceData }) {
  const [state, setState] = useState<NeuroWorkspaceData>(initialState);
  const [activeTab, setActiveTab] = useState<'calibrate' | 'duel' | 'sandbox' | 'corpus'>('calibrate');
  const [selectedParadigm, setSelectedParadigm] = useState<ParadigmId>('risk_loss_ambiguity');
  const [mode, setMode] = useState<PresentationMode>('narrative');
  const [busy, setBusy] = useState(false);
  const toast = useToast();

  // Millisecond behavioral telemetry for Calibration Pod
  const stimStartRef = useRef<number | null>(null);
  const [calChoice, setCalChoice] = useState<'A' | 'B' | null>(null);
  const [calSwitches, setCalSwitches] = useState(0);
  const [calConfidence, setCalConfidence] = useState(80);
  const [lastReversalFeedback, setLastReversalFeedback] = useState<string | null>(null);

  // Sandbox state
  const [sandboxTemplateId, setSandboxTemplateId] = useState<string>(initialState.duelTemplates[0]?.id ?? '');
  const [useCustomSandbox, setUseCustomSandbox] = useState(false);
  const [customTitle, setCustomTitle] = useState('');
  const [customPrompt, setCustomPrompt] = useState('');
  const [customOptA, setCustomOptA] = useState('');
  const [customOptB, setCustomOptB] = useState('');
  const [sandboxTimePressure, setSandboxTimePressure] = useState(false);
  const [sandboxTrace, setSandboxTrace] = useState<FiveStageThoughtTrace | null>(
    initialState.revealedDuelHistory[0]?.thoughtTrace ?? null,
  );

  // Blind Duel Arena state
  const [activeDuel, setActiveDuel] = useState<NeuroWorkspaceData['activeSealedDuels'][number] | null>(
    initialState.activeSealedDuels[0] ?? null,
  );
  const duelStartRef = useRef<number | null>(null);
  const [duelChoice, setDuelChoice] = useState<'A' | 'B' | null>(null);
  const [duelSwitches, setDuelSwitches] = useState(0);
  const [duelConfidence, setDuelConfidence] = useState(82);
  const [duelRationale, setDuelRationale] = useState('');
  const [latestReveal, setLatestReveal] = useState<NeuroWorkspaceData['revealedDuelHistory'][number] | null>(
    null,
  );
  const [customDuelMode, setCustomDuelMode] = useState(false);
  const [duelPromptInput, setDuelPromptInput] = useState('');
  const [duelOptAInput, setDuelOptAInput] = useState('');
  const [duelOptBInput, setDuelOptBInput] = useState('');

  // Corpus Importer state
  const [corpusTitle, setCorpusTitle] = useState('');
  const [corpusText, setCorpusText] = useState('');
  const [epTitle, setEpTitle] = useState('');
  const [epContext, setEpContext] = useState('');
  const [epAction, setEpAction] = useState('');
  const [epRejected, setEpRejected] = useState('');
  const [epRationale, setEpRationale] = useState('');

  const currentQueue =
    state.paradigmQueues.find((q) => q.paradigm === selectedParadigm) ?? state.paradigmQueues[0]!;
  const currentStimulus = currentQueue.nextStimulus;
  const currentStimulusId = currentStimulus?.id ?? null;
  const activeDuelId = activeDuel?.id ?? null;

  useEffect(() => {
    stimStartRef.current = performance.now();
  }, [currentStimulusId, selectedParadigm, mode, activeTab]);

  useEffect(() => {
    if (activeDuelId) {
      duelStartRef.current = performance.now();
    }
  }, [activeDuelId]);

  function resetCalibrationSelection() {
    setCalChoice(null);
    setCalSwitches(0);
    setCalConfidence(80);
  }

  function handleSelectCalOption(key: 'A' | 'B') {
    if (calChoice !== null && calChoice !== key) {
      setCalSwitches((n) => n + 1);
    }
    setCalChoice(key);
  }

  async function submitCalibration() {
    if (!currentStimulus || !calChoice) return;
    const now = performance.now();
    const rtMs = Math.max(120, Math.round(now - (stimStartRef.current ?? now - 1500)));
    setBusy(true);
    try {
      const res = await apiJson<{
        rewardOutcome: number | null;
        reversalFeedbackZh: string | null;
        state: NeuroWorkspaceData;
      }>('/api/neuro/calibrate', 'POST', {
        stimulusId: currentStimulus.id,
        chosenKey: calChoice,
        presentationMode: mode,
        rtMs,
        optionSwitches: calSwitches,
        confidence: calConfidence / 100,
      });
      setState(res.state);
      setLastReversalFeedback(res.reversalFeedbackZh);
      resetCalibrationSelection();
      stimStartRef.current = performance.now();
      toast(`试次已入库（反应时 ${rtMs} ms · 后验分布已实时收敛）`);
    } catch (err) {
      toast(err instanceof Error ? err.message : '提交失败', 'error');
    } finally {
      setBusy(false);
    }
  }

  async function handleClearSeed(resetMode: 'seed_only' | 'all_neuro') {
    const msg =
      resetMode === 'seed_only'
        ? '清除预置的虚构演示样本，保留你本人录入的数据并进入纯个人测定状态？'
        : '清空全部神经认知校准试次与擂台记录，从零先验重新测定？';
    if (!window.confirm(msg)) return;
    setBusy(true);
    try {
      const fresh = await apiJson<NeuroWorkspaceData>('/api/neuro/state', 'DELETE', { mode: resetMode });
      setState(fresh);
      setLatestReveal(null);
      setActiveDuel(fresh.activeSealedDuels[0] ?? null);
      resetCalibrationSelection();
      stimStartRef.current = performance.now();
      toast(resetMode === 'seed_only' ? '已清除演示样本，当前全部指标仅反映你本人数据' : '已重置为纯先验零基状态');
    } catch (err) {
      toast(err instanceof Error ? err.message : '重置失败', 'error');
    } finally {
      setBusy(false);
    }
  }

  async function runSandboxSimulation(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      const payload = useCustomSandbox
        ? {
            title: customTitle || undefined,
            prompt: customPrompt,
            optionA: customOptA,
            optionB: customOptB,
            timePressure: sandboxTimePressure,
          }
        : { templateId: sandboxTemplateId, timePressure: sandboxTimePressure };
      const res = await apiJson<{ trace: FiveStageThoughtTrace }>('/api/neuro/sandbox', 'POST', payload);
      setSandboxTrace(res.trace);
      toast('五阶仿生脑回路推演完成');
    } catch (err) {
      toast(err instanceof Error ? err.message : '推演失败', 'error');
    } finally {
      setBusy(false);
    }
  }

  async function startSealedDuel(payload: Record<string, unknown>) {
    setBusy(true);
    setLatestReveal(null);
    try {
      const res = await apiJson<{ duel: NeuroWorkspaceData['activeSealedDuels'][number] }>(
        '/api/neuro/duel',
        'POST',
        payload,
      );
      setActiveDuel(res.duel);
      setDuelChoice(null);
      setDuelSwitches(0);
      setDuelConfidence(82);
      setDuelRationale('');
      toast('数字孪生与路人 AI 预测已生成并完成 SHA-256 加密封存');
    } catch (err) {
      toast(err instanceof Error ? err.message : '无法开启盲测对决', 'error');
    } finally {
      setBusy(false);
    }
  }

  async function submitDuelAnswer(e: React.FormEvent) {
    e.preventDefault();
    if (!activeDuel || !duelChoice) return;
    const now = performance.now();
    const rtMs = Math.max(150, Math.round(now - (duelStartRef.current ?? now - 2000)));
    setBusy(true);
    try {
      const res = await apiJson<{
        sealVerified: boolean;
        twinHit: boolean;
        baseHit: boolean;
        idiosyncraticWin: boolean;
        revealed: NeuroWorkspaceData['revealedDuelHistory'][number];
        state: NeuroWorkspaceData;
      }>(`/api/neuro/duel/${activeDuel.id}/answer`, 'POST', {
        chosenKey: duelChoice,
        rtMs,
        optionSwitches: duelSwitches,
        confidence: duelConfidence / 100,
        rationale: duelRationale,
      });
      setState(res.state);
      setLatestReveal(res.revealed);
      setActiveDuel(null);
      toast(
        res.idiosyncraticWin
          ? '特异命中！路人 AI 猜错，你的数字孪生精准押中你！'
          : res.twinHit
            ? '数字孪生预测命中！封存哈希校验通过'
            : '孪生本局看走眼，已自动生成错题判例注入海马体记忆库',
      );
    } catch (err) {
      toast(err instanceof Error ? err.message : '揭晓失败', 'error');
    } finally {
      setBusy(false);
    }
  }

  async function handleFileUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    setCorpusTitle(file.name);
    setCorpusText(text.slice(0, 20000));
    toast(`已载入文件 ${file.name}（${Math.min(20000, text.length)} 字符）`);
  }

  async function submitCorpus(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      const manualEpisode =
        epTitle.trim() && epContext.trim() && epAction.trim()
          ? {
              title: epTitle.trim(),
              context: epContext.trim(),
              chosenAction: epAction.trim(),
              rejectedAlternative: epRejected.trim() || undefined,
              outcomeValence: 1,
              rationale: epRationale.trim() || epAction.trim(),
            }
          : undefined;
      const res = await apiJson<{
        createdEpisodesCount: number;
        state: NeuroWorkspaceData;
      }>('/api/neuro/corpus', 'POST', {
        title: corpusTitle.trim() || '个人真实语料导入',
        content: corpusText,
        sourceLabel: 'user_corpus',
        manualEpisode,
      });
      setState(res.state);
      setCorpusTitle('');
      setCorpusText('');
      setEpTitle('');
      setEpContext('');
      setEpAction('');
      setEpRejected('');
      setEpRationale('');
      toast(`语用向量已重算，并抽取 ${res.createdEpisodesCount} 条情景判例入库`);
    } catch (err) {
      toast(err instanceof Error ? err.message : '导入失败', 'error');
    } finally {
      setBusy(false);
    }
  }

  const { latent, twinFidelity } = state.dossier;
  const curveMetrics = state.dossier.metrics.filter((m) => m.posteriorCurve);

  return (
    <div className="stack">
      {/* Live Telemetry Ribbon */}
      <section className="neuro-ribbon">
        <div className="ribbon-cells">
          <div><span>损失厌恶 λ</span><strong>{latent.lossAversion.toFixed(2)}×</strong></div>
          <div><span>模糊厌恶 η</span><strong>{latent.ambiguityAversion >= 0 ? '+' : ''}{latent.ambiguityAversion.toFixed(2)}</strong></div>
          <div><span>控制溢价 γ_ctrl</span><strong>{latent.controllabilityPremium.toFixed(2)}</strong></div>
          <div><span>前额叶权重 ω</span><strong>{Math.round(latent.modelBasedWeight * 100)}%</strong></div>
          <div><span>DDM 审慎阈限 a</span><strong>{latent.ddmBoundary.toFixed(2)}</strong></div>
          <div><span>波动适应 α_vol</span><strong>{Math.round(latent.volatilityAdaptation * 100)}%</strong></div>
          <div><span>元认知 AUROC₂</span><strong>{latent.auroc2.toFixed(2)}</strong></div>
          <div className="highlight"><span>孪生同步率 TFS</span><strong>{twinFidelity.twinFidelityScore} 分</strong></div>
        </div>
        <div className="ribbon-actions">
          {state.hasSeedData ? (
            <button type="button" className="button quiet" disabled={busy} onClick={() => void handleClearSeed('seed_only')}>
              <RotateCcw size={14} /> 清除演示样本·切纯个人测定
            </button>
          ) : (
            <button type="button" className="button quiet" disabled={busy} onClick={() => void handleClearSeed('all_neuro')}>
              <RotateCcw size={14} /> 重置校准库
            </button>
          )}
          <a className="button primary" href="/api/neuro/report?format=markdown" download>
            <Download size={14} /> 导出 18 项专业表型报告 (.md)
          </a>
        </div>
      </section>

      {/* 4-Stage Laboratory Mode Switcher */}
      <div className="lab-tabs" role="tablist" aria-label="神经认知数字孪生实验模块">
        <button type="button" role="tab" aria-selected={activeTab === 'calibrate'} className={`lab-tab${activeTab === 'calibrate' ? ' active' : ''}`} onClick={() => { setActiveTab('calibrate'); resetCalibrationSelection(); }}>
          <strong>1. 自适应认知校准舱</strong>
          <span>贝叶斯 ADO 博弈 · 毫秒级 RT/VTE</span>
        </button>
        <button type="button" role="tab" aria-selected={activeTab === 'duel'} className={`lab-tab${activeTab === 'duel' ? ' active' : ''}`} onClick={() => setActiveTab('duel')}>
          <strong>2. 三方加密盲测擂台</strong>
          <span>本尊 vs 数字孪生 vs 路人 AI</span>
        </button>
        <button type="button" role="tab" aria-selected={activeTab === 'sandbox'} className={`lab-tab${activeTab === 'sandbox' ? ' active' : ''}`} onClick={() => setActiveTab('sandbox')}>
          <strong>3. 透视五阶孪生脑沙盘</strong>
          <span>海马体 + 双系统 + vmPFC + dACC</span>
        </button>
        <button type="button" role="tab" aria-selected={activeTab === 'corpus'} className={`lab-tab${activeTab === 'corpus' ? ' active' : ''}`} onClick={() => setActiveTab('corpus')}>
          <strong>4. 真实语料与判例冷启动</strong>
          <span>粘贴/上传文本 · 测算 L₄ 语用指纹</span>
        </button>
      </div>

      {/* TAB 1: ADAPTIVE BAYESIAN CALIBRATION POD */}
      {activeTab === 'calibrate' ? (
        <div className="lab-bench">
          <div className="stack">
            <div className="paradigm-strip">
              {(Object.keys(PARADIGM_META) as ParadigmId[]).map((pid) => {
                const q = state.paradigmQueues.find((item) => item.paradigm === pid)!;
                const meta = PARADIGM_META[pid];
                return (
                  <button
                    type="button"
                    key={pid}
                    className={`paradigm-card${selectedParadigm === pid ? ' active' : ''}`}
                    onClick={() => {
                      setSelectedParadigm(pid);
                      setLastReversalFeedback(null);
                      resetCalibrationSelection();
                    }}
                  >
                    <div className="paradigm-top">
                      <code>{meta.targetSymbols}</code>
                      <span>{q.completedCount}/{q.totalCount}</span>
                    </div>
                    <strong>{meta.title}</strong>
                    <small>{meta.subtitle}</small>
                  </button>
                );
              })}
            </div>

            <article className="panel stimulus-stage">
              <div className="stage-toolbar">
                <div className="mode-toggle" role="group" aria-label="实验呈现模式切换">
                  <button
                    type="button"
                    className={mode === 'narrative' ? 'active' : ''}
                    onClick={() => setMode('narrative')}
                  >
                    高张力真实研创抉择
                  </button>
                  <button
                    type="button"
                    className={mode === 'laboratory' ? 'active' : ''}
                    onClick={() => setMode('laboratory')}
                  >
                    经典神经科学实验室范式
                  </button>
                </div>
                {currentStimulus ? (
                  <code className="eig-chip">
                    ADO 期望信息增益 EIG = {currentQueue.expectedInfoGainBits.toFixed(3)} bits
                  </code>
                ) : null}
              </div>

              {lastReversalFeedback && selectedParadigm === 'reversal_volatility' ? (
                <div className="pe-feedback-banner" role="status">{lastReversalFeedback}</div>
              ) : null}

              {currentStimulus ? (
                <div className="stack">
                  <div>
                    <span className="eyebrow">
                      {currentStimulus.timeLimitSec ? `限时高压试次（建议 ${currentStimulus.timeLimitSec}s 内拍板） · ` : ''}
                      毫秒级计时与 VTE 犹豫追踪已就绪
                    </span>
                    <h2>{mode === 'narrative' ? currentStimulus.narrative.title : currentStimulus.laboratory.title}</h2>
                    <p className="stim-context">
                      {mode === 'narrative' ? currentStimulus.narrative.context : currentStimulus.laboratory.context}
                    </p>
                    <p className="stim-prompt">
                      <strong>{mode === 'narrative' ? currentStimulus.narrative.prompt : currentStimulus.laboratory.prompt}</strong>
                    </p>
                  </div>

                  <div className="stim-options">
                    {currentStimulus.options.map((opt) => (
                      <button
                        type="button"
                        key={opt.key}
                        className={`stim-option-btn${calChoice === opt.key ? ' selected' : ''}`}
                        onClick={() => handleSelectCalOption(opt.key)}
                      >
                        <span className="opt-key">{opt.key}</span>
                        <span>{mode === 'narrative' ? opt.labelNarrative : opt.labelLaboratory}</span>
                      </button>
                    ))}
                  </div>

                  <div className="metacog-bar">
                    <label htmlFor="cal-conf-slider">
                      <span>二阶元认知把握度（用于拟合 AUROC₂ 与校准偏差 δ_conf）</span>
                      <strong>{calConfidence}%</strong>
                    </label>
                    <input
                      id="cal-conf-slider"
                      type="range"
                      min={50}
                      max={100}
                      step={5}
                      value={calConfidence}
                      onChange={(e) => setCalConfidence(Number(e.target.value))}
                    />
                  </div>

                  <div className="stage-footer">
                    <small className="muted">
                      当前往返犹豫切换 VTE：{calSwitches} 次 · 选定选项后点击右侧锁定
                    </small>
                    <button
                      type="button"
                      className="button primary"
                      disabled={!calChoice || busy}
                      onClick={() => void submitCalibration()}
                    >
                      {busy ? '解算贝叶斯后验中…' : '锁定选择并更新脑表型后验'}
                    </button>
                  </div>
                </div>
              ) : (
                <div className="empty-state">
                  当前范式（{PARADIGM_META[selectedParadigm].title}）全部校准刺激已完成！可切换上方其他范式舱，或直接进入「三方加密盲测擂台」检验你的数字孪生。
                </div>
              )}
            </article>
          </div>

          {/* Right Oscilloscope: Live Posterior Curves + Pentagon */}
          <aside className="panel oscilloscope-panel">
            <div className="section-heading">
              <div>
                <p className="eyebrow">实时贝叶斯后验密度示波器</p>
                <h3>参数收敛轨迹（累计 {state.dossier.totalCalibrationTrials} 试次）</h3>
              </div>
            </div>
            <CognitiveRadarPentagon latent={latent} />
            <div className="osc-list">
              {curveMetrics.map((m) => (
                <div className="osc-item" key={m.id}>
                  <div className="osc-head">
                    <span><code>{m.symbol}</code> {m.nameZh}</span>
                    <strong>{m.displayValue} <small>[{m.ci95[0]}, {m.ci95[1]}]</small></strong>
                  </div>
                  {m.posteriorCurve ? (
                    <PosteriorSparkline
                      curve={m.posteriorCurve}
                      mean={m.value}
                      ci95={m.ci95}
                      scaleMin={m.scaleMin}
                      scaleMax={m.scaleMax}
                      height={38}
                    />
                  ) : null}
                </div>
              ))}
            </div>
          </aside>
        </div>
      ) : null}

      {/* TAB 2: 3-WAY CRYPTOGRAPHIC BLIND DUEL ARENA */}
      {activeTab === 'duel' ? (
        <div className="stack">
          {!activeDuel ? (
            <div className="two-column">
              <section className="panel stack">
                <div>
                  <p className="eyebrow">SHA-256 先封存后开牌 · 杜绝巴纳姆效应事后自嗨</p>
                  <h2>挑一道高分歧两难，开启「本尊 vs 数字孪生 vs 路人 AI」盲测对决</h2>
                  <p>系统将在后台同时封存「你的仿生数字孪生」与「无个人表型的默认理性 AI」的预测结果与预判反应时，等你本人真实作答后当场三方亮牌。</p>
                </div>
                <div className="stack">
                  {state.duelTemplates.map((tpl) => (
                    <article className="duel-tpl-card" key={tpl.id}>
                      <div>
                        <span className="node-tag">{tpl.category}</span>
                        <h3>{tpl.title}</h3>
                        <p>{tpl.prompt}</p>
                      </div>
                      <button
                        type="button"
                        className="button primary"
                        disabled={busy}
                        onClick={() => void startSealedDuel({ templateId: tpl.id })}
                      >
                        <Lock size={14} /> 封存双模型预测并应战
                      </button>
                    </article>
                  ))}
                </div>
              </section>

              <section className="panel stack">
                <div>
                  <p className="eyebrow">拿你今天真实的纠结考考它</p>
                  <h3>输入你自己的真实待决两难开启盲测</h3>
                </div>
                <div className="form-card" style={{ padding: 0, border: 0 }}>
                  <label>
                    真实情境描述
                    <textarea
                      value={duelPromptInput}
                      onChange={(e) => setDuelPromptInput(e.target.value)}
                      placeholder="例如：手头有一个能立刻发版的 80 分方案，和一条需要再烧 3 天算力但可能做出代差的未验证新架构，今晚怎么拍板？"
                    />
                  </label>
                  <label>
                    选项 A
                    <input
                      value={duelOptAInput}
                      onChange={(e) => setDuelOptAInput(e.target.value)}
                      placeholder="例如：再投 3 天算力冲刺未验证新架构"
                    />
                  </label>
                  <label>
                    选项 B
                    <input
                      value={duelOptBInput}
                      onChange={(e) => setDuelOptBInput(e.target.value)}
                      placeholder="例如：先锁定可审计的 80 分方案落地回收真实反馈"
                    />
                  </label>
                  <button
                    type="button"
                    className="button primary"
                    disabled={busy || !duelPromptInput.trim() || !duelOptAInput.trim() || !duelOptBInput.trim()}
                    onClick={() => {
                      setCustomDuelMode(!customDuelMode);
                      void startSealedDuel({
                        prompt: duelPromptInput,
                        optionA: duelOptAInput,
                        optionB: duelOptBInput,
                      });
                    }}
                  >
                    <Lock size={14} /> 封存我的真实两难并开始盲答
                  </button>
                </div>
              </section>
            </div>
          ) : (
            <article className="panel stack">
              <div className="seal-lock-box">
                <ShieldCheck size={18} />
                <div>
                  <strong>双模型预测已物理隔离封存（作答前前端零泄露）</strong>
                  <code>SHA-256 Seal: {activeDuel.sealHash} · Sealed at {activeDuel.sealedAt}</code>
                </div>
              </div>
              <h2>{activeDuel.title}</h2>
              <p className="stim-prompt">{activeDuel.prompt}</p>
              <form className="stack" onSubmit={submitDuelAnswer}>
                <div className="stim-options">
                  {activeDuel.options.map((opt) => (
                    <button
                      type="button"
                      key={opt.key}
                      className={`stim-option-btn${duelChoice === opt.key ? ' selected' : ''}`}
                      onClick={() => {
                        if (duelChoice !== null && duelChoice !== opt.key) setDuelSwitches((n) => n + 1);
                        setDuelChoice(opt.key);
                      }}
                    >
                      <span className="opt-key">{opt.key}</span>
                      <span>{opt.label}</span>
                    </button>
                  ))}
                </div>
                <div className="metacog-bar">
                  <label htmlFor="duel-conf">
                    <span>你的真实主观把握度</span>
                    <strong>{duelConfidence}%</strong>
                  </label>
                  <input
                    id="duel-conf"
                    type="range"
                    min={50}
                    max={100}
                    step={5}
                    value={duelConfidence}
                    onChange={(e) => setDuelConfidence(Number(e.target.value))}
                  />
                </div>
                <label>
                  一句话写下你的真实考量（选填，若孪生猜错将直接作为纠偏判例刻入海马体）
                  <input
                    value={duelRationale}
                    onChange={(e) => setDuelRationale(e.target.value)}
                    placeholder="例如：未确认计费上限的自动化绝对不碰"
                  />
                </label>
                <div className="form-row">
                  <button type="submit" className="button primary" disabled={!duelChoice || busy}>
                    {busy ? '核验哈希并开牌中…' : '提交我的真实选择 · 当场三方开牌！'}
                  </button>
                  <button type="button" className="button quiet" onClick={() => setActiveDuel(null)}>
                    换一道题
                  </button>
                </div>
              </form>
            </article>
          )}

          {latestReveal ? (
            <section className="panel stack reveal-showcase">
              <div className="section-heading">
                <div>
                  <p className="eyebrow">SHA-256 哈希重验一致 · 三方同题开牌结果</p>
                  <h2>{latestReveal.title}</h2>
                </div>
                <code className="eig-chip">Seal: {latestReveal.sealHash.slice(0, 16)}… 已验证</code>
              </div>
              <div className="three-way-cards">
                <div className="arena-card human">
                  <span>本尊真实拍板</span>
                  <strong>选项 {latestReveal.humanChosenKey}</strong>
                  <p>{latestReveal.options.find((o) => o.key === latestReveal.humanChosenKey)?.label}</p>
                  <small>实测耗时 {((latestReveal.humanRtMs ?? 0) / 1000).toFixed(2)}s · 把握 {Math.round((latestReveal.humanConfidence ?? 0.8) * 100)}%</small>
                </div>
                <div className={`arena-card twin ${latestReveal.twinChosenKey === latestReveal.humanChosenKey ? 'win' : 'miss'}`}>
                  <span>你的五阶仿生数字孪生</span>
                  <strong>
                    选项 {latestReveal.twinChosenKey}{' '}
                    {latestReveal.twinChosenKey === latestReveal.humanChosenKey ? '（命中！）' : '（未命中·已纠偏）'}
                  </strong>
                  <p>{latestReveal.options.find((o) => o.key === latestReveal.twinChosenKey)?.label}</p>
                  <small>
                    孪生把握 {Math.round(latestReveal.twinConfidence * 100)}% · 预判你耗时 {(latestReveal.predictedRtMs / 1000).toFixed(1)}s
                  </small>
                </div>
                <div className={`arena-card base ${latestReveal.baseChosenKey === latestReveal.humanChosenKey ? 'win' : 'miss'}`}>
                  <span>路人默认理性 AI（无个人表型）</span>
                  <strong>
                    选项 {latestReveal.baseChosenKey}{' '}
                    {latestReveal.baseChosenKey === latestReveal.humanChosenKey ? '（碰巧一致）' : '（误判你！）'}
                  </strong>
                  <p>{latestReveal.options.find((o) => o.key === latestReveal.baseChosenKey)?.label}</p>
                  <small>按教科书线性期望值估算（把握 {Math.round(latestReveal.baseConfidence * 100)}%）</small>
                </div>
              </div>
              <FiveStageCircuitView trace={latestReveal.thoughtTrace} />
            </section>
          ) : null}

          {state.revealedDuelHistory.length ? (
            <section className="panel stack">
              <h3>历史密封对决战绩（共 {state.revealedDuelHistory.length} 局）</h3>
              <div className="history-table-wrap">
                <table className="neuro-table">
                  <thead>
                    <tr>
                      <th>情境</th>
                      <th>本尊选择</th>
                      <th>数字孪生</th>
                      <th>路人理性 AI</th>
                      <th>预判耗时 vs 实测</th>
                      <th>来源</th>
                    </tr>
                  </thead>
                  <tbody>
                    {state.revealedDuelHistory.map((row) => (
                      <tr key={row.id}>
                        <td><strong>{row.title}</strong></td>
                        <td><code>选项 {row.humanChosenKey}</code></td>
                        <td className={row.twinChosenKey === row.humanChosenKey ? 'hit-cell' : 'miss-cell'}>
                          选项 {row.twinChosenKey} ({Math.round(row.twinConfidence * 100)}%)
                        </td>
                        <td className={row.baseChosenKey === row.humanChosenKey ? 'hit-cell' : 'miss-cell'}>
                          选项 {row.baseChosenKey}
                        </td>
                        <td>{(row.predictedRtMs / 1000).toFixed(1)}s / {((row.humanRtMs ?? 0) / 1000).toFixed(1)}s</td>
                        <td>{row.provenance === 'seed' ? '演示基线' : '真人实测'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          ) : null}
        </div>
      ) : null}

      {/* TAB 3: 5-STAGE BRAIN CIRCUIT SANDBOX */}
      {activeTab === 'sandbox' ? (
        <div className="stack">
          <form className="panel stack" onSubmit={runSandboxSimulation}>
            <div className="section-heading">
              <div>
                <p className="eyebrow">白盒透视你的数字孪生脑回路</p>
                <h2>五阶仿生思维推演沙盘</h2>
              </div>
              <div className="mode-toggle">
                <button type="button" className={!useCustomSandbox ? 'active' : ''} onClick={() => setUseCustomSandbox(false)}>预设高冲突情境</button>
                <button type="button" className={useCustomSandbox ? 'active' : ''} onClick={() => setUseCustomSandbox(true)}>自定义任意问题</button>
              </div>
            </div>

            {!useCustomSandbox ? (
              <label>
                选择测试情境
                <select value={sandboxTemplateId} onChange={(e) => setSandboxTemplateId(e.target.value)}>
                  {state.duelTemplates.map((tpl) => (
                    <option key={tpl.id} value={tpl.id}>{tpl.title}（{tpl.category}）</option>
                  ))}
                </select>
              </label>
            ) : (
              <div className="two-column">
                <label>
                  情境标题
                  <input value={customTitle} onChange={(e) => setCustomTitle(e.target.value)} placeholder="例如：核心重构 vs 快速交付" />
                  情境详细描述
                  <textarea value={customPrompt} onChange={(e) => setCustomPrompt(e.target.value)} required placeholder="输入你正在权衡的真实两难背景…" />
                </label>
                <div className="stack">
                  <label>
                    方案 A
                    <input value={customOptA} onChange={(e) => setCustomOptA(e.target.value)} required placeholder="描述方案 A…" />
                  </label>
                  <label>
                    方案 B
                    <input value={customOptB} onChange={(e) => setCustomOptB(e.target.value)} required placeholder="描述方案 B…" />
                  </label>
                </div>
              </div>
            )}

            <div className="form-row">
              <label className="checkbox-inline">
                <input type="checkbox" checked={sandboxTimePressure} onChange={(e) => setSandboxTimePressure(e.target.checked)} />
                <span>模拟急性时间高压（抑制 dlPFC 模型基权重 ω 35%，观察直觉快通道是否夺权！）</span>
              </label>
              <button type="submit" className="button primary" disabled={busy}>
                <Sparkles size={14} /> {busy ? '推演中…' : '运行五阶仿生思维推演'}
              </button>
            </div>
          </form>

          {sandboxTrace ? <FiveStageCircuitView trace={sandboxTrace} /> : null}
        </div>
      ) : null}

      {/* TAB 4: PERSONAL CORPUS & HIPPOCAMPAL CASE IMPORTER */}
      {activeTab === 'corpus' ? (
        <div className="two-column">
          <form className="panel stack" onSubmit={submitCorpus}>
            <div>
              <p className="eyebrow">本地实测心理语言学 L₄ 向量 + 自动抽取判例</p>
              <h2>导入你的真实表达语料与历史拍板</h2>
              <p>粘贴或上传你平时写的真实指令、评审意见、工作消息或规则文档（仅存本机 SQLite，不外发第三方）。系统立即解算结论前置度 CFI、语用直接度 PDI、信息压缩度 ID、认识论限定词密度 EHD。</p>
            </div>
            <div className="form-row">
              <label style={{ flex: 1 }}>
                语料标题
                <input value={corpusTitle} onChange={(e) => setCorpusTitle(e.target.value)} placeholder="例如：我给 Agent 写的任务指令与红线" />
              </label>
              <label className="button quiet file-upload-btn">
                <Upload size={14} /> 读取本地 .txt/.md 文件
                <input type="file" accept=".txt,.md,.json,.jsonl" hidden onChange={(e) => void handleFileUpload(e)} />
              </label>
            </div>
            <label>
              真实个人文本内容（至少一句话）
              <textarea
                required
                minLength={6}
                value={corpusText}
                onChange={(e) => setCorpusText(e.target.value)}
                placeholder="直接粘贴你自己平时真实发出去的话、改稿批注或个人硬规矩…"
              />
            </label>

            <details className="manual-ep-box">
              <summary>可选：同时手工录入一条高权重「海马体情景判例」（Somatic Marker）</summary>
              <div className="stack" style={{ marginTop: 12 }}>
                <input value={epTitle} onChange={(e) => setEpTitle(e.target.value)} placeholder="判例简称（如：拒绝未报价调用收费生图接口）" />
                <input value={epContext} onChange={(e) => setEpContext(e.target.value)} placeholder="当时面对什么具体情境？" />
                <input value={epAction} onChange={(e) => setEpAction(e.target.value)} placeholder="你实际拍板做了什么选择？" />
                <input value={epRejected} onChange={(e) => setEpRejected(e.target.value)} placeholder="你明确否决了哪个备选方案？（选填）" />
                <input value={epRationale} onChange={(e) => setEpRationale(e.target.value)} placeholder="核心原因是什么？" />
              </div>
            </details>

            <button type="submit" className="button primary" disabled={busy || corpusText.trim().length < 6}>
              {busy ? '解析语用指纹中…' : '解析 L₄ 心理语言学向量并写入海马体库'}
            </button>
          </form>

          <section className="panel stack">
            <div>
              <p className="eyebrow">当前海马体情景判例库（共 {state.episodicCases.length} 条活跃记忆）</p>
              <h3>真实判例与错题记忆（驱动回路 I 模式补全）</h3>
            </div>
            <div className="osc-list">
              {state.episodicCases.map((ep) => (
                <article className="ep-card" key={ep.id}>
                  <div className="osc-head">
                    <strong>{ep.title}</strong>
                    <code>{ep.sourceType === 'duel_correction' ? '盲测错题纠偏' : ep.sourceType === 'seed' ? '演示基线' : '真实判例'}</code>
                  </div>
                  <p>{ep.chosenAction}</p>
                  <small className="muted">{ep.rationale}</small>
                </article>
              ))}
            </div>
          </section>
        </div>
      ) : null}
    </div>
  );
}
