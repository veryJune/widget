import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AnalyzeError, DEFAULT_CAP, HARD_CAP, MAX_PROMPT_CHARS, dailyCap, runAnalyze } from '../api/analyze';
import { buildAnalysisPrompt, CHANGE_FIELD, normalizeAnalysis, parseAnalysisReply, proposeChanges, verifyQuotes } from '../src/lib/analysis';
import { contest } from './fixtures';

const SB = 'https://proj.supabase.co';
const GEMINI = 'generativelanguage.googleapis.com';
const REPLY_JSON = JSON.stringify({
  title: { value: '서울 로컬브랜드 AI 숏폼 공모전', quote: '서울 로컬브랜드 AI 숏폼 공모전', status: 'found' },
  deadline: { value: '2026-12-09T18:00', quote: '접수기간: 11.20 ~ 12.9 18:00', status: 'found' },
  specs: [{ item: '길이', value: '15~60초', required: true, quote: '15~60초 세로형' }],
  clauses: [{ topic: '저작권', quote: '수상작의 저작재산권은 주최에 귀속된다.' }],
});

type Calls = { url: string; init?: RequestInit }[];
let calls: Calls;
const count = (needle: string) => calls.filter((c) => c.url.includes(needle)).length;

/** 가짜 서버: Supabase 로그인 · 한도 카운터 · Gemini 응답을 상황별로 바꿔 끼움 */
function stub(o: { auth?: number; rpc?: () => Response; gemini?: () => Response | Promise<Response> } = {}) {
  vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
    calls.push({ url, init });
    if (url.includes('/auth/v1/user')) return new Response('{}', { status: o.auth ?? 200 });
    if (url.includes('/rpc/ct_ai_take')) return (o.rpc ?? (() => new Response('1', { status: 200 })))();
    if (url.includes(GEMINI)) {
      return (o.gemini ?? (() => new Response(JSON.stringify({ candidates: [{ finishReason: 'STOP', content: { parts: [{ text: REPLY_JSON }] } }], usageMetadata: { promptTokenCount: 10, candidatesTokenCount: 20, totalTokenCount: 30 } }), { status: 200 })))();
    }
    throw new Error('예상 밖 호출 ' + url);
  });
}

const env = (extra: Record<string, string> = {}) =>
  ({ VITE_SUPABASE_URL: SB, VITE_SUPABASE_KEY: 'sb_pub', GEMINI_API_KEY: 'AIzaTESTKEYTESTKEYTESTKEY1', GEMINI_MODEL: 'flash-test', GEMINI_DAILY_CAP: '6', ...extra }) as NodeJS.ProcessEnv;
const BODY = { prompt: '공고 원문 …' };
const AUTH = 'Bearer user-jwt';

beforeEach(() => {
  calls = [];
});
afterEach(() => vi.unstubAllGlobals());

