import { describe, expect, it } from 'vitest';
import { buildAnalysisPrompt, guessFromNotice, missingFields, parseAnalysisReply, parseKstDateTime, proposeChanges } from '../src/lib/analysis';
import { defaultChecklist } from '../src/lib/checklist';
import { normalizeContest } from '../src/lib/contest';
import { buildKickoff, DEFAULT_OPTIONS } from '../src/lib/kickoff';
import { contestFromSheet } from '../src/lib/fromSheet';
import { contest, radarItem } from './fixtures';

const NOW = new Date('2026-12-07T03:00:00Z');

const REPLY = `좋아요, 공고를 정리했습니다.

\`\`\`json
{
  "title": {"value": "2026 서울 로컬브랜드 AI 숏폼 공모전", "quote": "2026 서울 로컬브랜드 AI 숏폼 공모전", "status": "found"},
  "host": {"value": "명지전문대학", "quote": "주최: 명지전문대학", "status": "found"},
  "organizer": {"value": "", "quote": "", "status": "not_in_notice"},
  "official_url": {"value": "https://example.org/notice/12", "quote": "", "status": "found"},
  "theme": {"value": "서울 로컬브랜드를 알리는 세로형 숏폼", "quote": "", "status": "found"},
  "eligibility": {"value": "대학생 · 일반인, 개인 또는 3인 이하 팀", "quote": "", "status": "found"},
  "apply_start": {"value": "2026-11-20", "quote": "", "status": "found"},
  "deadline": {"value": "2026-12-09T18:00", "quote": "접수기간: 11.20(목) ~ 12.9(화) 18:00", "status": "found"},
  "announce": {"value": "2026-12-22", "quote": "", "status": "found"},
  "announce_method": {"value": "홈페이지 공지", "quote": "", "status": "found"},
  "announce_where": {"value": "https://example.org/board", "quote": "", "status": "found"},
  "prize": {"value": "총 300만원 (대상 100만원)", "quote": "", "status": "found"},
  "submit_method": {"value": "구글폼 + 유튜브 일부공개 링크", "quote": "", "status": "found"},
  "filename_rule": {"value": "팀명_작품명.mp4", "quote": "", "status": "found"},
  "ai_rule": {"value": "필수", "quote": "생성형 AI를 활용하여 제작", "status": "found"},
  "specs": [{"item": "길이", "value": "15~60초", "required": true, "quote": ""}, {"item": "화면비", "value": "9:16", "required": true, "quote": ""}, {"item": "자막", "value": "한글 자막", "required": "false", "quote": ""}],
  "documents": [{"item": "참가신청서", "quote": ""}, "개인정보 동의서"],
  "judging": [{"item": "창의성", "points": 40, "quote": ""}, {"item": "전달력", "points": "30"}],
  "clauses": [{"topic": "저작권", "quote": "수상작의 저작재산권은 주최에 귀속된다."}],
  "summary": "무엇을: 로컬브랜드 숏폼\\n누가: 대학생 · 일반인\\n어떻게: 구글폼 접수",
  "questions": ["팀 응모 시 대표자만 신청서를 내면 되는지"],
}
\`\`\`
`;

describe('공고 분석 — 답 읽기', () => {
  it('코드 블록 · 앞말 · 끝 쉼표가 있어도 읽음', () => {
    const r = parseAnalysisReply(REPLY, NOW);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const a = r.analysis;
    expect(a.host.value).toBe('명지전문대학');
    expect(a.organizer.status).toBe('not_in_notice');
    expect(a.specs).toHaveLength(3);
    expect(a.specs[2].required).toBe(false);
    expect(a.documents.map((x) => x.item)).toEqual(['참가신청서', '개인정보 동의서']);
    expect(a.judging[0].points).toBe('40');
    expect(a.analyzed_at).toBe(NOW.toISOString());
    expect(missingFields(a).notInNotice).toEqual(['주관']);
  });
  it('JSON이 없거나 깨지면 이유를 알려 줌', () => {
    expect(parseAnalysisReply('').ok).toBe(false);
    const r1 = parseAnalysisReply('분석할 수 없습니다');
    expect(!r1.ok && r1.error).toContain('JSON을 찾지 못했어요');
    const r2 = parseAnalysisReply('```json\n{"title": {"value": "x"\n```');
    expect(!r2.ok && r2.error).toContain('잘리지');
    const r3 = parseAnalysisReply('{"foo": 1}');
    expect(!r3.ok && r3.error).toContain('읽을 수 있는 칸');
  });
});

