'use client';

import { useState } from 'react';
import { Download } from 'lucide-react';
import Link from 'next/link';
import { useToast } from './toast';
import { StatusBadge } from './status-badge';

type Scenario = { id: string; title: string; prompt: string; options: string[] };
type Evidence = { id: string; quote: string; sensitivity: string; kind: string; sourceType: string; createdAt?: Date | string; expiresAt?: Date | string | null };
type CognitiveItem = { id: string; title: string; description: string; category: string; scope: string; status: string; confidence: number; evidence: { polarity: string; evidence: Evidence }[] };
type ShadowTask = { id: string; title: string; prompt: string; draft: string | null; finalText: string | null; feedback: string | null; selfRating: number | null; status: string };

async function request(url: string, method = 'GET', data?: unknown) {
  const response = await fetch(url, { method, headers: data ? { 'Content-Type': 'application/json' } : undefined, body: data ? JSON.stringify(data) : undefined });
  if (!response.ok) throw new Error((await response.json()).error ?? '请求失败');
  return response.json();
}

function Action({ label, onClick, tone = 'quiet', disabled }: { label: string; onClick: () => void; tone?: 'quiet' | 'primary' | 'danger'; disabled?: boolean }) {
  return <button className={`button ${tone}`} type="button" disabled={disabled} onClick={onClick}>{label}</button>;
}

export function InterviewForm() {
  const [text, setText] = useState(''); const [sensitivity, setSensitivity] = useState('low'); const [result, setResult] = useState<string | null>(null); const [busy, setBusy] = useState(false); const toast = useToast();
  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    try {
      const data = await request('/api/interview', 'POST', { text, context: { sensitivity, scope: 'general' } });
      if (data.localOnly) setResult('已在本机保存高敏证据。');
      else {
        const hypothesis = data.hypothesis
          ? `新增待验证假设：${data.hypothesis.title}（置信度 ${Math.round(data.hypothesis.confidence * 100)}%）。`
          : '证据已保存，本次没有新增假设。';
        setResult(data.bestProbe ? `${hypothesis} 下一步验证：${data.bestProbe}` : hypothesis);
      }
      setText('');
      toast('访谈证据已保存');
    } catch (error) {
      toast(error instanceof Error ? error.message : '提交失败', 'error');
    } finally { setBusy(false); }
  }
  return <form className="form-card" onSubmit={submit}><label htmlFor="interview-text">记录一段事实、选择或反思</label><textarea id="interview-text" required minLength={1} value={text} onChange={(event) => setText(event.target.value)} placeholder="例如：上次需求临近截止时，我先和团队确认了影响范围，再决定拆分交付。"/><div className="form-row"><label className="select-label">敏感级别<select value={sensitivity} onChange={(event) => setSensitivity(event.target.value)}><option value="low">普通</option><option value="medium">中</option><option value="high">高（默认仅本机）</option></select></label><button className="button primary" disabled={busy}>{busy ? '保存中…' : '保存并分析'}</button></div>{result && <p className="inline-result" role="status">{result}</p>}<p className="privacy-note">高敏内容默认只写入本地数据库，不会传给模型。</p></form>;
}