describe('자동 분석(Gemini) — 하루 한도를 넘지 않게: 못 막으면 Gemini를 부르지 않음', () => {
  it('정상: 로그인 확인 → 한도 칸 → Gemini 1번 (순서 고정), 키는 헤더로만', async () => {
    stub();
    const r = await runAnalyze(AUTH, BODY, env());
    expect(calls.map((c) => (c.url.includes('/auth/') ? 'auth' : c.url.includes('/rpc/') ? 'rpc' : 'gemini'))).toEqual(['auth', 'rpc', 'gemini']);
    expect(r).toMatchObject({ model: 'flash-test', used: 1, cap: 6 });
    expect(r.text).toBe(REPLY_JSON);
    const g = calls[2];
    expect(g.url).toContain('/models/flash-test:generateContent');
    expect(g.url).not.toContain('AIza');
    expect((g.init?.headers as Record<string, string>)['x-goog-api-key']).toBe('AIzaTESTKEYTESTKEYTESTKEY1');
    expect(String(g.init?.body)).not.toContain('AIza');
    // 카운터에는 사용자 로그인 값과 한도를 넘김
    const rpc = calls[1];
    expect((rpc.init?.headers as Record<string, string>).authorization).toBe(AUTH);
    expect(JSON.parse(String(rpc.init?.body))).toEqual({ p_cap: 6 });
  });

  it('오늘 한도 소진(카운터가 -1) → 429, Gemini 호출 0회', async () => {
    stub({ rpc: () => new Response('-1', { status: 200 }) });
    await expect(runAnalyze(AUTH, BODY, env())).rejects.toMatchObject({ status: 429 });
    expect(count(GEMINI)).toBe(0);
  });

  it.each([
    ['카운터 함수가 없음(404)', () => new Response('{"code":"PGRST202"}', { status: 404 })],
    ['카운터 오류(500)', () => new Response('boom', { status: 500 })],
    ['카운터가 숫자가 아닌 답', () => new Response('{"x":1}', { status: 200 })],
    ['카운터가 소수', () => new Response('1.5', { status: 200 })],
  ])('%s → 503, Gemini 호출 0회', async (_name, rpc) => {
    stub({ rpc });
    await expect(runAnalyze(AUTH, BODY, env())).rejects.toMatchObject({ status: 503 });
    expect(count(GEMINI)).toBe(0);
  });

  it('카운터 연결 실패(네트워크 오류) → 503, Gemini 호출 0회', async () => {
    vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
      calls.push({ url, init });
      if (url.includes('/auth/')) return new Response('{}', { status: 200 });
      if (url.includes('/rpc/')) throw new Error('ECONNRESET');
      throw new Error('Gemini 를 부르면 안 됨');
    });
    await expect(runAnalyze(AUTH, BODY, env())).rejects.toMatchObject({ status: 503 });
    expect(count(GEMINI)).toBe(0);
  });

  it('로그인 안 함 · 만료 · 체험 모드(Supabase 없음) → 한도 칸도 Gemini도 0회', async () => {
    stub();
    await expect(runAnalyze(undefined, BODY, env())).rejects.toMatchObject({ status: 401 });
    stub({ auth: 401 });
    await expect(runAnalyze(AUTH, BODY, env())).rejects.toMatchObject({ status: 401 });
    stub();
    await expect(runAnalyze(AUTH, BODY, env({ VITE_SUPABASE_URL: '', VITE_SUPABASE_KEY: '' }))).rejects.toMatchObject({ status: 403 });
    expect(count('/rpc/')).toBe(0);
    expect(count(GEMINI)).toBe(0);
  });

  it.each([
    ['키 없음', { GEMINI_API_KEY: '' }],
    ['모델 없음', { GEMINI_MODEL: '' }],
    ['모델 이름에 슬래시 · 점점', { GEMINI_MODEL: '../x/y' }],
    ['한도 0', { GEMINI_DAILY_CAP: '0' }],
    ['한도 음수', { GEMINI_DAILY_CAP: '-3' }],
    ['한도가 숫자 아님', { GEMINI_DAILY_CAP: 'many' }],
  ])('설정 문제(%s) → 한도 칸도 Gemini도 0회', async (_name, extra) => {
    stub();
    await expect(runAnalyze(AUTH, BODY, env(extra))).rejects.toBeInstanceOf(AnalyzeError);
    expect(count('/rpc/')).toBe(0);
    expect(count(GEMINI)).toBe(0);
  });

  it('프롬프트가 비었거나 너무 김 → 한도 칸도 Gemini도 0회', async () => {
    stub();
    await expect(runAnalyze(AUTH, { prompt: '   ' }, env())).rejects.toMatchObject({ status: 400 });
    await expect(runAnalyze(AUTH, {}, env())).rejects.toMatchObject({ status: 400 });
    await expect(runAnalyze(AUTH, { prompt: 'x'.repeat(MAX_PROMPT_CHARS + 1) }, env())).rejects.toMatchObject({ status: 413 });
    expect(count('/rpc/')).toBe(0);
    expect(count(GEMINI)).toBe(0);
  });

  it('Gemini가 429 → 그대로 429, 재시도 없이 Gemini 호출은 1회뿐 (칸은 돌려주지 않음)', async () => {
    stub({ gemini: () => new Response(JSON.stringify({ error: { message: 'quota exceeded' } }), { status: 429 }) });
    await expect(runAnalyze(AUTH, BODY, env())).rejects.toMatchObject({ status: 429 });
    expect(count(GEMINI)).toBe(1);
    expect(count('/rpc/')).toBe(1);
  });

  it('답이 잘림(MAX_TOKENS) · 차단 · 빈 답 → 안내 + 재시도 없음', async () => {
    const cut = { candidates: [{ finishReason: 'MAX_TOKENS', content: { parts: [{ text: '{"title": {' }] } }] };
    stub({ gemini: () => new Response(JSON.stringify(cut), { status: 200 }) });
    await expect(runAnalyze(AUTH, BODY, env())).rejects.toThrow('잘렸어요');
    stub({ gemini: () => new Response(JSON.stringify({ promptFeedback: { blockReason: 'SAFETY' } }), { status: 200 }) });
    await expect(runAnalyze(AUTH, BODY, env())).rejects.toThrow('막았어요');
    stub({ gemini: () => new Response(JSON.stringify({ candidates: [{ finishReason: 'STOP', content: { parts: [] } }] }), { status: 200 }) });
    await expect(runAnalyze(AUTH, BODY, env())).rejects.toThrow('빈 답');
    expect(count(GEMINI)).toBe(3);
  });

  it('Gemini 오류 메시지에 키처럼 보이는 글이 있으면 가려서 돌려줌 · 모델 못 찾음 안내', async () => {
    stub({ gemini: () => new Response(JSON.stringify({ error: { message: 'bad key AIzaSyABCDEFGHIJKLMNOPQRSTUVWXYZ123456' } }), { status: 500 }) });
    const err = (await runAnalyze(AUTH, BODY, env()).catch((e) => e)) as AnalyzeError;
    expect(err.message).not.toContain('AIza');
    stub({ gemini: () => new Response('{}', { status: 404 }) });
    await expect(runAnalyze(AUTH, BODY, env())).rejects.toThrow('GEMINI_MODEL');
  });

  it('Gemini 연결 실패 → 502, 재시도 없음', async () => {
    vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
      calls.push({ url, init });
      if (url.includes('/auth/')) return new Response('{}', { status: 200 });
      if (url.includes('/rpc/')) return new Response('2', { status: 200 });
      throw new Error('ECONNRESET');
    });
    await expect(runAnalyze(AUTH, BODY, env())).rejects.toMatchObject({ status: 502 });
    expect(count(GEMINI)).toBe(1);
  });

  it('모델 이름 앞의 models/ 는 떼어 줌', async () => {
    stub();
    await runAnalyze(AUTH, BODY, env({ GEMINI_MODEL: 'models/flash-test' }));
    expect(calls[2].url).toContain('/models/flash-test:generateContent');
  });
});

