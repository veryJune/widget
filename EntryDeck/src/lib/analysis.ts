// 공고 분석 — 프롬프트 왕복 (결정 4 = B, PLAN 4-2)
// 앱이 분석 프롬프트를 만들고 → 내 Claude 구독에서 돌린 뒤 → 돌아온 JSON을 붙여 넣으면 칸을 채움. API 비용 없음.
import type { Contest } from '../types';
import { endOfDayKst, formatKst } from './dates';
import { safeUrl } from './util';

export type FieldStatus = 'found' | 'not_in_notice' | 'unreadable';

/** 값 + 근거 원문 + 상태 — "공고에 없음"과 "읽기 실패"를 구분 */
export interface AField {
  value: string;
  quote: string;
  status: FieldStatus;
}

export interface Analysis {
  title: AField;
  host: AField;
  organizer: AField;
  official_url: AField;
  theme: AField;
  eligibility: AField;
  apply_start: AField;
  deadline: AField;
  announce: AField;
  announce_method: AField;
  announce_where: AField;
  prize: AField;
  submit_method: AField;
  filename_rule: AField;
  ai_rule: AField;
  specs: { item: string; value: string; required: boolean; quote: string }[];
  documents: { item: string; quote: string }[];
  judging: { item: string; points: string; quote: string }[];
  clauses: { topic: string; quote: string }[];
  summary: string;
  questions: string[];
  analyzed_at: string;
  /** 어떻게 분석했는가 — 비어 있으면 붙여 넣은 답(Claude), 'gemini:모델이름'이면 자동 분석 */
  by?: string;
}

export const FIELD_LABEL: Record<keyof Analysis & string, string> = {
  title: '공모전명',
  host: '주최',
  organizer: '주관',
  official_url: '공식 링크',
  theme: '주제 · 과제',
  eligibility: '응모 자격',
  apply_start: '접수 시작',
  deadline: '접수 마감',
  announce: '발표',
  announce_method: '발표 방법',
  announce_where: '발표 장소',
  prize: '시상',
  submit_method: '제출 방법',
  filename_rule: '파일명 규칙',
  ai_rule: '생성형 AI 규정',
  specs: '규격',
  documents: '제출 서류',
  judging: '심사 기준',
  clauses: '확인할 조항',
  summary: '요약',
  questions: '주최에 물어볼 것',
  analyzed_at: '분석 시각',
  by: '분석 방식',
};

export const SCALAR_KEYS = ['title', 'host', 'organizer', 'official_url', 'theme', 'eligibility', 'apply_start', 'deadline', 'announce', 'announce_method', 'announce_where', 'prize', 'submit_method', 'filename_rule', 'ai_rule'] as const;
export type ScalarKey = (typeof SCALAR_KEYS)[number];

/* ---------------- 프롬프트 ---------------- */

const SCHEMA = `{
  "title":           {"value": "", "quote": "", "status": "found"},
  "host":            {"value": "주최", "quote": "", "status": "found"},
  "organizer":       {"value": "주관 (없으면 빈칸)", "quote": "", "status": "found"},
  "official_url":    {"value": "주최 공식 공고 · 접수 페이지 URL", "quote": "", "status": "found"},
  "theme":           {"value": "주제 · 과제 한두 줄", "quote": "", "status": "found"},
  "eligibility":     {"value": "나이 · 지역 · 개인/팀(최대 인원) · 중복 응모 · 기수상작 제외", "quote": "", "status": "found"},
  "apply_start":     {"value": "YYYY-MM-DD", "quote": "", "status": "found"},
  "deadline":        {"value": "YYYY-MM-DDTHH:mm (시각이 공고에 없으면 YYYY-MM-DD)", "quote": "", "status": "found"},
  "announce":        {"value": "최종 발표 YYYY-MM-DD 또는 YYYY-MM-DDTHH:mm", "quote": "", "status": "found"},
  "announce_method": {"value": "홈페이지 공지 | 개별 연락 | SNS | 시상식 현장 | 기타", "quote": "", "status": "found"},
  "announce_where":  {"value": "발표 게시판 URL 또는 설명", "quote": "", "status": "found"},
  "prize":           {"value": "총상금 · 1등 상금 · 시상 내역 요약", "quote": "", "status": "found"},
  "submit_method":   {"value": "접수 방법 (이메일 · 구글폼 · 홈페이지 · 유튜브 업로드 등)", "quote": "", "status": "found"},
  "filename_rule":   {"value": "지정 파일명 규칙", "quote": "", "status": "found"},
  "ai_rule":         {"value": "허용 | 명시 조건 | 금지 | 필수 | 언급 없음", "quote": "", "status": "found"},
  "specs":     [{"item": "길이", "value": "60초 이내", "required": true, "quote": ""}],
  "documents": [{"item": "참가신청서", "quote": ""}],
  "judging":   [{"item": "창의성", "points": "30", "quote": ""}],
  "clauses":   [{"topic": "저작권 | 2차 이용 | 초상권 | 음원 · 폰트 | 생성형 AI | 미발표작 | 기타", "quote": "공고 문장 그대로"}],
  "summary":   "무엇을 / 누가 / 어떻게 — 3줄",
  "questions": ["공고만으로 판단이 안 돼 주최에 물어볼 질문"]
}`;