describe('공고 분석 — 날짜', () => {
  it('여러 모양의 KST 날짜 · 시각', () => {
    expect(parseKstDateTime('2026-12-09T18:00', true)).toEqual({ iso: '2026-12-09T09:00:00.000Z', timeKnown: true });
    expect(parseKstDateTime('2026.12.9(화) 18:00', true)).toEqual({ iso: '2026-12-09T09:00:00.000Z', timeKnown: true });
    expect(parseKstDateTime('2026년 12월 9일 17시', true)).toEqual({ iso: '2026-12-09T08:00:00.000Z', timeKnown: true });
    expect(parseKstDateTime('2026-12-09 24:00', true)).toEqual({ iso: '2026-12-09T14:59:00.000Z', timeKnown: true });
    expect(parseKstDateTime('2026-12-09', true)).toEqual({ iso: '2026-12-09T14:59:00.000Z', timeKnown: false });
    expect(parseKstDateTime('미정', true)).toBeNull();
  });
});

describe('공고 분석 — 칸 반영', () => {
  const r = parseAnalysisReply(REPLY, NOW);
  if (!r.ok) throw new Error('parse');
  const a = r.analysis;
  it('시트에서 온 공모전: 빈 칸 · 더 정확한 마감만 기본 체크', () => {
    const c = contestFromSheet(radarItem({ endDate: '2026-12-09' }), NOW);
    const ch = Object.fromEntries(proposeChanges(c, a).map((x) => [x.key, x]));
    expect(ch.deadline.suggested).toBe(true); // 시각이 새로 확인됨
    expect(ch.deadline.patch).toEqual({ deadline_at: '2026-12-09T09:00:00.000Z', deadline_time_known: true });
    expect(ch.title.suggested).toBe(false); // 시트 제목은 유지
    expect(ch.host).toBeUndefined(); // 같은 값
    expect(ch.official_url.suggested).toBe(false); // 이미 있음
    expect(ch.announce_at.suggested).toBe(true);
    expect(ch.announce_url.to).toBe('https://example.org/board');
  });
  it('붙여넣기로 만든 공모전은 제목도 바꿈', () => {
    const c = contest({ source: 'paste', title: '공모 안내드립니다' });
    const ch = proposeChanges(c, a).find((x) => x.key === 'title')!;
    expect(ch.suggested).toBe(true);
  });
  it('체크리스트 · 기획 시작 프롬프트가 분석 값을 씀', () => {
    const c = { ...contestFromSheet(radarItem(), NOW), analysis: a };
    const items = defaultChecklist(c).map((x) => x.text);
    expect(items).toContain('규격 · 길이: 15~60초');
    expect(items).toContain('규격 · 자막: 한글 자막 (권장)');
    expect(items).toContain('파일명: 팀명_작품명.mp4');
    expect(items).toContain('서류 · 개인정보 동의서');
    const p = buildKickoff(c, DEFAULT_OPTIONS, NOW);
    expect(p).toContain('규격: 길이 15~60초(필수) / 화면비 9:16(필수) / 자막 한글 자막(권장)');
    expect(p).toContain('심사 기준 · 배점: 창의성 40 / 전달력 30');
    expect(p).toContain('확인할 조항 원문: 저작권: "수상작의 저작재산권은 주최에 귀속된다."');
    expect(p).toContain('주관(공고에 없음)');
    expect(p).toContain('주최에 물어볼 것: 팀 응모 시');
    expect(p).not.toContain('주관, 주제 · 과제');
  });
  it('저장된 분석은 다시 읽어도 같은 모양', () => {
    const n = normalizeContest({ ...contest(), analysis: JSON.parse(JSON.stringify(a)) } as unknown as Record<string, unknown>);
    expect(n.analysis).toEqual(a);
  });
});

describe('공고 붙여넣기', () => {
  it('제목 · 링크 짐작', () => {
    expect(guessFromNotice('안녕하세요\n[공고] 2026 청년 영상 공모전 안내\n자세히: https://ex.org/a?b=1).')).toEqual({ title: '[공고] 2026 청년 영상 공모전 안내', url: 'https://ex.org/a?b=1' });
  });
  it('프롬프트: 원문이 있으면 notice 블록, 없으면 첨부 · 링크 읽기 안내', () => {
    const c = contest({ title: 'X 공모전', official_url: 'https://ex.org' });
    expect(buildAnalysisPrompt(c, '원문 내용')).toContain('<notice>\n원문 내용\n</notice>');
    const p = buildAnalysisPrompt(c, '');
    expect(p).not.toContain('<notice>');
    expect(p).toContain('웹 검색 도구로 열어');
    expect(p).toContain('공식 링크: https://ex.org');
  });
});
