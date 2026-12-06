// Supabase 저장소 — StealBook · MoodGrid 와 같은 프로젝트의 ct_ 표
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { Contest, ContestEvent } from '../../types';
import type { Backend, Session } from './types';

const CONTEST_COLUMNS = [
  'id', 'title', 'host', 'alcon_id', 'source', 'url', 'official_url', 'field', 'stage', 'outcome',
  'deadline_at', 'deadline_time_known', 'announce_at', 'prize', 'next_action', 'next_due', 'progress',
  'memo', 'sheet', 'status_changed_at', 'touched_at', 'created_at', 'updated_at', 'deleted_at',
] as const;

function check<T>(res: { data: T; error: { message: string } | null }): T {
  if (res.error) throw new Error(res.error.message);
  return res.data;
}

function toRow(c: Contest, userId: string): Record<string, unknown> {
  const row: Record<string, unknown> = { user_id: userId };
  for (const k of CONTEST_COLUMNS) row[k] = c[k];
  return row;
}

function fromRow(r: Record<string, unknown>): Contest {
  const c = {} as Record<string, unknown>;
  for (const k of CONTEST_COLUMNS) c[k] = r[k];
  c.progress = Number(r.progress) || 0;
  c.title = (r.title as string) || '';
  c.next_action = (r.next_action as string) || '';
  c.memo = (r.memo as string) || '';
  c.prize = (r.prize as string) || '';
  return c as unknown as Contest;
}

export function createSupabaseBackend(url: string, key: string): Backend {
  const sb: SupabaseClient = createClient(url, key, {
    auth: { persistSession: true, autoRefreshToken: true, storageKey: 'entrydeck-auth' },
  });
  const toSession = (s: { user: { id: string; email?: string } } | null): Session | null => (s ? { userId: s.user.id, email: s.user.email } : null);
  let userId = '';
  const me = async () => {
    if (userId) return userId;
    const { data } = await sb.auth.getSession();
    userId = data.session?.user.id || '';
    if (!userId) throw new Error('로그인이 필요합니다.');
    return userId;
  };

  return {
    mode: 'cloud',
    async session() {
      const { data } = await sb.auth.getSession();
      return toSession(data.session);
    },
    async signIn(email, password) {
      const { data, error } = await sb.auth.signInWithPassword({ email, password });
      if (error) {
        if (/invalid login/i.test(error.message)) throw new Error('이메일 또는 비밀번호가 맞지 않습니다.');
        throw new Error(error.message);
      }
      userId = data.session?.user.id || '';
      return toSession(data.session)!;
    },
    async signOut() {
      userId = '';
      await sb.auth.signOut();
    },
    onAuth(cb) {
      const { data } = sb.auth.onAuthStateChange((_e, s) => {
        userId = s?.user.id || '';
        cb(toSession(s));
      });
      return () => data.subscription.unsubscribe();
    },
    async fetchContests() {
      const rows = check(await sb.from('ct_contests').select('*').order('created_at', { ascending: false }).limit(2000));
      return (rows as Record<string, unknown>[]).map(fromRow);
    },
    async saveContests(list) {
      if (!list.length) return;
      const uid = await me();
      check(await sb.from('ct_contests').upsert(list.map((c) => toRow(c, uid))));
    },
    async fetchEvents(contestId) {
      const rows = check(await sb.from('ct_events').select('*').eq('contest_id', contestId).order('at', { ascending: false }).limit(200));
      return rows as unknown as ContestEvent[];
    },
    async addEvents(events) {
      if (!events.length) return;
      const uid = await me();
      check(await sb.from('ct_events').insert(events.map((e) => ({ ...e, user_id: uid }))));
    },
    async accessToken() {
      const { data } = await sb.auth.getSession();
      return data.session?.access_token || null;
    },
  };
}
