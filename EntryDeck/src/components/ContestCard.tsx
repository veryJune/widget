// 공모전 카드 — 오늘 · 보드 · 수신함 · 일정에서 공통
import { ArrowRight, Sheet } from 'lucide-react';
import type { Contest } from '../types';
import { ddayOf, formatYmd } from '../lib/dates';
import { OUTCOME_LABEL, STAGE_LABEL } from '../lib/stages';
import { checklistCount } from '../lib/checklist';
import type { Flag } from '../lib/today';
import { useStore } from '../store';
import { Badge, Dday } from './ui';

const FLAG_TONE: Record<Flag['kind'], 'coral' | 'amber' | 'sky' | 'mute'> = {
  announce_overdue: 'sky',
  ask_result: 'sky',
  deadline_passed: 'coral',
  deadline_soon: 'amber',
  due: 'amber',
  no_action: 'mute',
  stalled: 'mute',
  week: 'mute',
  checklist: 'amber',
};

export function ContestCard({ c, flags = [], showStage = false, compact = false }: { c: Contest; flags?: Flag[]; showStage?: boolean; compact?: boolean }) {
  const select = useStore((s) => s.select);
  const selected = useStore((s) => s.selectedId === c.id);
  const d = c.stage === 'waiting' ? ddayOf(c.announce_at) : ddayOf(c.deadline_at);
  const showDday = c.stage !== 'done';
  const check = checklistCount(c);
  const showCheck = !compact && check.total > 0 && (c.stage === 'todo' || c.stage === 'doing') && !flags.some((f) => f.kind === 'checklist');
  return (
    <button
      type="button"
      onClick={() => select(c.id)}
      className={`group block w-full rounded-xl border bg-panel p-3 text-left transition hover:border-faint hover:bg-raise/60 ${selected ? 'border-lime/60 ring-1 ring-lime/30' : 'border-line'}`}
    >
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
          <p className={`font-semibold leading-snug text-ink ${compact ? 'line-clamp-2 text-[13px]' : 'line-clamp-2 text-[14px]'}`}>{c.title}</p>
          <p className="mt-0.5 truncate text-[12px] text-mute">
            {c.host || '주최 미상'}
            {c.sheet?.hostGrade && <span className="ml-1 text-faint">· {c.sheet.hostGrade}</span>}
          </p>
        </div>
        {showDday && (
          <div className="flex flex-col items-end gap-1">
            <Dday d={d} />
            {c.stage === 'waiting' && <span className="text-[10px] font-semibold text-sky">발표</span>}
          </div>
        )}
      </div>

      {!compact && c.next_action && c.stage !== 'done' && c.stage !== 'waiting' && (
        <p className="mt-2 flex items-center gap-1.5 text-[12.5px] text-ink/90">
          <ArrowRight size={13} className="shrink-0 text-lime" />
          <span className="truncate">{c.next_action}</span>
          {c.next_due && <span className="num shrink-0 text-faint">{formatYmd(c.next_due)}</span>}
        </p>
      )}

      {(showStage || flags.length > 0 || c.outcome || c.source !== 'manual' || showCheck) && (
        <div className="mt-2 flex flex-wrap items-center gap-1">
          {showStage && <Badge tone={c.stage === 'doing' ? 'lime' : 'mute'}>{STAGE_LABEL[c.stage]}</Badge>}
          {c.outcome && <Badge tone={c.outcome === 'won' ? 'lime' : 'mute'}>{OUTCOME_LABEL[c.outcome]}</Badge>}
          {flags.map((f) => (
            <Badge key={f.kind} tone={FLAG_TONE[f.kind]}>
              {f.label}
            </Badge>
          ))}
          {c.source === 'paste' && !c.analysis && <Badge tone="lime">분석 전</Badge>}
          {showCheck && <Badge tone={check.left ? 'mute' : 'lime'}>체크 {check.done}/{check.total}</Badge>}
          {c.sheet?.ai.label && <Badge tone={c.sheet.ai.label === '금지' ? 'coral' : 'mute'}>AI {c.sheet.ai.label}</Badge>}
          {c.source === 'sheet' && !compact && (
            <span className="ml-auto inline-flex items-center gap-0.5 text-[10.5px] text-faint" title="레이더 시트에서 가져옴">
              <Sheet size={11} /> 시트
            </span>
          )}
        </div>
      )}

      {(c.stage === 'doing' || c.stage === 'todo') && c.progress > 0 && (
        <div className="mt-2 h-1 overflow-hidden rounded-full bg-raise">
          <div className="h-full rounded-full bg-lime" style={{ width: `${c.progress}%` }} />
        </div>
      )}
    </button>
  );
}