describe('dailyCap', () => {
  it('비면 낮은 기본값 · 0 이하 · 숫자 아님은 꺼짐 · 너무 크면 상한', () => {
    expect(dailyCap(undefined)).toBe(DEFAULT_CAP);
    expect(dailyCap('  ')).toBe(DEFAULT_CAP);
    expect(dailyCap('8')).toBe(8);
    expect(dailyCap('7.9')).toBe(7);
    expect(dailyCap('0')).toBe(0);
    expect(dailyCap('-1')).toBe(0);
    expect(dailyCap('abc')).toBe(0);
    expect(dailyCap('99999')).toBe(HARD_CAP);
  });
});

/* ---------------- 앱 쪽 ---------------- */

const NOTICE = '○ 공모 개요 - 서울 로컬브랜드 AI 숏폼 공모전  ○ 접수기간: 11.20 ~ 12.9 18:00  ○ 규격 - 15~60초 세로형 숏폼  ○ 수상작의 저작재산권은 주최에 귀속된다.';

describe('자동 분석 프롬프트 · 근거 문장 검증', () => {
  it('api 모드: 파일 첨부 · 웹 검색 · 링크 열기를 요구하지 않고, 기본(claude) 모드는 그대로', () => {
    const c = contest({ title: 'T', url: 'https://example.org/a', official_url: 'https://example.org/b' });
    const api = buildAnalysisPrompt(c, '원문 내용', 'api');
    expect(api).toContain('<notice>\n원문 내용\n</notice>');
    expect(api).not.toMatch(/첨부한 파일|웹 검색 도구/);
    expect(api).toContain('열어 본 것처럼 쓰지 말고');
    expect(buildAnalysisPrompt(c, '원문 내용')).toBe(buildAnalysisPrompt(c, '원문 내용', 'claude'));
    expect(buildAnalysisPrompt(c, '원문 내용')).toContain('첨부한 파일(PDF · 포스터 이미지)');
    expect(buildAnalysisPrompt(c, '')).toContain('웹 검색 도구');
  });

  it('verifyQuotes: 띄어쓰기 · 기호 차이는 넘기고, 원문에 없는 근거는 잡음', () => {
    const r = parseAnalysisReply(REPLY_JSON);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const ok = verifyQuotes(r.analysis, NOTICE);
    expect(ok.unverified).toEqual([]);
    expect(ok.badItems).toBe(0);
    expect(ok.checkedItems).toBe(2);

    // 공고에 없는 문장을 지어낸 경우
    const fake = parseAnalysisReply(
      JSON.stringify({
        title: { value: '지어낸 공모전', quote: '지어낸 공모전 공고문', status: 'found' },
        prize: { value: '총 1억원', quote: '', status: 'found' }, // 근거도 없고 값도 원문에 없음
        host: { value: '', quote: '', status: 'not_in_notice' },
        deadline: { value: '2026-12-09T18:00', quote: '접수기간: 11.20 ~ 12.9 18:00', status: 'found' },
        clauses: [{ topic: '저작권', quote: '저작권은 모두 참가자에게 귀속' }],
      }),
    );
    expect(fake.ok).toBe(true);
    if (!fake.ok) return;
    const bad = verifyQuotes(fake.analysis, NOTICE);
    expect(bad.unverified.sort()).toEqual(['prize', 'title']);
    expect(bad.badItems).toBe(1);
  });

  it('근거 칸이 비어도 값 자체가 원문에 있으면 통과, 값이 없는 칸(not_in_notice)은 검사하지 않음', () => {
    const r = parseAnalysisReply(JSON.stringify({ title: { value: '서울 로컬브랜드 AI 숏폼 공모전', quote: '', status: 'found' }, host: { value: '', quote: '', status: 'not_in_notice' } }));
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(verifyQuotes(r.analysis, NOTICE).unverified).toEqual([]);
  });

  it('CHANGE_FIELD: 제안되는 모든 칸이 분석 칸과 연결됨 · by 는 저장 때 유지', () => {
    const c = contest({ title: '', host: '' });
    const r = parseAnalysisReply(REPLY_JSON);
    if (!r.ok) throw new Error('parse');
    const a = { ...r.analysis, by: 'gemini:flash-test' };
    for (const ch of proposeChanges(c, a)) expect(CHANGE_FIELD[ch.key]).toBeTruthy();
    expect(normalizeAnalysis(JSON.parse(JSON.stringify(a)))?.by).toBe('gemini:flash-test');
    expect(normalizeAnalysis({ title: { value: 'x', status: 'found', quote: '' } })?.by).toBeUndefined();
  });
});