export function DecisionLab({ scenarios }: { scenarios: Scenario[] }) {
  const [scenario, setScenario] = useState<Scenario | null>(null); const [answer, setAnswer] = useState<{ prediction: { choice: string; reason: string; confidence: number; abstained?: boolean; abstainReason?: string | null }; evaluation: { choiceCorrect: boolean; reasonScore: number } } | null>(null); const [choice, setChoice] = useState(''); const [reason, setReason] = useState(''); const [busy, setBusy] = useState(false); const toast = useToast();
  async function prepare(item: Scenario) { setBusy(true); setAnswer(null); setChoice(''); setReason(''); try { await request('/api/decisions', 'POST', { scenarioId: item.id }); setScenario(item); toast('预测已封存，可以作答'); } catch (error) { toast(error instanceof Error ? error.message : '无法开始盲测', 'error'); } finally { setBusy(false); } }
  async function respond(event: React.FormEvent) { event.preventDefault(); if (!scenario) return; setBusy(true); try { setAnswer(await request(`/api/decisions/${scenario.id}/answer`, 'POST', { choice, reason })); } catch (error) { toast(error instanceof Error ? error.message : '提交失败'); } finally { setBusy(false); } }
  return <section className="stack"><div className="section-heading"><div><p className="eyebrow">预测必须先保存</p><h2>盲测决策</h2></div></div>{!scenario ? <div className="scenario-grid">{scenarios.length ? scenarios.map((item) => <article className="panel scenario-card" key={item.id}><span className="eyebrow">待测情境</span><h3>{item.title}</h3><p>{item.prompt}</p><Action label={busy ? '生成并封存预测…' : '开始盲测'} tone="primary" disabled={busy} onClick={() => void prepare(item)}/></article>) : <Empty text="暂无可测情境，请先添加种子数据。"/>}</div> : <article className="panel"><span className="eyebrow">预测已封存 · 作答前不可见</span><h3>{scenario.title}</h3><p>{scenario.prompt}</p>{!answer ? <form onSubmit={respond} className="stack"><fieldset className="choice-list"><legend>你当时会怎么做？</legend>{scenario.options.map((option) => <label className="choice" key={option}><input type="radio" name="decision-choice" required checked={choice === option} onChange={() => setChoice(option)}/><span>{option}</span></label>)}</fieldset><label htmlFor="decision-reason">原因（选填）</label><textarea id="decision-reason" value={reason} onChange={(event) => setReason(event.target.value)} placeholder="补充当时的考虑"/><div className="form-row"><button className="button primary" disabled={busy}>{busy ? '评估中…' : '提交答案并揭晓'}</button><Action label="暂不作答" onClick={() => setScenario(null)}/></div></form> : <div className="reveal" aria-live="polite"><p className="result-state">{answer.prediction.abstained ? '预测已弃答' : answer.evaluation.choiceCorrect ? '选择一致' : '预测未命中'}</p><dl><dt>预测选择</dt><dd>{answer.prediction.choice}</dd><dt>预测理由</dt><dd>{answer.prediction.reason}</dd><dt>预测把握</dt><dd>{Math.round(answer.prediction.confidence * 100)}%</dd>{answer.prediction.abstained && <><dt>弃答原因</dt><dd>{answer.prediction.abstainReason || '未记录原因'}</dd></>}<dt>理由相似度</dt><dd>{Math.round(answer.evaluation.reasonScore * 100)}%</dd></dl>{!answer.prediction.abstained && !answer.evaluation.choiceCorrect && <Link className="text-link" href="/memory?source=decision">查看已记录的纠错</Link>}<Action label="返回情境列表" onClick={() => { setScenario(null); setAnswer(null); }}/></div>}</article>}</section>;
}

export function CognitionActions({ item }: { item: CognitiveItem }) {
  const [editing, setEditing] = useState(false); const [title, setTitle] = useState(item.title); const [description, setDescription] = useState(item.description); const toast = useToast();
  async function action(kind: string) { const details = kind === "deny" ? window.prompt("补充纠正依据")?.trim() : undefined; if (kind === "deny" && !details) return; if (kind === "delete" && !window.confirm("删除这条认知？此操作不可撤销。")) return; try { if (kind === 'deny') await request(`/api/cognition/${item.id}`, 'PATCH', { action: 'deny', details }); else if (kind === 'expire') await request(`/api/cognition/${item.id}`, 'PATCH', { action: 'expire' }); else await request(`/api/cognition/${item.id}`, 'DELETE'); toast(kind === 'delete' ? '认知条目已删除' : '认知条目已更新'); window.location.reload(); } catch (error) { toast(error instanceof Error ? error.message : '更新失败'); } }
  async function save(event: React.FormEvent) { event.preventDefault(); try { await request(`/api/cognition/${item.id}`, 'PATCH', { title, description }); setEditing(false); window.location.reload(); } catch (error) { toast(error instanceof Error ? error.message : '保存失败'); } }
  return <div className="actions">{editing ? <form className="edit-form" onSubmit={save}><input aria-label="认知标题" value={title} onChange={(event) => setTitle(event.target.value)}/><textarea aria-label="认知描述" value={description} onChange={(event) => setDescription(event.target.value)}/><button className="button primary">保存</button><Action label="取消" onClick={() => setEditing(false)}/></form> : <><Action label="编辑" onClick={() => setEditing(true)}/><Action label="纠正 / 否认" onClick={() => void action('deny')}/><Action label="过期" onClick={() => void action('expire')}/><Action label="删除" tone="danger" onClick={() => void action('delete')}/></>}</div>;
}

