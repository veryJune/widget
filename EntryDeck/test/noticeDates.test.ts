import { describe, expect, it } from 'vitest';
import { contestFromSheet, noticeOf, refreshFromSheet } from '../src/lib/fromSheet';
import { guessDeadlineTime } from '../src/lib/noticeDates';
import { formatKst } from '../src/lib/dates';
import { radarItem } from './fixtures';

const hm = (iso: string | undefined) => (iso ? formatKst(iso).slice(-5) : null);

describe('공고 글에서 마감 시각 읽기 (실제 시트 공고 문장)', () => {
  it('서울국제정원박람회 — "12. 9.(수) 16시까지"', () => {
    const t = '- 공고기간: 2026. 11. 10.(화) ~ 12. 9.(수) - 접수기간: 2026. 12. 7.(월) ~ 12. 9.(수) 16시까지 - 행사기간: 2027. 5. 1.';
    expect(hm(guessDeadlineTime(t, '2026-12-09')?.iso)).toBe('16:00');
  });
  it('농기평 — "2026.12.7.(월) 24:00까지"는 23:59', () => {
    const t = '○ 기간 및 일정 - 공모기간 : 2026. 11. 18.(수) ~ 12. 7.(월) ○ 접수방법 * 마감일인 2026.12.7.(월) 24:00까지 접수처에 도착한 이메일에 한함';
    expect(hm(guessDeadlineTime(t, '2026-12-07')?.iso)).toBe('23:59');
  });
  it('서울 해커톤 — "12월 7일(월) 오후 11시 59분까지"', () => {
    const t = '- 접수 및 예선: 11월 18일(수) ~ 12월 7일(월) 오후 11시 59분까지 - 본선 해커톤: 12월 18일(금) ~ 12월 19일(토)';
    expect(hm(guessDeadlineTime(t, '2026-12-07')?.iso)).toBe('23:59');
  });
  it('상지대 — 띄어쓰기가 많은 "12 월 7 일 ( 월 ) 23:59 까지"', () => {
    const t = '참가 신청 마감 2026 년 12 월 7 일 ( 월 ) 23:59 까지 참가 자격 · 제출서류 확인 2026 년 12 월 8 일 ( 화 )';
    expect(hm(guessDeadlineTime(t, '2026-12-07')?.iso)).toBe('23:59');
  });
  it('깨노니 — 날짜가 0으로 시작 "12.08(화) 23:59"', () => {
    const t = '[접수 일정] -11.18(수) ~ 12.08(화) 23:59 [심사 일정] -예선 심사 : ~12.13(일)';
    expect(hm(guessDeadlineTime(t, '2026-12-08')?.iso)).toBe('23:59');
  });
  it('시각이 없거나 서로 다른 시각이 섞이면 추측하지 않음', () => {
    expect(guessDeadlineTime('접수 12.9(수)까지, 발표 12.20(일)', '2026-12-09')).toBeNull();
    expect(guessDeadlineTime('12.9(수) 10시부터 접수, 12.9(수) 16시 마감, 12.9 18시 발표', '2026-12-09')).toBeNull();
    expect(guessDeadlineTime('', '2026-12-09')).toBeNull();
    // 월이 다른 같은 숫자("11.9")나 연도 숫자에 끌려가지 않음
    expect(guessDeadlineTime('2026. 11. 9. 18시', '2026-12-09')).toBeNull();
  });
});

describe('시트 → 앱 변환', () => {
  it('새로 넣을 때 공고에서 읽은 시각을 쓰되 "확인 필요"는 유지', () => {
    const c = contestFromSheet(radarItem({ endDate: '2026-12-09', summary: '○ 접수기간: 2026. 12. 7.(월) ~ 12. 9.(수) 16시까지' }));
    expect(hm(c.deadline_at ?? undefined)).toBe('16:00');
    expect(c.deadline_time_known).toBe(false);
  });
  it('시각을 못 읽으면 23:59', () => {
    expect(hm(contestFromSheet(radarItem({ endDate: '2026-12-16' })).deadline_at ?? undefined)).toBe('23:59');
  });
  it('요약이 잘렸으면(…) 원문으로 치지 않고, 온전하거나 fullText가 있으면 분석 입력으로 채움', () => {
    expect(noticeOf(radarItem({ summary: '○ 개요 - 앞부분만…' }))).toBe('');
    expect(noticeOf(radarItem({ summary: '○ 짧은 공고 전문' }))).toBe('○ 짧은 공고 전문');
    expect(noticeOf(radarItem({ summary: '잘림…', fullText: '전체 원문' }))).toBe('전체 원문');
    expect(contestFromSheet(radarItem({ summary: '잘림…', fullText: '전체 원문' })).notice_text).toBe('전체 원문');
  });
  it('다시 받을 때: 이미 적은 마감 · 원문은 덮지 않고, 넘기기 표시는 유지', () => {
    const c = contestFromSheet(radarItem({ endDate: '2026-12-16' }));
    c.notice_text = '내가 붙여 넣은 원문';
    c.sheet = { ...c.sheet!, endAck: '2026-12-16' };
    const r = refreshFromSheet(c, radarItem({ endDate: '2026-12-20', fullText: '시트 원문' }));
    expect(r.deadline_at).toBe(c.deadline_at);
    expect(r.notice_text).toBe('내가 붙여 넣은 원문');
    expect(r.sheet?.endDate).toBe('2026-12-20');
    expect(r.sheet?.endAck).toBe('2026-12-16');
  });
});
