// 6단계 상태와 결과 (PLAN 3-1)
import type { Outcome, Stage } from '../types';

export const STAGES: { id: Stage; label: string; hint: string }[] = [
  { id: 'inbox', label: '수신함', hint: '들어왔고 아직 안 봄' },
  { id: 'review', label: '검토', hint: '지원할지 판단 중' },
  { id: 'todo', label: '할 것', hint: '하기로 함, 시작 전' },
  { id: 'doing', label: '작업 중', hint: '제작 중 — 동시에 3개까지' },
  { id: 'waiting', label: '결과 대기', hint: '제출 완료, 발표 기다림' },
  { id: 'done', label: '끝', hint: '수상 · 낙선 · 포기 · 놓침' },
];

export const STAGE_LABEL: Record<Stage, string> = Object.fromEntries(STAGES.map((s) => [s.id, s.label])) as Record<Stage, string>;

export const OUTCOMES: { id: Outcome; label: string }[] = [
  { id: 'won', label: '수상' },
  { id: 'lost', label: '낙선' },
  { id: 'gave_up', label: '포기' },
  { id: 'missed', label: '놓침' },
];

export const OUTCOME_LABEL: Record<Outcome, string> = Object.fromEntries(OUTCOMES.map((o) => [o.id, o.label])) as Record<Outcome, string>;

export const DOING_LIMIT = 3;

export function stageIndex(stage: Stage): number {
  return STAGES.findIndex((s) => s.id === stage);
}

export function nextStage(stage: Stage): Stage | null {
  const i = stageIndex(stage);
  return i >= 0 && i < STAGES.length - 1 ? STAGES[i + 1].id : null;
}

export function prevStage(stage: Stage): Stage | null {
  const i = stageIndex(stage);
  return i > 0 ? STAGES[i - 1].id : null;
}

/** 마감이 의미 있는 단계 (아직 제출 전) */
export function isActive(stage: Stage): boolean {
  return stage === 'review' || stage === 'todo' || stage === 'doing';
}

/** 단계 이동 때 "다음 행동"을 물어볼 단계 */
export function asksNextAction(stage: Stage): boolean {
  return stage === 'todo' || stage === 'doing';
}