export function ShadowWorkspace({ tasks }: { tasks: ShadowTask[] }) {
  const [active, setActive] = useState<ShadowTask | null>(null); const [title, setTitle] = useState(''); const [prompt, setPrompt] = useState(''); const [draft, setDraft] = useState(''); const [finalText, setFinalText] = useState(''); const [feedback, setFeedback] = useState(''); const [rating, setRating] = useState(4); const toast = useToast();
  async function create(event: React.FormEvent) { event.preventDefault(); try { const task = await request('/api/shadow', 'POST', { title, prompt, draft }); setActive(task); setFinalText(task.draft ?? ""); setFeedback(""); setRating(4); toast('影子任务已创建'); } catch (error) { toast(error instanceof Error ? error.message : '创建失败'); } }
  async function save(event: React.FormEvent) { event.preventDefault(); if (!active) return; try { await request(`/api/shadow/${active.id}`, 'PATCH', { finalText, feedback, rating }); toast('编辑结果已保存'); window.location.reload(); } catch (error) { toast(error instanceof Error ? error.message : '保存失败'); } }
  const completed = active?.status === 'completed' ? <article className="panel">
    <h3>{active.title}</h3><dl><dt>草稿</dt><dd>{active.draft || '未提供'}</dd><dt>终稿</dt><dd>{active.finalText || '未提供'}</dd><dt>反馈</dt><dd>{active.feedback || '未填写'}</dd></dl>
  </article> : null;
  return <div className="two-column"><form className="form-card stack" onSubmit={create}><h2>新建影子任务</h2><label htmlFor="shadow-title">任务名称</label><input id="shadow-title" required value={title} onChange={(event) => setTitle(event.target.value)} placeholder="例如：周报开场"/><label htmlFor="shadow-prompt">写作情境</label><textarea id="shadow-prompt" required value={prompt} onChange={(event) => setPrompt(event.target.value)} placeholder="说明对象、目的与限制"/><label htmlFor="shadow-draft">镜像草稿（可选）</label><textarea id="shadow-draft" value={draft} onChange={(event) => setDraft(event.target.value)} placeholder="粘贴初稿，比较你最终会如何修改"/><button className="button primary">开始任务</button></form><section className="stack"><h2>任务记录</h2>{tasks.map((task) => <button className="task-row" key={task.id} onClick={() => { setActive(task); setFinalText(task.finalText ?? task.draft ?? ''); }}><strong>{task.title}</strong><span>{task.status === 'completed' ? `已完成 · 自评 ${task.selfRating}/5` : '草稿'}</span></button>)}{active && active.status !== 'completed' && <form className="form-card stack" onSubmit={save}><h3>{active.title} · 完成任务</h3><p>{active.prompt}</p><label htmlFor="shadow-final">最终版本</label><textarea id="shadow-final" required value={finalText} onChange={(event) => setFinalText(event.target.value)}/><label htmlFor="shadow-feedback">编辑原因</label><textarea id="shadow-feedback" value={feedback} onChange={(event) => setFeedback(event.target.value)}/><label htmlFor="shadow-rating">自评（1–5）</label><select id="shadow-rating" value={rating} onChange={(event) => setRating(Number(event.target.value))}>{[1,2,3,4,5].map((n) => <option key={n}>{n}</option>)}</select><button className="button primary">保存完成</button></form>}{completed}{!tasks.length && !active && <Empty text="还没有影子任务。"/>}</section></div>;
}

