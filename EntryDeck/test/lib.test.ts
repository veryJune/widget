import { describe, expect, it } from 'vitest';
import { ddayOf, endOfDayKst, formatKst, fromLocalInput, kstDate, toLocalInput, weekStart } from '../src/lib/dates';
import { buildToday, flagsOf } from '../src/lib/today';
import { contestFromSheet, planImport, refreshFromSheet } from '../src/lib/fromSheet';
import { entriesOf } from '../src/components/ScheduleView';
import { contest, radarItem } from './fixtures';

// 2026-12-07 10:00 KST
const NOW = Date.parse('2026-12-07T10:00:00+09:00');

describe('날짜 (KST)', () => {
  it('KST 날짜 경계: UTC 15:00 이후는 다음 날', () => {
    expect(kstDate('2026-12-06T14:59:00Z')).toBe('2026-12-06');
    expect(kstDate('2026-12-06T15:00:00Z')).toBe('2026-12-07');
  });
  it('D-day: 오늘 0 · 내일 1 · 어제 -1 · 마감 23:59도 그날', () => {
    expect(ddayOf('2026-12-07', NOW)).toBe(0);
    expect(ddayOf('2026-12-08', NOW)).toBe(1);
    expect(ddayOf('2026-12-06', NOW)).toBe(-1);
    expect(ddayOf(endOfDayKst('2026-12-16'), NOW)).toBe(9);
  });
  it('시트 마감 날짜 → 23:59 KST', () => {
    expect(endOfDayKst('2026-12-16')).toBe('2026-12-16T14:59:00.000Z');
    expect(formatKst(endOfDayKst('2026-12-16'))).toBe('12.16 (수) 23:59');
  });
  it('datetime-local 은 KST 로 해석 (기기 시간대와 무관)', () => {
    const iso = fromLocalInput('2026-12-10T18:00')!;
    expect(iso).toBe('2026-12-10T09:00:00.000Z');
    expect(toLocalInput(iso)).toBe('2026-12-10T18:00');
  });
  it('주 시작은 월요일', () => {
    expect(weekStart('2026-12-07')).toBe('2026-12-07'); // 월
    expect(weekStart('2026-12-13')).toBe('2026-12-07'); // 일
  });
});

describe('오늘 화면 판정', () => {
  it('마감 임박 · 지남 · 이번 주', () => {
    expect(flagsOf(contest({ stage: 'todo', next_action: 'x', deadline_at: endOfDayKst('2026-12-09'), touched_at: '2026-12-07T00:00:00Z' }), NOW).map((f) => f.kind)).toEqual(['deadline_soon']);
    expect(flagsOf(contest({ stage: 'review', deadline_at: endOfDayKst('2026-12-05'), touched_at: '2026-12-07T00:00:00Z' }), NOW).map((f) => f.kind)).toEqual(['deadline_passed']);
    expect(flagsOf(contest({ stage: 'review', deadline_at: endOfDayKst('2026-12-13'), touched_at: '2026-12-07T00:00:00Z' }), NOW).map((f) => f.kind)).toEqual(['week']);
  });
  it('수신함 · 끝 단계는 마감을 따지지 않음', () => {
    expect(flagsOf(contest({ stage: 'inbox', deadline_at: endOfDayKst('2026-12-07') }), NOW)).toEqual([]);
    expect(flagsOf(contest({ stage: 'done', deadline_at: endOfDayKst('2026-12-07') }), NOW)).toEqual([]);
  });
  it('다음 행동 없음 · 기한 지남 · 멈춤', () => {
    const kinds = (c: Parameters<typeof flagsOf>[0]) => flagsOf(c, NOW).map((f) => f.kind);
    expect(kinds(contest({ stage: 'doing', touched_at: '2026-12-07T00:00:00Z' }))).toEqual(['no_action']);
    expect(kinds(contest({ stage: 'doing', next_action: '콘티', next_due: '2026-12-06', touched_at: '2026-12-07T00:00:00Z' }))).toEqual(['due']);
    expect(kinds(contest({ stage: 'todo', next_action: '콘티', touched_at: '2026-11-29T00:00:00Z' }))).toEqual(['stalled']);
  });
  it('결과 대기: 발표 지남 · 발표일 모르고 4주', () => {
    expect(flagsOf(contest({ stage: 'waiting', announce_at: '2026-12-05T01:00:00Z' }), NOW)[0].kind).toBe('announce_overdue');
    expect(flagsOf(contest({ stage: 'waiting', status_changed_at: '2026-11-01T00:00:00Z' }), NOW)[0].kind).toBe('ask_result');
    expect(flagsOf(contest({ stage: 'waiting', status_changed_at: '2026-11-20T00:00:00Z' }), NOW)).toEqual([]);
  });
  it('한 공모전은 가장 급한 칸 하나에만 · 작업 중 한도', () => {
    const list = [
      contest({ id: 'a', stage: 'doing', deadline_at: endOfDayKst('2026-12-08'), touched_at: '2026-11-01T00:00:00Z' }),
      contest({ id: 'b', stage: 'doing', next_action: 'x' , touched_at: '2026-12-07T00:00:00Z'}),
      contest({ id: 'c', stage: 'doing', next_action: 'x', touched_at: '2026-12-07T00:00:00Z' }),
      contest({ id: 'd', stage: 'doing', next_action: 'x', touched_at: '2026-12-07T00:00:00Z' }),
      contest({ id: 'e', stage: 'inbox', created_at: '2026-11-20T00:00:00Z' }),
      contest({ id: 'f', stage: 'doing', deleted_at: '2026-12-01T00:00:00Z' }),
    ];
    const v = buildToday(list, NOW);
    expect(v.sections.map((s) => s.kind)).toEqual(['deadline_soon']);
    expect(v.sections[0].items[0].flags.map((f) => f.kind)).toEqual(['deadline_soon', 'no_action', 'stalled']);
    expect(v.doingCount).toBe(4);
    expect(v.overLimit).toBe(true);
    expect(v.inboxOld).toBe(1);
  });
});

