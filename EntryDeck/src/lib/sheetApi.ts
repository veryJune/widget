// 앱 → /api/sheet (서버가 시트 웹 앱을 대신 부름)
import type { RadarItem, RadarStatus } from '../types';
import { backend } from './backend';

async function call<T>(method: 'GET' | 'POST', query: Record<string, string> | null, body?: unknown): Promise<T> {
  const token = await backend.accessToken();
  const qs = query ? `?${new URLSearchParams(query)}` : '';
  let res: Response;
  try {
    res = await fetch(`/api/sheet${qs}`, {
      method,
      headers: {
        ...(token ? { authorization: `Bearer ${token}` } : {}),
        ...(body ? { 'content-type': 'application/json' } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new Error('서버에 연결하지 못했습니다. 인터넷 연결을 확인하세요.');
  }
  const data = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string; message?: string };
  if (!res.ok || data.ok === false) throw new Error(data.message || data.error || `시트 요청 실패 (${res.status})`);
  return data as T;
}

export interface SearchFilter {
  q?: string;
  fields?: string;
  minGrade?: string;
  classes?: string;
  maxDday?: string;
  minScore?: string;
  onlyNew?: boolean;
  notInApp?: boolean;
}

export const sheetApi = {
  status: () => call<RadarStatus>('GET', { action: 'status' }),
  pending: () => call<{ harvested: boolean; message: string; items: RadarItem[] }>('GET', { action: 'pending' }),
  search: (f: SearchFilter) => {
    const q: Record<string, string> = { action: 'search', limit: '100' };
    if (f.q) q.q = f.q;
    if (f.fields) q.fields = f.fields;
    if (f.minGrade) q.minGrade = f.minGrade;
    if (f.classes) q.classes = f.classes;
    if (f.maxDday) q.maxDday = f.maxDday;
    if (f.minScore) q.minScore = f.minScore;
    if (f.onlyNew) q.onlyNew = '1';
    if (f.notInApp) q.notInApp = '1';
    return call<{ total: number; items: RadarItem[] }>('GET', q);
  },
  /** 공고 원문 전체까지 담은 한 건 (시트가 올콘 상세를 그 자리에서 읽음) */
  item: (id: string) => call<{ item: RadarItem }>('GET', { action: 'item', id }),
  ack: (ids: string[]) => call<{ acked: number }>('POST', null, { action: 'ack', ids }),
};
