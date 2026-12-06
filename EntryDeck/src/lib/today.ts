// 오늘 화면 판정 (PLAN 3-2) — 화면과 무관한 순수 함수
import type { Contest } from '../types';
import { daysSince, ddayOf, kstDate } from './dates';
import { DOING_LIMIT, isActive } from './stages';
import { checklistCount } from './checklist';

export type FlagKind =
  | 'announce_overdue' // 발표일이 지났는데 결과가 비어 있음
  | 'ask_result' // 발표일 모름 · 제출 4주 지남
  | 'deadline_passed' // 마감이 지났는데 아직 제출 전 단계
  | 'deadline_soon' // D-3 이내
  | 'due' // 다음 행동 기한 오늘 · 지남
  | 'no_action' // 할 것 · 작업 중인데 다음 행동 없음
  | 'stalled' // 7일 동안 변화 없음
  | 'week' // 이번 주(D-4 ~ D-7) 마감
  | 'checklist'; // 마감 3일 이내인데 체크리스트가 남음 (배지만, 칸은 마감 쪽)

export interface Flag {
  kind: FlagKind;
  label: string;
}

export const SECTION_ORDER: { kind: FlagKind; title: string }[] = [
  { kind: 'announce_overdue', title: '발표 지남 — 결과 확인' },
  { kind: 'deadline_passed', title: '마감 지남 — 제출했나요?' },
  { kind: 'deadline_soon', title: '마감 임박' },
  { kind: 'due', title: '오늘 할 일' },
  { kind: 'ask_result', title: '결과 소식 있나요?' },
  { kind: 'no_action', title: '다음 행동 정하기' },
  { kind: 'stalled', title: '멈춤' },
  { kind: 'week', title: '이번 주 마감' },
];

export const STALL_DAYS = 7;
export const INBOX_OLD_DAYS = 7;
export const ASK_RESULT_DAYS = 28;

export function flagsOf(c: Contest, now: Date | number = Date.now()): Flag[] {
  if (c.deleted_at) return [];
  const flags: Flag[] = [];
  const today = kstDate(now);

  if (c.stage === 'waiting') {
    const a = ddayOf(c.announce_at, now);
    if (a !== null && a < 0) flags.push({ kind: 'announce_overdue', label: `발표 ${-a}일 지남` });
    else if (a === null && daysSince(c.status_changed_at, now) >= ASK_RESULT_DAYS) flags.push({ kind: 'ask_result', label: `제출 ${daysSince(c.status_changed_at, now)}일 지남 · 발표일 모름` });
  }

  if (isActive(c.stage)) {
    const d = ddayOf(c.deadline_at, now);
    if (d !== null && d < 0) flags.push({ kind: 'deadline_passed', label: `마감 ${-d}일 지남` });
    else if (d !== null && d <= 3) flags.push({ kind: 'deadline_soon', label: d === 0 ? '오늘 마감' : `D-${d}` });
    else if (d !== null && d <= 7) flags.push({ kind: 'week', label: `D-${d}` });
    const left = checklistCount(c).left;
    if (d !== null && d <= 3 && left > 0 && c.stage !== 'review') flags.push({ kind: 'checklist', label: `체크 ${left}개 남음` });

    if (c.next_due && c.next_action && c.next_due <= today) {
      flags.push({ kind: 'due', label: c.next_due < today ? `할 일 ${-(ddayOf(c.next_due, now) ?? 0)}일 밀림` : '오늘 할 일' });
    }
    if ((c.stage === 'todo' || c.stage === 'doing') && !c.next_action.trim()) flags.push({ kind: 'no_action', label: '다음 행동 없음' });
    if (daysSince(c.touched_at, now) >= STALL_DAYS) flags.push({ kind: 'stalled', label: `${daysSince(c.touched_at, now)}일 멈춤` });
  }
  return flags;
}

export interface TodaySection {
  kind: FlagKind;
  title: string;
  items: { contest: Contest; flags: Flag[] }[];
}

export interface TodayView {
  sections: TodaySection[];
  doingCount: number;
  overLimit: boolean;
  inboxCount: number;
  inboxOld: number;
  empty: boolean;
}

/** 공모전마다 가장 급한 칸 하나에만 넣고, 나머지 이유는 배지로 같이 보여 줌 */
export function buildToday(contests: Contest[], now: Date | number = Date.now()): TodayView {
  const live = contests.filter((c) => !c.deleted_at);
  const buckets = new Map<FlagKind, { contest: Contest; flags: Flag[] }[]>();
  for (const c of live) {
    const flags = flagsOf(c, now);
    if (!flags.length) continue;
    const first = SECTION_ORDER.find((s) => flags.some((f) => f.kind === s.kind));
    if (!first) continue;
    const list = buckets.get(first.kind) || [];
    list.push({ contest: c, flags });
    buckets.set(first.kind, list);
  }
  const byDeadline = (a: { contest: Contest }, b: { contest: Contest }) =>
    (a.contest.deadline_at || '9999').localeCompare(b.contest.deadline_at || '9999');
  const sections = SECTION_ORDER.filter((s) => buckets.has(s.kind)).map((s) => ({
    kind: s.kind,
    title: s.title,
    items: buckets.get(s.kind)!.sort(byDeadline),
  }));
  const doingCount = live.filter((c) => c.stage === 'doing').length;
  const inbox = live.filter((c) => c.stage === 'inbox');
  return {
    sections,
    doingCount,
    overLimit: doingCount > DOING_LIMIT,
    inboxCount: inbox.length,
    inboxOld: inbox.filter((c) => daysSince(c.created_at, now) >= INBOX_OLD_DAYS).length,
    empty: sections.length === 0,
  };
}
