import { describe, expect, it } from 'vitest';
import { checklistCount, defaultChecklist } from '../src/lib/checklist';
import { normalizeContest } from '../src/lib/contest';
import { buildIdeas, buildKickoff, buildMoreIdeas, buildPlan, DEFAULT_OPTIONS, desktopLink, DESKTOP_LINK_LIMIT } from '../src/lib/kickoff';
import { directSearchLinks, searchName } from '../src/lib/results';
import { buildToday, flagsOf } from '../src/lib/today';
import { contestFromSheet } from '../src/lib/fromSheet';
import { contest, radarItem } from './fixtures';

const NOW = new Date('2026-12-07T03:00:00Z'); // KST 12-07 12:00

describe('체크리스트', () => {
  it('시트 정보로 기본 항목을 만듦 — AI 표기 · 영상 항목 · 저작권', () => {
    const c = contestFromSheet(radarItem({ copyright: { labels: ['주최 귀속'], text: '' } }), NOW);
    const items = defaultChecklist(c).map((x) => x.text);
    expect(items.some((t) => t.startsWith('AI 사용 표기 — 필수'))).toBe(true);
    expect(items.some((t) => t.includes('음원 · 폰트'))).toBe(true);
    expect(items.some((t) => t.includes('저작권 귀속'))).toBe(true);
    expect(items[0]).toContain('마감 시각 · 제출 방법 공고에서 확인');
  });
  it('AI 금지면 표기 대신 점검', () => {
    const c = contestFromSheet(radarItem({ ai: { label: '금지', text: '' }, field: '문학·학술', title: '수필 공모', keywords: [] }), NOW);
    const items = defaultChecklist(c).map((x) => x.text);
    expect(items.some((t) => t.includes('쓰지 않았는지'))).toBe(true);
    expect(items.some((t) => t.includes('음원'))).toBe(false);
  });
  it('마감 3일 이내에 체크가 남으면 배지, 오늘 화면은 마감 칸에 그대로', () => {
    const c = contest({ stage: 'doing', next_action: '편집', deadline_at: '2026-12-09T14:59:00Z', checklist: [{ id: 'a', text: 'x', done: true }, { id: 'b', text: 'y', done: false }] });
    expect(checklistCount(c)).toEqual({ done: 1, total: 2, left: 1 });
    expect(flagsOf(c, NOW).map((f) => f.kind)).toContain('checklist');
    expect(buildToday([c], NOW).sections[0].kind).toBe('deadline_soon');
  });
});

describe('결과 보는 곳', () => {
  it('연도 · 회차 · 말머리를 떼서 지난 회차도 찾게', () => {
    expect(searchName('2026 충청남도 교통안전 콘텐츠 공모전')).toBe('충청남도 교통안전 콘텐츠 공모전');
    expect(searchName('[서울시] 제5회 2026년 정원 영상 공모')).toBe('정원 영상 공모');
    expect(searchName("'26년 AI 숏폼")).toBe('AI 숏폼');
    expect(searchName('2026')).toBe('2026');
  });
  it('직접 찾기 링크는 인코딩된 검색 주소', () => {
    const links = directSearchLinks(contest({ title: '2026 비 마이 에이전트 공모전', host: '과기정통부' }));
    expect(links.map((l) => l.id)).toEqual(['google', 'youtube', 'news', 'briefing', 'host']);
    expect(links[0].url).toBe(`https://www.google.com/search?q=${encodeURIComponent('"비 마이 에이전트 공모전" 수상작')}`);
    expect(links[3].url).toContain(encodeURIComponent('site:korea.kr'));
  });
});

describe('기획 시작 프롬프트', () => {
  const c = contestFromSheet(radarItem(), NOW);
  c.links = [{ id: 'l1', kind: 'past', url: 'https://example.org/2025-winners', label: '2025 수상작', at: '' }];
  it('알려진 칸은 채우고 모르는 칸은 "확인 필요"로', () => {
    const p = buildKickoff(c, DEFAULT_OPTIONS, NOW);
    expect(p).toContain('공모전명: 서울 로컬브랜드 AI 숏폼 공모전');
    expect(p).toContain('공식 링크: https://forms.gle/x');
    expect(p).toContain('접수 마감: 12.16 (수) 23:59 KST (D-9)');
    expect(p).toContain('생성형 AI 규정: 필수 — 생성형 AI를 활용해 …');
    expect(p).toContain('원문 확인 필요: 마감 시각(확인 필요), 주관');
    expect(p).toContain('- 2025 수상작: https://example.org/2025-winners');
    expect(p).toContain('이번 답에서는 아이디어를 내지 마');
    expect(p).toContain('## 브리프');
    expect(p).not.toContain('사고 프레임');
    expect(p).toContain('1인으로 만든다');
    expect(p).not.toContain('{{');
  });
  it('넣을 정보를 끄면 빠짐', () => {
    const p = buildKickoff(c, { ...DEFAULT_OPTIONS, include: { summary: false, clauses: false, past: false, memo: false } }, NOW);
    expect(p).not.toContain('레이더 요약');
    expect(p).not.toContain('확인할 조항');
    expect(p).toContain('찾지 못함');
  });
  it('2차는 발산 전용 — 최소 10개, 분석 반복 금지, 번호로 수렴', () => {
    const same = buildIdeas(c, DEFAULT_OPTIONS, 'same', NOW);
    expect(same).toContain('최소 10개');
    expect(same).toContain('분석을 다시 쓰지 마');
    expect(same).toContain('번호만으로');
    expect(same).not.toContain('<brief>');
    // 개수를 10 아래로 낮춰도 10개로 보정
    expect(buildIdeas(c, { ...DEFAULT_OPTIONS, ideaCount: 3 }, 'same', NOW)).toContain('최소 10개');
    expect(buildIdeas(c, { ...DEFAULT_OPTIONS, ideaCount: 15 }, 'same', NOW)).toContain('최소 15개');
    const fresh = buildIdeas(c, DEFAULT_OPTIONS, 'fresh', NOW);
    expect(fresh).toContain('<brief>');
    expect(fresh).toContain('공모전명: 서울 로컬브랜드 AI 숏폼 공모전');
    expect(buildMoreIdeas(DEFAULT_OPTIONS)).toContain('10개 더');
  });
  it('3차 프롬프트에 마감이 들어가고, 너무 길면 앱 열기 링크를 만들지 않음', () => {
    expect(buildPlan(c)).toContain('12.16 (수) 23:59 KST에서 거꾸로');
    expect(desktopLink('짧은 글')).toMatch(/^claude:\/\/claude\.ai\/new\?q=/);
    expect(desktopLink('가'.repeat(DESKTOP_LINK_LIMIT + 1))).toBeNull();
  });
});

describe('예전 저장분 보정', () => {
  it('새 칸이 없는 행도 기본값으로 읽힘', () => {
    const { checklist: _c, links: _l, receipt: _r, announce_method: _m, announce_url: _u, ...old } = contest();
    const n = normalizeContest(old as Record<string, unknown>);
    expect(n.checklist).toEqual([]);
    expect(n.links).toEqual([]);
    expect(n.receipt).toBe('');
    expect(n.announce_method).toBe('');
  });
  it('이상한 링크 종류는 버림', () => {
    const n = normalizeContest({ ...contest(), links: [{ id: 'x', kind: 'evil', url: 'https://a.b' }, { id: 'y', kind: 'past', url: 'https://c.d' }] } as unknown as Record<string, unknown>);
    expect(n.links.map((l) => l.id)).toEqual(['y']);
  });
});
