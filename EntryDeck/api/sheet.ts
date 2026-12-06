// 레이더 시트(Apps Script 웹 앱) 창구 — 토큰은 서버에만 둠
//  GET  /api/sheet?action=status | pending | search&… | item&id=
//  POST /api/sheet  { action: 'ack', ids: [...] }
// 웹 앱 사용법: EntryDeck/radar/README.md 6장
import type { IncomingMessage, ServerResponse } from 'node:http';

const SEARCH_KEYS = ['q', 'fields', 'grades', 'minGrade', 'classes', 'minDday', 'maxDday', 'minScore', 'onlyNew', 'notInApp', 'limit', 'full'];
const GET_ACTIONS = new Set(['status', 'pending', 'search', 'item']);

export class RadarError extends Error {
  constructor(message: string, public status = 502) {
    super(message);
  }
}

function config() {
  const url = (process.env.RADAR_URL || '').trim();
  const token = (process.env.RADAR_TOKEN || '').replace(/\s+/g, '');
  if (!url || !token) throw new RadarError('서버에 RADAR_URL · RADAR_TOKEN 환경변수가 없습니다.', 500);
  if (!/^https:\/\/script\.google(?:usercontent)?\.com\//.test(url)) throw new RadarError('RADAR_URL 은 Apps Script 웹 앱 주소(https://script.google.com/…/exec)여야 합니다.', 500);
  return { url, token };
}

async function readJson(res: Response): Promise<Record<string, unknown>> {
  const text = await res.text();
  try {
    return JSON.parse(text);
  } catch {
    // 권한 · 배포 문제면 구글 로그인 HTML 이 옴
    throw new RadarError(/<html/i.test(text) ? '시트 웹 앱이 JSON 대신 웹 페이지를 돌려줬습니다. 배포의 액세스 권한이 "모든 사용자"인지 확인하세요.' : '시트 응답을 읽지 못했습니다.');
  }
}

/** 레이더 호출 (Vercel 함수와 로컬 개발 서버가 함께 씀) */
export async function radarRequest(method: 'GET' | 'POST', params: Record<string, unknown>): Promise<Record<string, unknown>> {
  const { url, token } = config();
  const action = String(params.action || 'status');
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 25_000);
  try {
    let res: Response;
    if (method === 'GET') {
      if (!GET_ACTIONS.has(action)) throw new RadarError('알 수 없는 요청입니다.', 400);
      const q = new URLSearchParams({ token, action });
      if (action === 'search') for (const k of SEARCH_KEYS) if (params[k] !== undefined && params[k] !== '') q.set(k, String(params[k]));
      if (action === 'item') q.set('id', String(params.id || ''));
      if (action === 'pending') q.set('full', '1');
      res = await fetch(`${url}?${q}`, { redirect: 'follow', signal: ctrl.signal });
    } else {
      if (action !== 'ack') throw new RadarError('알 수 없는 요청입니다.', 400);
      const ids = (Array.isArray(params.ids) ? params.ids : []).map(String).filter((id) => /^\d{1,12}$/.test(id)).slice(0, 200);
      if (!ids.length) throw new RadarError('보낼 올콘ID가 없습니다.', 400);
      // 웹 앱은 POST 뒤 리디렉션 → fetch 가 GET 으로 따라가 결과를 받음
      res = await fetch(url, {
        method: 'POST',
        redirect: 'follow',
        headers: { 'content-type': 'text/plain;charset=utf-8' },
        body: JSON.stringify({ token, action: 'ack', ids }),
        signal: ctrl.signal,
      });
    }
    if (!res.ok) throw new RadarError(`시트 웹 앱 응답 ${res.status}`);
    const body = await readJson(res);
    if (body.ok === false && body.error === 'unauthorized') throw new RadarError('시트 토큰이 맞지 않습니다 (RADAR_TOKEN 확인).', 502);
    return body;
  } catch (e) {
    if (e instanceof RadarError) throw e;
    if ((e as Error).name === 'AbortError') throw new RadarError('시트 웹 앱이 25초 안에 답하지 않았습니다.', 504);
    throw new RadarError('시트 웹 앱에 연결하지 못했습니다.');
  } finally {
    clearTimeout(timer);
  }
}

function send(res: ServerResponse, status: number, body: unknown) {
  res.statusCode = status;
  res.setHeader('content-type', 'application/json; charset=utf-8');
  res.setHeader('cache-control', 'no-store');
  res.end(JSON.stringify(body));
}

async function readBody(req: IncomingMessage): Promise<Record<string, unknown>> {
  const pre = (req as IncomingMessage & { body?: unknown }).body; // Vercel 이 미리 읽은 경우
  if (pre && typeof pre === 'object') return pre as Record<string, unknown>;
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req) {
    size += (chunk as Buffer).length;
    if (size > 64_000) throw new RadarError('요청이 너무 큽니다.', 413);
    chunks.push(chunk as Buffer);
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}');
  } catch {
    throw new RadarError('요청을 읽지 못했습니다.', 400);
  }
}

/** 로그인한 사용자만 (Supabase 를 쓰지 않는 체험 배포에서는 막음 — 시트 토큰이 공개 창구가 되지 않게) */
async function authorize(req: IncomingMessage): Promise<void> {
  const sbUrl = process.env.VITE_SUPABASE_URL;
  const sbKey = process.env.VITE_SUPABASE_KEY;
  if (!sbUrl || !sbKey) throw new RadarError('체험 모드 배포에서는 시트를 쓸 수 없습니다. Supabase 를 연결하세요.', 403);
  const auth = req.headers.authorization;
  if (!auth) throw new RadarError('로그인이 필요합니다.', 401);
  let r: Response;
  try {
    r = await fetch(`${sbUrl.replace(/\/$/, '')}/auth/v1/user`, { headers: { apikey: sbKey, authorization: auth } });
  } catch {
    throw new RadarError('인증 서버에 연결하지 못했습니다.', 502);
  }
  if (!r.ok) throw new RadarError('로그인이 만료되었습니다. 다시 로그인하세요.', 401);
}

export async function handleSheet(req: IncomingMessage, res: ServerResponse, opts: { skipAuth?: boolean } = {}) {
  try {
    if (!opts.skipAuth) await authorize(req);
    if (req.method === 'POST') return send(res, 200, await radarRequest('POST', await readBody(req)));
    const params = Object.fromEntries(new URL(req.url || '', 'http://localhost').searchParams);
    return send(res, 200, await radarRequest('GET', params));
  } catch (e) {
    const err = e instanceof RadarError ? e : new RadarError(String((e as Error)?.message || e), 500);
    return send(res, err.status, { ok: false, error: err.message });
  }
}

export default function handler(req: IncomingMessage, res: ServerResponse) {
  return handleSheet(req, res);
}
