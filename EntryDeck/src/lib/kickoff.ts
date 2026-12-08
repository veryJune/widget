// 기획 시작 프롬프트 (PLAN 3-8 · prompts/kickoff.md) — 앱은 글자만 조립하므로 비용 없음
import type { Contest } from '../types';
import { ddayOf, formatKst, kstDate } from './dates';
import { missingFields, type AField } from './analysis';

export interface KickoffConditions {
  people: string;
  time: string;
  budget: string;
  tools: string;
  shoot: string;
  look: string;
}

export interface KickoffOptions {
  /** 넣을 정보 */
  include: { summary: boolean; clauses: boolean; past: boolean; memo: boolean };
  attachment: string;
  ideaCount: number;
  frames: string[];
  conditions: KickoffConditions;
}

/** 발산 단계 아이디어 최소 개수 — 영감용이라 10개 아래로는 내려가지 않음 */
export const MIN_IDEAS = 10;
export const IDEA_COUNTS = [10, 12, 15, 20];

export const FRAMES = ['역발상', '한 사람의 하루', '데이터 · 숫자', '밈 · 패러디', '대사 없는 감각 · 리듬', '긴장 · 반전', '미래에서 온 시선', '정보 디자인 · 모션그래픽'];

export const DEFAULT_CONDITIONS: KickoffConditions = {
  people: '1인',
  time: '평일 저녁 · 주말 위주',
  budget: '최소 (보유 장비 · 구독 도구)',
  tools: 'Premiere Pro · After Effects · 생성형 이미지 · 영상 도구',
  shoot: '소규모 촬영 가능 (실내 · 간단한 야외)',
  look: '시네마틱 실사, 세련되고 트렌디하게',
};

export const DEFAULT_OPTIONS: KickoffOptions = {
  include: { summary: true, clauses: true, past: true, memo: true },
  attachment: '',
  ideaCount: MIN_IDEAS,
  frames: FRAMES.slice(0, 5),
  conditions: DEFAULT_CONDITIONS,
};

/** claude:// 링크가 잘리기 시작하는 길이(약 14,000자)보다 여유 있게 */
export const DESKTOP_LINK_LIMIT = 12_000;

const NEED = '확인 필요';