/** mode 'api' = 파일 첨부 · 웹 검색이 없는 자동 분석(Gemini). 기본 'claude' 문구는 그대로 */
export function buildAnalysisPrompt(c: Contest, noticeText: string, mode: 'claude' | 'api' = 'claude'): string {
  const known: string[] = [];
  if (c.title) known.push(`공모전명: ${c.title}`);
  if (c.host) known.push(`주최: ${c.host}`);
  if (c.official_url) known.push(`공식 링크: ${c.official_url}`);
  if (c.url) known.push(`정보 페이지: ${c.url}`);
  if (c.deadline_at) known.push(`마감(레이더 · 날짜만 확인): ${formatKst(c.deadline_at, false)}`);
  if (c.sheet?.summary) known.push(`레이더 요약: ${c.sheet.summary}`);
  const text = noticeText.trim();

  return [
    '<role>',
    '너는 공모전 공고문을 정확하게 읽어 구조화하는 검토자다. 해석하거나 기획하지 말고 공고에 적힌 것만 옮겨.',
    '</role>',
    '',
    '<source>',
    mode === 'api'
      ? '아래 <notice>의 공고 원문만 읽어. 파일 첨부 · 웹 검색 · 링크 열기는 쓸 수 없어. <known>의 링크를 열어 본 것처럼 쓰지 말고, 원문에 없는 값은 추측하지 말고 빈칸 + not_in_notice로 둬.'
      : text
      ? '아래 <notice>의 공고 원문을 읽어. 같이 첨부한 파일(PDF · 포스터 이미지)이 있으면 그것도 읽고, 둘이 다르면 첨부 파일을 따르고 questions에 차이를 적어.'
      : '이 메시지에 첨부한 공고 파일(PDF · 포스터 이미지)을 읽어. 첨부가 없으면 아래 공식 링크 · 정보 페이지를 웹 검색 도구로 열어 읽고, 정정 공고가 있는지도 확인해.',
    '</source>',
    '',
    '<known>',
    '앱이 이미 알고 있는 값 (검증 전 — 공고와 다르면 공고를 따름):',
    ...(known.length ? known : ['없음']),
    '</known>',
    ...(text ? ['', '<notice>', text, '</notice>'] : []),
    '',
    '<output>',
    '아래 모양의 JSON 하나만 ```json 코드 블록으로 답해. 앞뒤 설명은 쓰지 마.',
    SCHEMA,
    '</output>',
    '',
    '<rules>',
    '- 모든 날짜 · 시각은 한국 시간(KST). 연도가 안 적혀 있으면 공고 맥락으로 정하고 quote에 원문을 남겨.',
    '- quote에는 근거가 된 공고 문장을 고치지 말고 그대로 (길면 핵심 한 문장).',
    '- status: 공고에서 찾았으면 "found", 공고에 없으면 "not_in_notice"(value는 빈칸), 글자가 흐리거나 잘려 못 읽었으면 "unreadable".',
    '- 공고에 없는 값을 추측해서 채우지 마. 빈칸으로 두고 status로 표시.',
    '- specs는 영상이면 길이 · 해상도 · 화면비 · 파일 형식 · 용량 · 자막 · 로고/엔딩 삽입, 글 · 이미지면 분량 · 크기 · 형식. 항목마다 필수(true)인지 권장(false)인지.',
    '- clauses는 저작권 귀속 · 2차 이용 · 초상권 · 음원/폰트 · 생성형 AI · 미발표작 요건 문장을 요약하지 말고 원문 그대로. 판단은 하지 마.',
    '</rules>',
  ].join('\n');
}

