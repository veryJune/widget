// 레이더 시트 항목 → 앱 공모전 (순수 함수)
import type { Contest, RadarItem, SheetSnapshot } from '../types';
import { deadlineFrom } from './noticeDates';
import { uid } from './util';

/** 시트가 준 공고 글. 요약은 1,500자에서 잘려 오므로(끝이 …) 잘린 것은 원문으로 치지 않는다 */
export function noticeOf(item: RadarItem): string {
  const full = (item.fullText || '').trim();
  if (full) return full;
  const sum = (item.summary || '').trim();
  return sum && !sum.endsWith('…') ? sum : '';
}

export function snapshotOf(item: RadarItem, fetchedAt = new Date().toISOString()): SheetSnapshot {
  return {
    alconId: String(item.id),
    title: item.title || '',
    host: item.host || '',
    hostGrade: item.hostGrade || '',
    field: item.field || '',
    target: item.target || '',
    endDate: item.endDate || null,
    classification: item.classification || '',
    reason: item.reason || '',
    score: Number(item.score) || 0,
    keywords: Array.isArray(item.keywords) ? item.keywords : [],
    benefit: item.benefit || '',
    ai: { label: item.ai?.label || '', text: item.ai?.text || '' },
    copyright: { labels: item.copyright?.labels || [], text: item.copyright?.text || '' },
    summary: item.summary || '',
    url: item.url || '',
    officialUrl: item.officialUrl || '',
    memo: item.memo || '',
    fetchedAt,
  };
}

export function contestFromSheet(item: RadarItem, now = new Date()): Contest {
  const at = now.toISOString();
  const sheet = snapshotOf(item, at);
  const notice = noticeOf(item);
  const dl = deadlineFrom(sheet.endDate, `${notice} ${item.summary || ''}`);
  return {
    id: uid(),
    title: sheet.title || `올콘 ${sheet.alconId}`,
    host: sheet.host,
    alcon_id: sheet.alconId,
    source: 'sheet',
    url: sheet.url,
    official_url: sheet.officialUrl,
    field: sheet.field,
    stage: 'inbox',
    outcome: null,
    deadline_at: dl.iso,
    deadline_time_known: false, // 읽은 시각도 '추정' — 사람이 확인하면 true
    announce_at: null,
    announce_method: '',
    announce_url: '',
    prize: sheet.benefit,
    next_action: '',
    next_due: null,
    progress: 0,
    memo: sheet.memo,
    checklist: [],
    links: [],
    receipt: '',
    notice_text: notice,
    analysis: null,
    sheet,
    status_changed_at: at,
    touched_at: at,
    created_at: at,
    updated_at: at,
    deleted_at: null,
  };
}

/**
 * 이미 앱에 있는 공모전에 시트 최신 값을 덮음.
 * 사람이 고친 값(제목 · 마감 시각 · 상금 · 메모 등)은 건드리지 않고, 비어 있는 칸만 채움.
 */
export function refreshFromSheet(c: Contest, item: RadarItem, now = new Date()): Contest {
  const sheet = snapshotOf(item, now.toISOString());
  if (c.sheet?.endAck) sheet.endAck = c.sheet.endAck; // 넘기기로 한 표시는 유지
  const notice = noticeOf(item);
  const dl = deadlineFrom(sheet.endDate, `${notice} ${item.summary || ''}`);
  return {
    ...c,
    sheet,
    host: c.host || sheet.host,
    field: c.field || sheet.field,
    url: c.url || sheet.url,
    official_url: c.official_url || sheet.officialUrl,
    prize: c.prize || sheet.benefit,
    deadline_at: c.deadline_at || dl.iso,
    notice_text: c.notice_text || notice,
    updated_at: now.toISOString(),
  };
}

/** 가져오기 미리보기에서 쓰는 앱 상태 표시 */
export function indexByAlcon(contests: Contest[]): Map<string, Contest> {
  const map = new Map<string, Contest>();
  for (const c of contests) if (c.alcon_id && !c.deleted_at) map.set(c.alcon_id, c);
  return map;
}

export interface ImportPlan {
  created: Contest[];
  refreshed: Contest[];
  /** 시트에 '앱에 있음'으로 표시할 올콘ID (새로 넣은 것 + 이미 있던 것) */
  ackIds: string[];
}

/** 시트 항목 묶음을 앱에 넣을 계획 — 같은 올콘ID는 하나로 합침 */
export function planImport(existing: Contest[], items: RadarItem[], now = new Date()): ImportPlan {
  const byAlcon = indexByAlcon(existing);
  const seen = new Set<string>();
  const plan: ImportPlan = { created: [], refreshed: [], ackIds: [] };
  for (const item of items) {
    const id = String(item.id || '').trim();
    if (!/^\d{1,12}$/.test(id) || seen.has(id)) continue;
    seen.add(id);
    const found = byAlcon.get(id);
    if (found) plan.refreshed.push(refreshFromSheet(found, item, now));
    else plan.created.push(contestFromSheet(item, now));
    plan.ackIds.push(id);
  }
  return plan;
}