export function buildKickoff(c: Contest, o: KickoffOptions, now: Date | number = Date.now()): string {
  const s = c.sheet;
  const a = c.analysis;
  const d = ddayOf(c.deadline_at, now);
  // 공고 분석이 있으면 그 값을, 없으면 '확인 필요'
  const av = (f: AField | undefined) => (f && f.status === 'found' ? f.value : '');
  const unknown: string[] = [];
  if (!c.deadline_time_known) unknown.push('마감 시각(확인 필요)');
  if (a) {
    const m = missingFields(a);
    unknown.push(...m.unreadable.map((x) => `${x}(읽기 실패)`), ...m.notInNotice.map((x) => `${x}(공고에 없음)`));
  } else {
    unknown.push('주관', '주제 · 과제', '접수 시작', '제출 방법', '규격', '파일명 규칙', '심사 기준 · 배점');
    if (!c.announce_at) unknown.push('발표 일정');
    if (!s?.target) unknown.push('응모 자격');
  }

  const deadline = c.deadline_at ? `${formatKst(c.deadline_at)} KST${d !== null ? ` (${d >= 0 ? `D-${d}` : `${-d}일 지남`})` : ''}` : NEED;
  const announce = c.announce_at ? `${formatKst(c.announce_at)}${c.announce_method ? ` (${c.announce_method})` : ''}` : NEED;
  const official = c.official_url || (c.url ? `${c.url} (주최 원문 링크 확인 필요)` : NEED);
  const ai = a && a.ai_rule.status === 'found' ? `${a.ai_rule.value}${a.ai_rule.quote ? ` — "${a.ai_rule.quote}"` : ''}` : s?.ai.label ? `${s.ai.label}${s.ai.text ? ` — ${s.ai.text}` : ''}` : s ? '언급 없음 (원문 확인 필요)' : NEED;
  const people = o.conditions.people || '1인';

  const clauses: string[] = [];
  if (o.include.clauses && a?.clauses.length) for (const x of a.clauses) clauses.push(`${x.topic}: "${x.quote}"`);
  else if (o.include.clauses && s) {
    if (s.copyright.text) clauses.push(`저작권: ${s.copyright.text}`);
    if (s.ai.text) clauses.push(`AI: ${s.ai.text}`);
  }
  const past = o.include.past ? c.links.filter((l) => l.kind === 'past') : [];

  const lines: string[] = [];
  lines.push('<role>');
  lines.push(`너는 공공기관 · 지자체 · 기업 영상 공모전의 심사와 기획을 함께 해 온 크리에이티브 디렉터다. 나는 20년 차 영상 제작 · 편집 · 모션그래픽 실무자이고 이번 작품을 ${people}으로 만든다. 기초 설명은 빼고 실무자 눈높이로 답해 줘.`);
  lines.push('</role>', '');
  lines.push('<contest>');
  lines.push(`오늘: ${kstDate(now)}`);
  lines.push(`공모전명: ${c.title || NEED}`);
  lines.push(`주최 / 주관: ${c.host || NEED} / ${av(a?.organizer) || (a ? '없음' : NEED)}`);
  lines.push(`공식 링크: ${official}`);
  if (c.url && c.official_url) lines.push(`정보 페이지: ${c.url}`);
  lines.push(`첨부: ${o.attachment.trim() || '없음'}`);
  lines.push(`분야: ${c.field || s?.field || NEED}`);
  if (a) lines.push(`주제 · 과제: ${av(a.theme) || NEED}`);
  lines.push(`응모 자격: ${av(a?.eligibility) || s?.target || NEED}`);
  lines.push(av(a?.apply_start) ? `접수: ${av(a?.apply_start)} ~ ${deadline}` : `접수 마감: ${deadline}`);
  lines.push(`발표: ${announce}`);
  lines.push(`시상: ${c.prize || NEED}`);
  if (a) {
    lines.push(`제출 방법: ${av(a.submit_method) || NEED}`);
    lines.push(`규격: ${a.specs.length ? a.specs.map((x) => `${x.item} ${x.value}(${x.required ? '필수' : '권장'})`).join(' / ') : NEED}`);
    lines.push(`파일명 규칙: ${av(a.filename_rule) || '공고에 없음'}`);
    if (a.documents.length) lines.push(`제출 서류: ${a.documents.map((x) => x.item).join(', ')}`);
    lines.push(`심사 기준 · 배점: ${a.judging.length ? a.judging.map((x) => `${x.item}${x.points ? ` ${x.points}` : ''}`).join(' / ') : NEED}`);
  }
  lines.push(`생성형 AI 규정: ${ai}`);
  if (clauses.length) lines.push(`확인할 조항 원문${a?.clauses.length ? '' : ' (레이더가 뽑은 문장 — 원문 대조 필요)'}: ${clauses.join(' / ')}`);
  if (a?.questions.length) lines.push(`주최에 물어볼 것: ${a.questions.join(' / ')}`);
  if (unknown.length) lines.push(`원문 확인 필요: ${unknown.join(', ')}`);
  if (o.include.summary && a?.summary) {
    lines.push('');
    lines.push(`공고 요약: ${a.summary}`);
  } else if (o.include.summary && s?.summary) {
    lines.push('');
    lines.push('레이더 요약 (공고 원문 확인 전 참고용):');
    lines.push(s.summary.replace(/\s*○\s*/g, '\n○ ').trim());
  }
  lines.push('</contest>', '');
  lines.push('<past_results>');
  if (past.length) for (const l of past) lines.push(`- ${l.label ? `${l.label}: ` : ''}${l.url}`);
  else lines.push('찾지 못함 — 웹 검색으로 지난 회차 수상작을 먼저 찾아 줘');
  if (o.include.memo && c.memo.trim()) lines.push(`내 메모: ${c.memo.trim()}`);
  lines.push('</past_results>', '');
  lines.push('<my_conditions>');
  const k = o.conditions;
  lines.push(`인원: ${people} / 쓸 수 있는 시간: ${k.time || NEED} / 예산: ${k.budget || NEED}`);
  lines.push(`도구: ${k.tools || NEED} / 촬영: ${k.shoot || NEED} / 선호 룩: ${k.look || NEED}`);
  lines.push('</my_conditions>', '');
  lines.push('<task>');
  lines.push('이번 답은 "분석"까지만 한다. **이번 답에서는 아이디어를 내지 마.** 아이디어는 분석이 끝난 뒤 다음 요청에서 따로 받는다.', '');
  lines.push('1. 사실 확인 — 공식 링크를 열 수 있으면 열어서 <contest>와 다른 점(정정 공고 · 마감 시각 · 규격 · 제출 방법)과 "원문 확인 필요" 항목을 표로 정리. 열지 못하면 "확인 못 함"이라고 쓰고 넘어가.');
  lines.push('2. 심사 기준 해석 — 배점 항목마다 점수를 받는 요소, 그리고 감점 · 실격 위험(규격 · 파일명 · AI 표기 · 자격).');
  lines.push('3. 지난 수상작 경향 — 링크를 볼 수 있으면 수상작의 형식 · 톤 · 길이 · 공통점과, 이번에 비어 있는 자리(차별화 기회). 볼 수 없으면 일반론이라고 밝히고 짧게.');
  lines.push('4. 브리프 — 위 1~3을 다음 단계(아이디어)가 그대로 기준으로 쓸 수 있게, 답의 맨 끝에 `## 브리프` 블록 하나로 10줄 이내 요약:');
  lines.push('   - 주최가 원하는 것 한 줄');
  lines.push('   - 점수 포인트 TOP3');
  lines.push('   - 감점 · 실격 위험');
  lines.push('   - 지난 수상작 공통점과 비어 있는 자리');
  lines.push('   - 규격 · 제출 핵심');
  lines.push('   - AI · 저작권 · 초상권 주의');
  lines.push(`   - ${people} 제작 조건에서 유리한 점 · 불리한 점`);
  lines.push('   - 아직 열려 있는 질문(원문 확인 필요)');
  lines.push('</task>', '');
  lines.push('<rules>');
  lines.push('- 공고에 없는 사실은 지어내지 마. 추정은 "추정", 불확실하면 "원문 확인 필요"로 표시.');
  lines.push('- 저작권 · 초상권 · 자격 해당 여부는 결론 내리지 말고 관련 조항과 주최 측에 물어볼 질문만 짚어 줘.');
  lines.push('- 생성형 AI 규정이 "금지"면 AI 생성에 기대는 안은 빼고, "명시 조건"이면 표기 방법까지 적어.');
  lines.push('- 이미지 · 영상 생성 프롬프트가 필요하면 영어로 쓰고 한글 해설을 붙여.');
  lines.push('- 형식: 소제목과 표 위주, 문장은 짧게.');
  lines.push('</rules>');
  return lines.join('\n');
}

