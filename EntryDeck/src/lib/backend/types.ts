import type { Contest, ContestEvent } from '../../types';

export interface Session {
  userId: string;
  email?: string;
}

/**
 * 저장소 교체 지점 (MoodGrid 와 같은 구조)
 *  - cloud: Supabase (로그인 · 여러 기기 동기화) — ct_ 표
 *  - local: 이 브라우저에만 저장하는 체험 모드 (Supabase 환경변수가 없을 때)
 */
export interface Backend {
  mode: 'cloud' | 'local';
  session(): Promise<Session | null>;
  signIn(email: string, password: string): Promise<Session>;
  signOut(): Promise<void>;
  onAuth(cb: (s: Session | null) => void): () => void;

  fetchContests(): Promise<Contest[]>;
  saveContests(list: Contest[]): Promise<void>;
  fetchEvents(contestId: string): Promise<ContestEvent[]>;
  addEvents(events: ContestEvent[]): Promise<void>;

  accessToken(): Promise<string | null>;
}
