'use client';

export default function WorkspaceError({ reset }: { reset: () => void }) {
  return <main className="page-content stack">
    <h1>工作区暂时无法打开</h1>
    <p>请确认本机 SQLite 数据库已初始化后重试。</p>
    <div><button className="button primary" type="button" onClick={reset}>重试</button></div>
  </main>;
}