/** 2차 — 발산(최소 N개) → 번호로 수렴. mode 'same' = 1차와 같은 대화, 'fresh' = 새 대화에 브리프만 붙임 */
export function buildIdeas(c: Contest, o: KickoffOptions, mode: 'same' | 'fresh' = 'same', now: Date | number = Date.now()): string {
  const n = Math.max(MIN_IDEAS, o.ideaCount);
  const k = o.conditions;
  const people = k.people || '1인';
  const frames = o.frames.length ? o.frames.join(' · ') : '서로 다른 사고 프레임 여러 개';
  const lines: string[] = [];
  if (mode === 'fresh') {
    const ai = c.analysis && c.analysis.ai_rule.status === 'found' ? c.analysis.ai_rule.value : c.sheet?.ai.label || NEED;
    lines.push('<role>');
    lines.push(`너는 공공기관 · 지자체 · 기업 영상 공모전의 심사와 기획을 함께 해 온 크리에이티브 디렉터다. 나는 20년 차 영상 제작 · 편집 · 모션그래픽 실무자이고 이번 작품을 ${people}으로 만든다. 기초 설명은 빼고 실무자 눈높이로 답해 줘.`);
    lines.push('</role>', '');
    lines.push('<contest>');
    lines.push(`오늘: ${kstDate(now)}`);
    lines.push(`공모전명: ${c.title || NEED}`);
    lines.push(`주최: ${c.host || NEED}`);
    lines.push(`마감: ${c.deadline_at ? `${formatKst(c.deadline_at)} KST` : NEED}`);
    lines.push(`시상: ${c.prize || NEED}`);
    lines.push(`생성형 AI 규정: ${ai}`);
    lines.push('</contest>', '');
    lines.push('<brief>');
    lines.push('(여기에 1차 답의 "## 브리프" 블록을 붙여넣기)');
    lines.push('</brief>', '');
    lines.push('<my_conditions>');
    lines.push(`인원: ${people} / 쓸 수 있는 시간: ${k.time || NEED} / 예산: ${k.budget || NEED}`);
    lines.push(`도구: ${k.tools || NEED} / 촬영: ${k.shoot || NEED} / 선호 룩: ${k.look || NEED}`);
    lines.push('</my_conditions>', '');
  }
  lines.push('<task>');
  lines.push(mode === 'same' ? '분석은 끝났다. 위 `## 브리프`를 기준으로, 이번에는 **아이디어 발산**만 한다. 분석을 다시 쓰지 마.' : '위 <brief>를 기준으로, 이번에는 **아이디어 발산**만 한다. 분석을 다시 쓰지 마.');
  lines.push('', `A. 발산 — 최소 ${n}개 (${n}개 미만이면 실패로 본다). ${frames}, 서로 다른 프레임을 부딪쳐라. 나에게 영감을 주는 게 목적이라 이 단계에서는 거르지도 평가하지도 말고, 현실성은 신경 쓰지 마.`);
  lines.push('   - 한 가지 결로 몰리지 말 것. 장르 · 톤 · 시점 · 형식(실사 / 모션그래픽 / 혼합 / 대사 없음 / 인터뷰 …)이 서로 달라야 하고, 그중 3개 이상은 심사위원이 "이런 걸 내도 되나" 싶을 만큼 도발적이어야 한다.');
  lines.push('   - 지난 수상작과 겹치는 안은 빼거나 "겹침 주의"로 표시.');
  lines.push('   각 안마다:');
  lines.push('   - 번호 · 제목 · 한 줄 로그라인');
  lines.push('   - 첫 3초 훅과 마지막 한 컷(장면을 눈에 보이게 묘사)');
  lines.push('   - 브리프의 어느 점수 포인트를 노리는지');
  lines.push('   - 영감 — 이 결의 연상 레퍼런스 1~2개(영화 · 광고 · 뮤직비디오 · 사진 · 아트의 장르나 작가, 모방 말고 결만)');
  lines.push(`   - ${people} 제작 난이도(촬영 · 생성형 AI · 모션그래픽 비중)와 예상 작업 시간`);
  lines.push('   - 망하는 이유 한 줄');
  lines.push('', `B. 수렴 — A를 다 쓴 뒤 맨 끝에, 안을 다시 쓰지 말고 **번호만으로** 3안을 골라 장단점 표(점수 매기지 말 것)로 비교하고 추천 1안과 이유. 3안 중 서로 가장 다른 2개는 "3컷 스케치(컷별 한 줄)"를 붙여 줘.`);
  lines.push('</task>', '');
  lines.push('<rules>');
  lines.push('- 공고에 없는 사실은 지어내지 마. 추정은 "추정"으로 표시.');
  lines.push('- 생성형 AI 규정이 "금지"면 AI 생성에 기대는 안은 빼고, "명시 조건"이면 표기 방법까지 적어.');
  lines.push('- 저작권 · 초상권은 결론 내리지 말고 확인할 점만 짚어 줘.');
  lines.push('- 형식: 안마다 짧은 소제목 + 불릿, 문장은 짧게. A가 B보다 항상 길고 풍부해야 한다.');
  lines.push('</rules>');
  return lines.join('\n');
}

