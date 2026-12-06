// 체험 모드: 이 브라우저(localStorage)에만 저장
import type { Contest, ContestEvent } from '../../types';
import type { Backend } from './types';
import { normalizeContest } from '../contest';

const KEY_CONTESTS = 'entrydeck:contests';
const KEY_EVENTS = 'entrydeck:events';

function read<T>(key: string): T[] {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T[]) : [];
  } catch {
    return [];
  }
}

function write(key: string, value: unknown) {
  localStorage.setItem(key, JSON.stringify(value));
}

export function createLocalBackend(): Backend {
  return {
    mode: 'local',
    async session() {
      return { userId: 'local' };
    },
    async signIn() {
      return { userId: 'local' };
    },
    async signOut() {},
    onAuth() {
      return () => {};
    },
    async fetchContests() {
      return read<Record<string, unknown>>(KEY_CONTESTS).map(normalizeContest);
    },
    async saveContests(list) {
      const all = new Map(read<Contest>(KEY_CONTESTS).map((c) => [c.id, c]));
      for (const c of list) all.set(c.id, c);
      write(KEY_CONTESTS, [...all.values()]);
    },
    async fetchEvents(contestId) {
      return read<ContestEvent>(KEY_EVENTS)
        .filter((e) => e.contest_id === contestId)
        .sort((a, b) => b.at.localeCompare(a.at));
    },
    async addEvents(events) {
      const all = read<ContestEvent>(KEY_EVENTS).concat(events);
      write(KEY_EVENTS, all.slice(-3000)); // 체험 모드는 최근 기록만
    },
    async accessToken() {
      return null;
    },
  };
}