/* ---------------- 돌아온 답 읽기 ---------------- */

const STATUS = new Set<FieldStatus>(['found', 'not_in_notice', 'unreadable']);

function s(v: unknown): string {
  if (typeof v === 'string') return v.trim();
  if (typeof v === 'number' || typeof v === 'boolean') return String(v);
  return '';
}

function field(v: unknown): AField {
  if (v && typeof v === 'object' && !Array.isArray(v)) {
    const o = v as Record<string, unknown>;
    const value = s(o.value);
    const st = s(o.status) as FieldStatus;
    return { value, quote: s(o.quote), status: STATUS.has(st) ? st : value ? 'found' : 'not_in_notice' };
  }
  const value = s(v);
  return { value, quote: '', status: value ? 'found' : 'not_in_notice' };
}

function list<T>(v: unknown, map: (o: Record<string, unknown>) => T | null): T[] {
  if (!Array.isArray(v)) return [];
  const out: T[] = [];
  for (const x of v.slice(0, 60)) {
    const o = typeof x === 'string' ? { item: x, quote: x } : x && typeof x === 'object' ? (x as Record<string, unknown>) : null;
    const m = o ? map(o) : null;
    if (m) out.push(m);
  }
  return out;
}

/** 저장된 값 · 붙여 넣은 값을 같은 모양으로 */
export function normalizeAnalysis(raw: unknown, analyzedAt?: string): Analysis | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const o = raw as Record<string, unknown>;
  const a = {} as Analysis;
  for (const k of SCALAR_KEYS) a[k] = field(o[k]);
  a.specs = list(o.specs, (x) => (s(x.item) || s(x.value) ? { item: s(x.item), value: s(x.value), required: x.required === true || s(x.required) === 'true' || s(x.required) === '필수', quote: s(x.quote) } : null));
  a.documents = list(o.documents, (x) => (s(x.item) ? { item: s(x.item), quote: s(x.quote) } : null));
  a.judging = list(o.judging, (x) => (s(x.item) ? { item: s(x.item), points: s(x.points), quote: s(x.quote) } : null));
  a.clauses = list(o.clauses, (x) => (s(x.quote) ? { topic: s(x.topic) || '기타', quote: s(x.quote) } : null));
  a.summary = s(o.summary);
  a.questions = Array.isArray(o.questions) ? o.questions.map(s).filter(Boolean).slice(0, 20) : [];
  a.analyzed_at = analyzedAt || s(o.analyzed_at) || new Date().toISOString();
  const by = s(o.by);
  if (by) a.by = by.slice(0, 80);
  const found = SCALAR_KEYS.filter((k) => a[k].status === 'found').length + a.specs.length + a.judging.length;
  return found ? a : null;
}

/** Claude 답(코드 블록 · 앞뒤 말 포함 가능)에서 JSON을 꺼내 읽음 */
export function parseAnalysisReply(reply: string, now = new Date()): { ok: true; analysis: Analysis } | { ok: false; error: string } {
  const text = reply.trim();
  if (!text) return { ok: false, error: 'Claude의 답을 붙여 넣어 주세요.' };
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
  let body = fenced ? fenced[1] : text;
  const start = body.indexOf('{');
  const end = body.lastIndexOf('}');
  if (start < 0) return { ok: false, error: 'JSON을 찾지 못했어요. 답 전체(코드 블록 포함)를 붙여 넣어 주세요.' };
  if (end <= start) return { ok: false, error: 'JSON이 끝나지 않았어요. 답이 중간에 잘리지 않았는지 보세요 (Claude에게 "이어서"라고 하면 마저 써 줘요).' };
  body = body.slice(start, end + 1);
  let raw: unknown;
  try {
    raw = JSON.parse(body);
  } catch {
    try {
      // 흔한 실수 보정: 끝 쉼표 · 둥근 따옴표
      raw = JSON.parse(body.replace(/,\s*([}\]])/g, '$1').replace(/[“”]/g, '"'));
    } catch (e) {
      return { ok: false, error: `JSON 형식이 깨져 있어요 (${(e as Error).message}). 답이 중간에 잘리지 않았는지 보세요.` };
    }
  }
  const analysis = normalizeAnalysis(raw, now.toISOString());
  if (!analysis) return { ok: false, error: '읽을 수 있는 칸이 하나도 없어요. 분석 프롬프트로 받은 답인지 확인해 주세요.' };
  return { ok: true, analysis };
}