/** 2차를 더 받고 싶을 때 — 같은 대화에서 이어 붙임 */
export function buildMoreIdeas(o: KickoffOptions): string {
  const rest = FRAMES.filter((f) => !o.frames.includes(f));
  const hint = rest.length ? `이번에는 ${rest.join(' · ')} 같은 프레임도 써서 ` : '이번에는 앞에서 쓰지 않은 결로 ';
  return `방금 낸 안과 겹치지 않게, ${hint}아이디어를 ${MIN_IDEAS}개 더 내 줘. 번호는 이어서 붙이고, 같은 형식(로그라인 · 훅과 마지막 컷 · 점수 포인트 · 영감 · 난이도 · 망하는 이유)으로. 이번에도 거르지 말고, 3개 이상은 더 도발적으로.`;
}

/** 3차 — 고른 안으로 1쪽 기획안 */
export function buildPlan(c: Contest): string {
  const deadline = c.deadline_at ? `${formatKst(c.deadline_at)} KST` : '마감 일시';
  return [
    '<task>',
    '( )안으로 간다. 바꾸고 싶은 점: (없으면 이 줄 지움)',
    '이 안으로 1쪽 기획안을 써 줘.',
    '',
    '1. 기획 의도 3줄 — 심사 기준 배점과 연결해서',
    '2. 구성 — 초 단위 타임라인 표 (시간 / 화면 / 자막 · 내레이션 / 소리)',
    '3. 제작 리스트 — 촬영 컷 · 생성 컷(영어 프롬프트 + 한글 해설) · 모션그래픽 요소 · 음원 · 폰트(상업적 이용 가능 여부 확인 칸 포함)',
    `4. 일정 — ${deadline}에서 거꾸로, 업로드 여유 24시간 포함`,
    '5. 제출 체크리스트 — 규격 · 파일명 · 서류 · AI 사용 표기 문구 초안',
    '6. 이 안이 망할 수 있는 지점과 미리 막는 방법',
    '</task>',
  ].join('\n');
}

