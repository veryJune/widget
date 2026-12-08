// 공고 분석 — Gemini 무료 API 창구. 키는 서버 환경변수에만 둠.
//  POST /api/analyze  { prompt: string }  →  { ok, text, model, used, cap, usage }
//
// 무료 범위를 넘지 않게 하는 장치 (이 순서가 중요함)
//  1) 로그인 확인 · 환경변수 · 프롬프트 검사를 모두 통과해야 다음으로 감
//  2) Supabase 카운터(ct_ai_take)에서 하루 한도 칸을 먼저 가져옴 — 못 가져오면(한도 소진 · 함수 없음 · 오류) Gemini를 부르지 않음
//  3) Gemini는 딱 1번만 부름. 실패해도 재시도 · 칸 반환 없음(보수적으로 센다)
//  하루 기준은 구글 한도가 풀리는 태평양 시간 자정 (SQL 함수 안에서 계산)
// 설정: GEMINI_API_KEY (Sensitive) · GEMINI_MODEL (AI Studio에서 무료로 쓰는 모델 이름) · GEMINI_DAILY_CAP (하루 최대 호출 수)
import type { IncomingMessage, ServerResponse } from 'node:http';

export class AnalyzeError extends Error {
  constructor(message: string, public status = 502) {
    super(message);
  }
}

const GEMINI_HOST = 'https://generativelanguage.googleapis.com';
/** 프롬프트 최대 글자 수 (공고 원문 + 안내문). 넘으면 부르지 않음 */
export const MAX_PROMPT_CHARS = 40_000;
/** 요청 본문 최대 바이트 (한글은 글자당 3바이트쯤) */
const MAX_BODY_BYTES = 200_000;
/** 생각 토큰까지 합쳐 잘리지 않도록 넉넉히 */
const MAX_OUTPUT_TOKENS = 16_384;
/** vercel.json 의 maxDuration(60초)보다 짧게 */
const GEMINI_TIMEOUT_MS = 50_000;
export const DEFAULT_CAP = 5;
export const HARD_CAP = 200;

/** 하루 한도: 비우면 낮은 기본값, 0 이하 · 숫자 아님 = 꺼짐, 너무 크면 상한으로 */
export function dailyCap(raw: string | undefined): number {
  const text = (raw ?? '').trim();
  if (!text) return DEFAULT_CAP;
  const n = Math.floor(Number(text));
  if (!Number.isFinite(n) || n <= 0) return 0;
  return Math.min(n, HARD_CAP);
}

interface GeminiConfig {
  key: string;
  model: string;
  cap: number;
}