/* ---------------- 근거 문장 검증 (자동 분석용) ---------------- */

/** 띄어쓰기 · 문장부호 · 목록 기호 차이는 무시하고 비교하기 위한 정리 */
function squash(t: string): string {
  return t.normalize('NFKC').toLowerCase().replace(/[\s\u200b○●◎※▶▷■□◆◇·•・\-–—~:,.'"“”‘’()\[\]【】<>《》「」『』*#]/g, '');
}

/** Change.key → 분석 칸 (칸에 바로 들어가는 값만) */
export const CHANGE_FIELD: Record<Change['key'], ScalarKey> = {
  title: 'title',
  host: 'host',
  official_url: 'official_url',
  deadline: 'deadline',
  announce_at: 'announce',
  announce_method: 'announce_method',
  announce_url: 'announce_where',
  prize: 'prize',
};

export interface QuoteCheck {
  /** 값이 있는데 근거 문장(또는 값 자체)을 공고 원문에서 못 찾은 칸 — 자동으로 체크하지 말 것 */
  unverified: ScalarKey[];
  /** 인용이 원문에 없는 확인할 조항 · 규격 · 심사 · 서류 수 */
  badItems: number;
  checkedItems: number;
}

/** 모델이 적은 quote 가 실제 공고에 있는지 확인. 없으면 지어냈거나 고쳐 쓴 것이라 사람이 봐야 함 */
export function verifyQuotes(a: Analysis, notice: string): QuoteCheck {
  const hay = squash(notice);
  const has = (t: string) => {
    const x = squash(t);
    return x.length > 0 && hay.includes(x);
  };
  const unverified: ScalarKey[] = [];
  for (const k of SCALAR_KEYS) {
    const f = a[k];
    if (f.status !== 'found' || !f.value) continue;
    // 근거 문장이 있으면 그것이, 없으면 값 자체가 원문에 있어야 함 (요약해 쓴 값은 확인 필요로 남음)
    if (!(f.quote ? has(f.quote) : has(f.value))) unverified.push(k);
  }
  let bad = 0;
  let checked = 0;
  const check = (quote: string) => {
    if (!quote) return;
    checked++;
    if (!has(quote)) bad++;
  };
  a.clauses.forEach((x) => check(x.quote));
  a.specs.forEach((x) => check(x.quote));
  a.judging.forEach((x) => check(x.quote));
  a.documents.forEach((x) => check(x.quote));
  return { unverified, badItems: bad, checkedItems: checked };
}

/* ---------------- 공모전 칸에 반영 ---------------- */

/** "2026-12-16T18:00" · "2026.12.16 18:00" · "2026-12-16" → ISO (KST). 시각 없으면 timeKnown=false */
export function parseKstDateTime(value: string, endOfDay: boolean): { iso: string; timeKnown: boolean } | null {
  const m = value.match(/(\d{4})\s*[-./년]\s*(\d{1,2})\s*[-./월]\s*(\d{1,2})\s*일?(?:\s*(?:T|\([^)]*\))?\s*(\d{1,2})\s*[:시]\s*(\d{2})?)?/);
  if (!m) return null;
  const ymd = `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`;
  if (Number.isNaN(Date.parse(`${ymd}T00:00:00+09:00`))) return null;
  if (m[4] === undefined) return { iso: endOfDay ? endOfDayKst(ymd) : new Date(Date.parse(`${ymd}T09:00:00+09:00`)).toISOString(), timeKnown: false };
  let h = Number(m[4]);
  let min = Number(m[5] || 0);
  if (h === 24 && min === 0) {
    h = 23;
    min = 59;
  }
  if (h > 23 || min > 59) return null;
  return { iso: new Date(Date.parse(`${ymd}T${String(h).padStart(2, '0')}:${String(min).padStart(2, '0')}:00+09:00`)).toISOString(), timeKnown: true };
}

export interface Change {
  key: 'title' | 'host' | 'official_url' | 'deadline' | 'announce_at' | 'announce_method' | 'announce_url' | 'prize';
  label: string;
  from: string;
  to: string;
  patch: Partial<Contest>;
  /** 기본으로 체크할지 — 비어 있거나 더 정확한 값일 때 */
  suggested: boolean;
}

export function proposeChanges(c: Contest, a: Analysis): Change[] {
  const out: Change[] = [];
  const val = (k: ScalarKey) => (a[k].status === 'found' ? a[k].value : '');
  const push = (ch: Change) => {
    if (ch.to && ch.to !== ch.from) out.push(ch);
  };

  push({ key: 'title', label: '공모전명', from: c.title, to: val('title'), patch: { title: val('title') }, suggested: !c.title || c.source === 'paste' });
  push({ key: 'host', label: '주최', from: c.host, to: val('host'), patch: { host: val('host') }, suggested: !c.host });
  const official = safeUrl(val('official_url'));
  if (official) push({ key: 'official_url', label: '공식 링크', from: c.official_url, to: official, patch: { official_url: official }, suggested: !c.official_url });

  const dl = val('deadline') ? parseKstDateTime(val('deadline'), true) : null;
  if (dl) {
    const sameDay = c.deadline_at && formatKst(c.deadline_at, false) === formatKst(dl.iso, false);
    push({
      key: 'deadline',
      label: dl.timeKnown ? '접수 마감 (시각 확인됨)' : '접수 마감',
      from: c.deadline_at ? `${formatKst(c.deadline_at)}${c.deadline_time_known ? '' : ' (시각 미확인)'}` : '',
      to: formatKst(dl.iso),
      patch: { deadline_at: dl.iso, deadline_time_known: dl.timeKnown },
      suggested: !c.deadline_at || (dl.timeKnown && !c.deadline_time_known) || !sameDay,
    });
  }
  const an = val('announce') ? parseKstDateTime(val('announce'), false) : null;
  if (an) push({ key: 'announce_at', label: '발표', from: c.announce_at ? formatKst(c.announce_at) : '', to: an.timeKnown ? formatKst(an.iso) : formatKst(an.iso, false), patch: { announce_at: an.iso }, suggested: !c.announce_at });
  push({ key: 'announce_method', label: '발표 방법', from: c.announce_method, to: val('announce_method'), patch: { announce_method: val('announce_method') }, suggested: !c.announce_method });
  const where = safeUrl(val('announce_where'));
  if (where) push({ key: 'announce_url', label: '발표 링크', from: c.announce_url, to: where, patch: { announce_url: where }, suggested: !c.announce_url });
  push({ key: 'prize', label: '상금 · 혜택', from: c.prize, to: val('prize'), patch: { prize: val('prize') }, suggested: !c.prize });
  return out;
}

/** 공고에서 못 찾았거나 못 읽은 칸 */
export function missingFields(a: Analysis): { notInNotice: string[]; unreadable: string[] } {
  const notInNotice: string[] = [];
  const unreadable: string[] = [];
  for (const k of SCALAR_KEYS) {
    if (a[k].status === 'not_in_notice') notInNotice.push(FIELD_LABEL[k]);
    if (a[k].status === 'unreadable') unreadable.push(FIELD_LABEL[k]);
  }
  return { notInNotice, unreadable };
}

/** 붙여 넣은 공고 원문에서 제목 · 링크 짐작 (분석 전 임시) */
export function guessFromNotice(text: string): { title: string; url: string } {
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const title = (lines.find((l) => /공모|대회|모집|챌린지|콘테스트|어워드/.test(l) && l.length <= 80) || lines[0] || '').replace(/^[#*\s]+/, '').slice(0, 80);
  const url = text.match(/https?:\/\/[^\s<>"')\]]+/)?.[0] || '';
  return { title, url: safeUrl(url) || '' };
}