/** 예전 이름 (2차였던 기획안) */
export const buildFollowup = buildPlan;

/** Claude 데스크톱 앱에 프롬프트를 채워 여는 링크 — 보내지는 않음 */
export function desktopLink(prompt: string): string | null {
  return prompt.length <= DESKTOP_LINK_LIMIT ? `claude://claude.ai/new?q=${encodeURIComponent(prompt)}` : null;
}

/* 내 제작 조건 · 선택값은 기기마다 기억 */
const KEY = 'entrydeck:kickoff';

export function loadKickoffOptions(): KickoffOptions {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) || 'null') as Partial<KickoffOptions> | null;
    if (!raw) return DEFAULT_OPTIONS;
    return {
      ...DEFAULT_OPTIONS,
      ideaCount: Math.max(MIN_IDEAS, Number(raw.ideaCount) || DEFAULT_OPTIONS.ideaCount),
      frames: Array.isArray(raw.frames) ? raw.frames.filter((f) => typeof f === 'string') : DEFAULT_OPTIONS.frames,
      include: { ...DEFAULT_OPTIONS.include, ...(raw.include || {}) },
      conditions: { ...DEFAULT_CONDITIONS, ...(raw.conditions || {}) },
    };
  } catch {
    return DEFAULT_OPTIONS;
  }
}

export function saveKickoffOptions(o: KickoffOptions) {
  const { attachment: _a, ...keep } = o; // 첨부 이름은 공모전마다 달라 저장하지 않음
  localStorage.setItem(KEY, JSON.stringify(keep));
}