function config(env: NodeJS.ProcessEnv = process.env): GeminiConfig {
  const key = (env.GEMINI_API_KEY || '').trim();
  const model = (env.GEMINI_MODEL || '').trim().replace(/^models\//, '');
  if (!key) throw new AnalyzeError('서버에 GEMINI_API_KEY 환경변수가 없습니다. (Vercel → Settings → Environment Variables, Production)', 503);
  if (!model) throw new AnalyzeError('서버에 GEMINI_MODEL 환경변수가 없습니다. Google AI Studio에서 무료로 쓸 수 있는 모델 이름을 복사해 넣으세요.', 503);
  if (!/^[A-Za-z0-9._-]{1,80}$/.test(model)) throw new AnalyzeError('GEMINI_MODEL 형식이 올바르지 않습니다. (예: 모델 이름만, 공백 · 슬래시 없이)', 503);
  const cap = dailyCap(env.GEMINI_DAILY_CAP);
  if (cap <= 0) throw new AnalyzeError('GEMINI_DAILY_CAP이 0 이하(또는 숫자가 아님)라 자동 분석이 꺼져 있습니다.', 403);
  return { key, model, cap };
}

/** 로그인한 사용자만. 통과하면 Supabase 호출에 다시 쓸 Authorization 값을 돌려줌 */
async function authorize(auth: string | undefined, env: NodeJS.ProcessEnv): Promise<{ sbUrl: string; sbKey: string; auth: string }> {
  const sbUrl = (env.VITE_SUPABASE_URL || '').replace(/\/$/, '');
  const sbKey = env.VITE_SUPABASE_KEY || '';
  if (!sbUrl || !sbKey) throw new AnalyzeError('체험 모드 배포에서는 자동 분석을 쓸 수 없습니다. 한도 카운터가 Supabase에 있어요.', 403);
  if (!auth) throw new AnalyzeError('로그인이 필요합니다.', 401);
  let r: Response;
  try {
    r = await fetch(`${sbUrl}/auth/v1/user`, { headers: { apikey: sbKey, authorization: auth } });
  } catch {
    throw new AnalyzeError('인증 서버에 연결하지 못했습니다.', 502);
  }
  if (!r.ok) throw new AnalyzeError('로그인이 만료되었습니다. 다시 로그인하세요.', 401);
  return { sbUrl, sbKey, auth };
}

/** 오늘 한도에서 한 칸을 가져옴. 못 가져오면 예외 → Gemini 를 부르지 않음 */
async function takeQuota(a: { sbUrl: string; sbKey: string; auth: string }, cap: number): Promise<number> {
  let r: Response;
  try {
    r = await fetch(`${a.sbUrl}/rest/v1/rpc/ct_ai_take`, {
      method: 'POST',
      headers: { apikey: a.sbKey, authorization: a.auth, 'content-type': 'application/json' },
      body: JSON.stringify({ p_cap: cap }),
    });
  } catch {
    throw new AnalyzeError('한도 카운터에 연결하지 못해 Gemini를 부르지 않았습니다.', 503);
  }
  if (!r.ok) {
    throw new AnalyzeError('한도 카운터를 쓸 수 없어 Gemini를 부르지 않았습니다. (supabase/schema.sql 의 ct_ai_usage · ct_ai_take 를 적용했는지 확인)', 503);
  }
  const n = await r.json().catch(() => null);
  if (typeof n !== 'number' || !Number.isInteger(n)) throw new AnalyzeError('한도 카운터 응답을 읽지 못해 Gemini를 부르지 않았습니다.', 503);
  if (n < 0) throw new AnalyzeError(`오늘 자동 분석 한도(${cap}회)를 다 썼어요. 내일 다시 쓰거나 ‘분석 프롬프트 복사’(Claude)로 이어가세요.`, 429);
  return n;
}

export interface GeminiResult {
  text: string;
  usage: { prompt?: number; output?: number; thoughts?: number; total?: number };
}

const KEY_LIKE = /AIza[0-9A-Za-z_-]{20,}/g;
const clip = (t: string, n = 160) => t.replace(KEY_LIKE, '[키]').replace(/\s+/g, ' ').trim().slice(0, n);

/** Gemini 를 1번만 부름 (재시도 없음) */
async function callGemini(prompt: string, cfg: GeminiConfig): Promise<GeminiResult> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), GEMINI_TIMEOUT_MS);
  let res: Response;
  try {
    res = await fetch(`${GEMINI_HOST}/v1beta/models/${encodeURIComponent(cfg.model)}:generateContent`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-goog-api-key': cfg.key },
      body: JSON.stringify({
        contents: [{ role: 'user', parts: [{ text: prompt }] }],
        generationConfig: { responseMimeType: 'application/json', temperature: 0.1, maxOutputTokens: MAX_OUTPUT_TOKENS },
      }),
      signal: ctrl.signal,
    });
  } catch (e) {
    if ((e as Error).name === 'AbortError') throw new AnalyzeError('Gemini가 50초 안에 답하지 않았습니다. 한도 1칸은 사용된 것으로 셉니다.', 504);
    throw new AnalyzeError('Gemini에 연결하지 못했습니다. 한도 1칸은 사용된 것으로 셉니다.', 502);
  } finally {
    clearTimeout(timer);
  }

  const raw = await res.text();
  let json: Record<string, unknown> = {};
  try {
    json = JSON.parse(raw);
  } catch {
    /* 아래에서 상태 코드로 처리 */
  }
  if (!res.ok) {
    const msg = clip(String((json.error as { message?: string } | undefined)?.message || ''));
    if (res.status === 429) throw new AnalyzeError('Gemini 무료 한도(분당 또는 하루)에 걸렸어요. 잠시 뒤 다시 하거나 ‘분석 프롬프트 복사’(Claude)로 이어가세요. 결제가 연결되지 않은 키라 과금은 없습니다.', 429);
    if (res.status === 404) throw new AnalyzeError('Gemini가 모델을 찾지 못했어요. GEMINI_MODEL을 AI Studio의 모델 이름과 맞춰 주세요.', 502);
    if (res.status === 400 && /api key/i.test(msg)) throw new AnalyzeError('GEMINI_API_KEY가 올바르지 않습니다.', 502);
    if (res.status === 401 || res.status === 403) throw new AnalyzeError(`Gemini가 키를 거부했어요(${res.status}). 키 · 사용 권한 · 지역을 확인하세요. ${msg}`.trim(), 502);
    throw new AnalyzeError(`Gemini 응답 ${res.status}${msg ? ` — ${msg}` : ''}`, 502);
  }

  const block = (json.promptFeedback as { blockReason?: string } | undefined)?.blockReason;
  if (block) throw new AnalyzeError(`Gemini가 요청을 막았어요(${block}). 공고 원문을 확인하거나 Claude로 분석하세요.`, 502);
  const cand = (json.candidates as { finishReason?: string; content?: { parts?: { text?: unknown }[] } }[] | undefined)?.[0];
  const text = (cand?.content?.parts || []).map((p) => (typeof p.text === 'string' ? p.text : '')).join('');
  if (cand?.finishReason === 'MAX_TOKENS') throw new AnalyzeError('Gemini의 답이 길어서 중간에 잘렸어요. 이 공고는 ‘분석 프롬프트 복사’(Claude)로 분석하세요.', 502);
  if (!text.trim()) throw new AnalyzeError(`Gemini가 빈 답을 줬어요${cand?.finishReason ? `(${cand.finishReason})` : ''}. Claude로 분석하세요.`, 502);
  if (cand?.finishReason && cand.finishReason !== 'STOP') throw new AnalyzeError(`Gemini가 답을 끝까지 쓰지 못했어요(${cand.finishReason}). Claude로 분석하세요.`, 502);

  const u = (json.usageMetadata || {}) as Record<string, number>;
  return { text, usage: { prompt: u.promptTokenCount, output: u.candidatesTokenCount, thoughts: u.thoughtsTokenCount, total: u.totalTokenCount } };
}