export function MemoryAudit({ records, items, asOf, initialSource }: { records: Evidence[]; items: CognitiveItem[]; asOf: number; initialSource: string }) {
  const [view, setView] = useState<'evidence' | 'cognition'>('evidence');
  const [sensitivity, setSensitivity] = useState('');
  const [source, setSource] = useState(initialSource);
  const [kind, setKind] = useState('');
  const [status, setStatus] = useState('');
  const [counter, setCounter] = useState('');
  const [expired, setExpired] = useState('');
  const [min, setMin] = useState('');
  const [query, setQuery] = useState('');
  const toast = useToast();
  const choices = (values: string[]) => [...new Set(values)].sort();
  const isExpired = (item: Evidence) => !!item.expiresAt && new Date(item.expiresAt).getTime() <= asOf;
  const matchEvidence = (item: Evidence) => (!sensitivity || item.sensitivity === sensitivity) && (!source || item.sourceType === source) && (!expired || isExpired(item) === (expired === 'yes'));
  const matchesText = (value: string) => value.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase());
  const filtered = records.filter((item) => matchEvidence(item) && (!kind || item.kind === kind) && matchesText(item.quote));
  const cognitive = items.filter((item) => (!status || item.status === status) && item.confidence * 100 >= Number(min)
    && (!counter || item.evidence.some((link) => ['counter', 'denial'].includes(link.polarity)) === (counter === 'yes'))
    && (!(sensitivity || source || expired) || item.evidence.some((link) => matchEvidence(link.evidence))) && matchesText(`${item.title} ${item.description}`));
  async function change(item: Evidence, action: 'delete' | 'expire' | 'sensitivity') {
    const url = `/api/evidence/${item.id}`;
    try {
      if (action === 'delete') {
        if (!window.confirm('删除这条证据？关联认知会重新计算。')) return;
        await request(url, 'DELETE');
      } else if (action === 'expire') await request(url, 'PATCH', { action: 'expire' });
      else await request(url, 'PATCH', { sensitivity: 'high' });
      window.location.reload();
    } catch (error) { toast(error instanceof Error ? error.message : '更新证据失败', 'error'); }
  }
  return <section className="stack">
    <div className="filter-row">
      <label>数据类型<select value={view} onChange={(event) => { setView(event.target.value === 'cognition' ? 'cognition' : 'evidence'); setQuery(''); }}><option value="evidence">证据</option><option value="cognition">认知条目</option></select></label>
      <label>搜索<input value={query} onChange={(event) => setQuery(event.target.value)} /></label>
      <a className="button primary" href="/api/export" download="mindmirror-export.json"><Download size={15} aria-hidden="true"/>导出 JSON</a>
    </div>
    <div className="filter-row">
      <AuditSelect label="敏感级别" value={sensitivity} change={setSensitivity} options={[['low','低'], ['medium','中'], ['high','高']]} />
      <AuditSelect label="来源" value={source} change={setSource} options={choices(records.map((item) => item.sourceType)).map((value) => [value, value])} />
      <AuditSelect label="证据是否过期" value={expired} change={setExpired} options={[['yes','已过期'], ['no','未过期']]} />
      {view === 'evidence' ? <AuditSelect label="证据类型" value={kind} change={setKind} options={choices(records.map((item) => item.kind)).map((value) => [value, value])} /> : <>
        <AuditSelect label="认知状态" value={status} change={setStatus} options={[['hypothesis','待验证'],['supported','有支持'],['confirmed','多来源支持'],['disputed','存在冲突'],['rejected','已否定'],['expired','已失效']]} />
        <AuditSelect label="反证" value={counter} change={setCounter} options={[['yes','有反证'], ['no','无反证']]} />
        <label>最低置信度（%）<input type="number" min={0} max={100} value={min} onChange={(event) => setMin(event.target.value)} /></label>
      </>}
    </div>
    <div className="evidence-list">
      {view === 'evidence' ? filtered.map((item) => <article className="panel evidence-row" key={item.id}>
        <div><p>{item.quote}</p><div className="evidence-meta"><StatusBadge value={item.sourceType}/><StatusBadge value={item.kind}/><StatusBadge value={item.sensitivity}/>{isExpired(item) && <StatusBadge value="expired"/>}</div></div>
        <div className="actions">{item.sensitivity !== 'high' && <Action label="设为高敏" onClick={() => void change(item, 'sensitivity')}/>}
          {!isExpired(item) && <Action label="过期" onClick={() => void change(item, 'expire')}/>}
          <Action label="删除" tone="danger" onClick={() => void change(item, 'delete')}/>
        </div>
      </article>) : cognitive.map((item) => <article className="panel evidence-row" key={item.id}><div><Link className="text-link" href={`/cognition#${item.id}`}>{item.title}</Link><p>{item.description}</p><small>{item.scope} · {item.evidence.length} 条证据 · 置信度 {Math.round(item.confidence * 100)}%</small></div><StatusBadge value={item.status}/></article>)}
      {!(view === 'evidence' ? filtered.length : cognitive.length) && <Empty text="没有符合条件的记录。"/>}
    </div>
  </section>;
}

function AuditSelect({ label, value, change, options }: { label: string; value: string; change: (value: string) => void; options: [string, string][] }) {
  return <label>{label}<select value={value} onChange={(event) => change(event.target.value)}><option value="">全部</option>{options.map(([key, name]) => <option key={key} value={key}>{name}</option>)}</select></label>;
}

export function Empty({ text }: { text: string }) { return <div className="empty-state">{text}</div>; }
