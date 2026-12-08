// 앱 → /api/analyze (서버가 Gemini 무료 API를 대신 부름. 키 · 하루 한도는 서버가 지킴)
import { backend } from './backend';

export interface AiAnalyzeResult {
  text: string;
  model: string;
  /** 오늘 몇 번째 호출인지 · 하루 한도 */
  used: number;
  cap: number;
  usage?: { prompt?: number; output?: number; thoughts?: number; total?: number };
}

export async function aiAnalyze(prompt: string): Promise<AiAnalyzeResult> {
  const token = await backend.accessToken();
  let res: Response;
  try {
    res = await fetch('/api/analyze', {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) },
      body: JSON.stringify({ prompt }),
    });
  } catch {
    throw new Error('서버에 연결하지 못했습니다. 인터넷 연결을 확인하세요.');
  }
  const data = (await res.json().catch(() => ({}))) as Partial<AiAnalyzeResult> & { ok?: boolean; error?: string };
  if (!res.ok || data.ok === false || typeof data.text !== 'string') throw new Error(data.error || `자동 분석 실패 (${res.status})`);
  return data as AiAnalyzeResult;
}
