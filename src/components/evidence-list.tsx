import { StatusBadge } from './status-badge';

export interface EvidenceEntry {
  id: string;
  quote: string;
  sourceType: string;
  kind: string;
  sensitivity: string;
  polarity?: string;
  note?: string | null;
  createdAt?: Date | string;
}

export function EvidenceList({ items, empty = '尚无关联证据。' }: { items: EvidenceEntry[]; empty?: string }) {
  if (!items.length) return <p className="empty-inline">{empty}</p>;
  return <ul className="evidence-list">
    {items.map((item) => <li key={`${item.id}-${item.polarity ?? ''}`}>
      <blockquote>{item.quote}</blockquote>
      {item.note && <p className="evidence-note">{item.note}</p>}
      <div className="evidence-meta"><span>{item.createdAt ? new Date(item.createdAt).toLocaleDateString('zh-CN') : ''}</span><StatusBadge value={item.sourceType} /><StatusBadge value={item.kind} /><StatusBadge value={item.sensitivity} />{item.polarity && <StatusBadge value={item.polarity} />}</div>
    </li>)}
  </ul>;
}
