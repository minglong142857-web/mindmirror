'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Activity, Brain, ChevronDown, ClipboardCheck, Cpu, FileSearch, FlaskConical, LayoutDashboard, ListChecks, MessageSquareText, Microscope } from 'lucide-react';
import { ToastProvider } from './toast';

const navigation = [
  { href: '/', label: '今日', icon: LayoutDashboard },
  { href: '/twin-lab', label: '仿生孪生舱', icon: FlaskConical },
  { href: '/phenotype', label: '脑表型图谱', icon: Cpu },
  { href: '/interview', label: '访谈', icon: MessageSquareText },
  { href: '/cognition', label: '认知档案', icon: Brain },
  { href: '/decisions', label: '盲测实验', icon: Microscope },
  { href: '/shadow', label: '影子任务', icon: ClipboardCheck },
  { href: '/memory', label: '记忆审计', icon: FileSearch },
  { href: '/metrics', label: '研究指标', icon: Activity },
];

export function AppShell({ children, provider }: { children: React.ReactNode; provider: string }) {
  const pathname = usePathname();
  const providerLabel = provider.includes('mock') ? 'Mock · 本机演示' : provider;
  const current = navigation.find((item) => item.href === pathname)?.label ?? '今日';
  const compactItems = navigation.slice(0, 4);
  const moreItems = navigation.slice(4);
  return <ToastProvider><div className="app-frame">
    <aside className="sidebar">
      <Link className="brand" href="/" aria-label="MindMirror 今日">
        <span className="brand-mark"><Brain size={21} aria-hidden="true" /></span>
        <span><strong>MindMirror</strong><small>认知研究工作台</small></span>
      </Link>
      <div className="side-label">工作区</div>
      <nav className="primary-nav" aria-label="主导航">
        {navigation.map(({ href, label, icon: Icon }) => <Link className={`nav-link${pathname === href ? ' active' : ''}`} href={href} key={href} aria-current={pathname === href ? 'page' : undefined}><Icon size={18} aria-hidden="true" /><span>{label}</span>{pathname === href && <span className="nav-indicator" />}</Link>)}
      </nav>
      <div className="sidebar-foot"><span className="status-dot" /><span>{providerLabel}</span><small>提供方状态</small></div>
    </aside>
    <div className="main-column">
      <header className="topbar"><div className="mobile-brand"><span className="brand-mark"><Brain size={18} /></span><strong>MindMirror</strong></div><div className="topbar-current"><span>工作区</span><ChevronDown size={14} aria-hidden="true" /><strong>{current}</strong></div><div className="provider-chip"><span className="status-dot" />{providerLabel}</div></header>
      <main className="page-content">{children}</main>
    </div>
    <nav className="mobile-nav" aria-label="移动端主导航">
      {compactItems.map(({ href, label, icon: Icon }) => <Link className={pathname === href ? 'active' : ''} href={href} key={href} aria-current={pathname === href ? 'page' : undefined}><Icon size={18} aria-hidden="true" /><span>{label}</span></Link>)}
      <details className="mobile-more"><summary aria-label="更多页面"><ListChecks size={18} /><span>更多</span></summary><div className="mobile-more-menu">{moreItems.map(({ href, label, icon: Icon }) => <Link href={href} key={href}><Icon size={17} aria-hidden="true" />{label}</Link>)}</div></details>
    </nav>
  </div></ToastProvider>;
}