export interface AnalyzeOutput extends GeminiResult {
  model: string;
  used: number;
  cap: number;
}

/** 검사 → 한도 칸 → Gemini 1번. 순서를 바꾸지 말 것 */
export async function runAnalyze(auth: string | undefined, body: unknown, env: NodeJS.ProcessEnv = process.env): Promise<AnalyzeOutput> {
  const session = await authorize(auth, env);
  const cfg = config(env);
  const prompt = body && typeof body === 'object' ? (body as { prompt?: unknown }).prompt : undefined;
  if (typeof prompt !== 'string' || !prompt.trim()) throw new AnalyzeError('분석할 내용이 비어 있습니다.', 400);
  if (prompt.length > MAX_PROMPT_CHARS) {
    throw new AnalyzeError(`프롬프트가 ${prompt.length.toLocaleString()}자예요. 자동 분석은 ${MAX_PROMPT_CHARS.toLocaleString()}자까지 — 공고 원문을 줄이거나 Claude로 분석하세요.`, 413);
  }
  const used = await takeQuota(session, cfg.cap);
  const result = await callGemini(prompt, cfg);
  return { ...result, model: cfg.model, used, cap: cfg.cap };
}

/* ---------------- HTTP ---------------- */

function send(res: ServerResponse, status: number, body: unknown) {
  res.statusCode = status;
  res.setHeader('content-type', 'application/json; charset=utf-8');
  res.setHeader('cache-control', 'no-store');
  res.end(JSON.stringify(body));
}

async function readBody(req: IncomingMessage): Promise<unknown> {
  const pre = (req as IncomingMessage & { body?: unknown }).body; // Vercel 이 미리 읽은 경우
  if (pre && typeof pre === 'object') return pre;
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req) {
    size += (chunk as Buffer).length;
    if (size > MAX_BODY_BYTES) throw new AnalyzeError('요청이 너무 큽니다. 공고 원문을 줄여 주세요.', 413);
    chunks.push(chunk as Buffer);
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}');
  } catch {
    throw new AnalyzeError('요청을 읽지 못했습니다.', 400);
  }
}

export async function handleAnalyze(req: IncomingMessage, res: ServerResponse) {
  try {
    if (req.method !== 'POST') throw new AnalyzeError('POST 로만 부를 수 있습니다.', 405);
    const body = await readBody(req);
    const out = await runAnalyze(req.headers.authorization, body);
    return send(res, 200, { ok: true, ...out });
  } catch (e) {
    const err = e instanceof AnalyzeError ? e : new AnalyzeError('자동 분석 중 알 수 없는 오류가 났어요.', 500);
    return send(res, err.status, { ok: false, error: err.message });
  }
}

export default function handler(req: IncomingMessage, res: ServerResponse) {
  return handleAnalyze(req, res);
}
