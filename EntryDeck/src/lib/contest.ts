// 저장소에서 읽은 공모전 행을 지금 모양으로 맞춤 (예전 버전 · 빈 칸 보정)
import type { CheckItem, Contest, SavedLink } from '../types';
import { normalizeAnalysis } from './analysis';

const LINK_KINDS = new Set(['past', 'plan', 'ref']);

function str(v: unknown): string {
  return typeof v === 'string' ? v : '';
}

export function normalizeContest(raw: Record<string, unknown>): Contest {
  const c = { ...raw } as Record<string, unknown>;
  for (const k of ['title', 'host', 'url', 'official_url', 'field', 'prize', 'next_action', 'memo', 'announce_method', 'announce_url', 'receipt', 'notice_text']) c[k] = str(c[k]);
  c.analysis = c.analysis ? normalizeAnalysis(c.analysis) : null;
  c.progress = Number(c.progress) || 0;
  c.deadline_time_known = Boolean(c.deadline_time_known);
  c.checklist = Array.isArray(c.checklist)
    ? (c.checklist as CheckItem[]).filter((x) => x && typeof x.text === 'string').map((x) => ({ id: str(x.id) || x.text, text: x.text, done: Boolean(x.done) }))
    : [];
  c.links = Array.isArray(c.links)
    ? (c.links as SavedLink[]).filter((x) => x && typeof x.url === 'string' && LINK_KINDS.has(x.kind)).map((x) => ({ id: str(x.id) || x.url, kind: x.kind, url: x.url, label: str(x.label), at: str(x.at) }))
    : [];
  for (const k of ['alcon_id', 'outcome', 'deadline_at', 'announce_at', 'next_due', 'deleted_at', 'sheet']) if (c[k] === undefined) c[k] = null;
  return c as unknown as Contest;
}
