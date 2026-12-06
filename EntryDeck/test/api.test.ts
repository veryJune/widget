import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { radarRequest } from '../api/sheet';

const URL_OK = 'https://script.google.com/macros/s/AKfyTEST/exec';

describe('api/sheet → 시트 웹 앱', () => {
  const calls: { url: string; init?: RequestInit }[] = [];
  beforeEach(() => {
    process.env.RADAR_URL = URL_OK;
    process.env.RADAR_TOKEN = ' tok123 \n';
    calls.length = 0;
    vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
      calls.push({ url, init });
      return new Response(JSON.stringify({ ok: true, items: [] }), { status: 200 });
    });
  });
  afterEach(() => vi.unstubAllGlobals());

  it('GET: 토큰은 서버가 붙이고, 검색 조건은 허용한 것만 넘김', async () => {
    await radarRequest('GET', { action: 'search', q: '숏폼', minGrade: 'B', token: 'evil', evil: '1' });
    const u = new URL(calls[0].url);
    expect(u.origin + u.pathname).toBe(URL_OK);
    expect(u.searchParams.get('token')).toBe('tok123');
    expect(u.searchParams.get('q')).toBe('숏폼');
    expect(u.searchParams.get('minGrade')).toBe('B');
    expect(u.searchParams.has('evil')).toBe(false);
  });
  it('POST ack: 숫자 ID만, 본문에 토큰', async () => {
    await radarRequest('POST', { action: 'ack', ids: ['545061', 'x;drop', 600001] });
    const body = JSON.parse(String(calls[0].init?.body));
    expect(body).toEqual({ token: 'tok123', action: 'ack', ids: ['545061', '600001'] });
    expect(calls[0].init?.redirect).toBe('follow');
  });
  it('모르는 동작 · 다른 주소는 거절', async () => {
    await expect(radarRequest('GET', { action: 'ack' })).rejects.toThrow('알 수 없는');
    await expect(radarRequest('POST', { action: 'search' })).rejects.toThrow('알 수 없는');
    process.env.RADAR_URL = 'https://evil.example.com/exec';
    await expect(radarRequest('GET', { action: 'status' })).rejects.toThrow('Apps Script');
  });
  it('구글 로그인 HTML 이 오면 배포 권한 안내', async () => {
    vi.stubGlobal('fetch', async () => new Response('<html>로그인</html>', { status: 200 }));
    await expect(radarRequest('GET', { action: 'status' })).rejects.toThrow('모든 사용자');
  });
  it('토큰 불일치 안내', async () => {
    vi.stubGlobal('fetch', async () => new Response(JSON.stringify({ ok: false, error: 'unauthorized' }), { status: 200 }));
    await expect(radarRequest('GET', { action: 'status' })).rejects.toThrow('RADAR_TOKEN');
  });
});