describe('시트 → 앱', () => {
  it('새 공모전: 수신함 · 마감 23:59(시각 미확인) · 시트 원본 보관', () => {
    const c = contestFromSheet(radarItem(), new Date(NOW));
    expect(c.stage).toBe('inbox');
    expect(c.alcon_id).toBe('545061');
    expect(c.deadline_at).toBe('2026-12-16T14:59:00.000Z');
    expect(c.deadline_time_known).toBe(false);
    expect(c.official_url).toBe('https://forms.gle/x');
    expect(c.sheet?.ai.label).toBe('필수');
  });
  it('이미 있는 공모전: 사람이 고친 값은 유지, 빈 칸만 채움', () => {
    const mine = contest({ alcon_id: '545061', title: '내가 고친 제목', prize: '', deadline_at: '2026-12-16T09:00:00.000Z', deadline_time_known: true });
    const r = refreshFromSheet(mine, radarItem(), new Date(NOW));
    expect(r.title).toBe('내가 고친 제목');
    expect(r.deadline_at).toBe('2026-12-16T09:00:00.000Z');
    expect(r.prize).toBe('총 상금 200만원');
    expect(r.sheet?.score).toBe(521);
  });
  it('가져오기 계획: 중복 · 잘못된 ID 거름, 이미 있는 것도 ack', () => {
    const existing = [contest({ id: 'x', alcon_id: '600001' }), contest({ id: 'y', alcon_id: '600002', deleted_at: '2026-12-01T00:00:00Z' })];
    const plan = planImport(existing, [radarItem(), radarItem(), radarItem({ id: '600001' }), radarItem({ id: '600002' }), radarItem({ id: 'abc' })]);
    expect(plan.created.map((c) => c.alcon_id)).toEqual(['545061', '600002']);
    expect(plan.refreshed.map((c) => c.id)).toEqual(['x']);
    expect(plan.ackIds).toEqual(['545061', '600001', '600002']);
  });
});

describe('일정', () => {
  it('마감 · 발표 · 할 일 모음, 끝 단계 제외', () => {
    const e = entriesOf([
      contest({ id: 'a', stage: 'doing', deadline_at: endOfDayKst('2026-12-10'), next_action: '편집', next_due: '2026-12-08' }),
      contest({ id: 'b', stage: 'waiting', announce_at: '2026-12-20T01:00:00Z', deadline_at: endOfDayKst('2026-12-01') }),
      contest({ id: 'c', stage: 'done', deadline_at: endOfDayKst('2026-12-10') }),
    ]);
    expect(e.map((x) => `${x.c.id}:${x.kind}:${x.date}`)).toEqual(['a:due:2026-12-08', 'a:deadline:2026-12-10', 'b:announce:2026-12-20']);
  });
});
