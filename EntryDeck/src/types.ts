// EntryDeck 데이터 모양
import type { Analysis } from './lib/analysis';

/** 6단계 상태 파이프라인 (PLAN 3-1) */
export type Stage = 'inbox' | 'review' | 'todo' | 'doing' | 'waiting' | 'done';

/** '끝' 단계의 결과 */
export type Outcome = 'won' | 'lost' | 'gave_up' | 'missed';

export type Source = 'sheet' | 'paste' | 'manual';

/** 제출 체크리스트 한 줄 */
export interface CheckItem {
  id: string;
  text: string;
  done: boolean;
}

/** 저장해 둔 링크 — 지난 회차 결과 · 수상작(past), 기획 대화(plan), 참고(ref) */
export type LinkKind = 'past' | 'plan' | 'ref';
export interface SavedLink {
  id: string;
  kind: LinkKind;
  url: string;
  label: string;
  at: string;
}

/** 시트(레이더)에서 온 원본 — 앱은 이 값을 그대로 믿지 않고 참고 · 분석 입력으로만 씀 */
export interface SheetSnapshot {
  alconId: string;
  title: string;
  host: string;
  hostGrade: string;
  field: string;
  target: string;
  endDate: string | null; // YYYY-MM-DD
  classification: string;
  reason: string;
  score: number;
  keywords: string[];
  benefit: string;
  ai: { label: string; text: string };
  copyright: { labels: string[]; text: string };
  summary: string;
  url: string;
  officialUrl: string;
  memo: string;
  /** 사용자가 '앱 마감일이 다른 건 알고 있음'이라고 넘긴 시트 마감일 */
  endAck?: string;
  fetchedAt: string; // ISO
}

export interface Contest {
  id: string;
  title: string;
  host: string;
  /** 올콘ID — 시트에서 온 공모전의 중복 방지 키 */
  alcon_id: string | null;
  source: Source;
  url: string; // 원문(올콘 등)
  official_url: string;
  field: string;
  stage: Stage;
  outcome: Outcome | null;
  /** 접수 마감 (ISO, KST 기준으로 계산) */
  deadline_at: string | null;
  /** 마감 시각을 공고에서 확인했는가 (시트는 날짜만 줌) */
  deadline_time_known: boolean;
  announce_at: string | null;
  /** 발표 방법 — 홈페이지 공지 · 개별 연락 · SNS … */
  announce_method: string;
  /** 이번 회차 발표가 올라오는 곳 (게시판 링크) */
  announce_url: string;
  prize: string;
  next_action: string;
  next_due: string | null; // YYYY-MM-DD
  progress: number; // 0~100
  memo: string;
  checklist: CheckItem[];
  links: SavedLink[];
  /** 제출 증빙 — 접수번호 · 확인 메일 · 캡처 위치 */
  receipt: string;
  /** 붙여 넣은 공고 원문 (분석 입력) */
  notice_text: string;
  /** 공고 분석 결과 — 프롬프트 왕복으로 받은 JSON (PLAN 4-2) */
  analysis: Analysis | null;
  sheet: SheetSnapshot | null;
  status_changed_at: string;
  touched_at: string;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
}

export type EventKind = 'created' | 'imported' | 'stage' | 'edit' | 'note';

export interface ContestEvent {
  id: string;
  contest_id: string;
  kind: EventKind;
  text: string;
  at: string;
}

/** 레이더 API 항목 (radar/README.md 6장) */
export interface RadarItem {
  id: string;
  title: string;
  host: string;
  hostGrade: string;
  field: string;
  target: string;
  endDate: string | null;
  dday: number | null;
  status: string;
  classification: string;
  reason: string;
  score: number;
  keywords: string[];
  isNew: boolean;
  benefit: string;
  ai: { label: string; text: string };
  copyright: { labels: string[]; text: string };
  summary: string;
  /** 시트가 상세를 직접 읽어 보낸 공고 원문 전체(없으면 summary만) */
  fullText?: string;
  url: string;
  officialUrl: string;
  memo: string;
  firstSeen: string | null;
  lastSeen: string | null;
  detailChecked: string;
  detailCheckedAt: string | null;
  missing: boolean;
  app: { status: string; tab: string; checkedAt: string | null; ackAt: string | null; memo: string } | null;
}

export interface RadarStatus {
  ok: boolean;
  version: string;
  lastRun: string | null;
  health: string;
  warnings: string;
  collected: number;
  pending: number;
  inApp: number;
  now: string;
}
