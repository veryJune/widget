// 보드 — 6단계 칸 (PLAN 3-3 B). PC · 아이패드 가로는 칸, 좁은 화면은 단계 탭
import { useMemo, useState } from 'react';
import { DndContext, PointerSensor, TouchSensor, useDraggable, useDroppable, useSensor, useSensors, type DragEndEvent } from '@dnd-kit/core';
import type { Contest, Stage } from '../types';
import { flagsOf } from '../lib/today';
import { STAGES, DOING_LIMIT } from '../lib/stages';
import { useStore } from '../store';
import { ContestCard } from './ContestCard';
import { requestMove } from './MoveDialog';

function sortForStage(stage: Stage, list: Contest[]): Contest[] {
  const key = (c: Contest) =>
    stage === 'waiting' ? c.announce_at || '9999' : stage === 'done' ? `~${c.status_changed_at}` : c.deadline_at || '9999';
  const sorted = [...list].sort((a, b) => key(a).localeCompare(key(b)));
  return stage === 'done' ? sorted.reverse() : sorted;
}

export function BoardView() {
  const contests = useStore((s) => s.contests);
  const [tab, setTab] = useState<Stage>('doing');
  const byStage = useMemo(() => {
    const map = new Map<Stage, Contest[]>(STAGES.map((s) => [s.id, []]));
    for (const c of contests) if (!c.deleted_at) map.get(c.stage)!.push(c);
    for (const s of STAGES) map.set(s.id, sortForStage(s.id, map.get(s.id)!));
    return map;
  }, [contests]);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 220, tolerance: 8 } }),
  );
  const onDragEnd = (e: DragEndEvent) => {
    const to = e.over?.id as Stage | undefined;
    if (to && e.active.id) requestMove(String(e.active.id), to);
  };

  return (
    <div className="flex h-full min-h-0 flex-col">
      {/* 좁은 화면: 단계 탭 */}
      <div className="flex gap-1 overflow-x-auto border-b border-line px-3 py-2 scroll-thin md:hidden">
        {STAGES.map((s) => (
          <button
            key={s.id}
            type="button"
            onClick={() => setTab(s.id)}
            className={`h-8 shrink-0 rounded-lg px-3 text-[13px] font-semibold ${tab === s.id ? 'bg-lime text-on-lime' : 'text-mute'}`}
          >
            {s.label} <span className="num opacity-70">{byStage.get(s.id)!.length}</span>
          </button>
        ))}
      </div>
      <div className="flex-1 space-y-2 overflow-y-auto p-3 md:hidden">
        {byStage.get(tab)!.map((c) => (
          <ContestCard key={c.id} c={c} flags={flagsOf(c)} />
        ))}
        {byStage.get(tab)!.length === 0 && <p className="py-10 text-center text-[13px] text-faint">비어 있어요</p>}
      </div>

      {/* 넓은 화면: 칸 + 끌어 옮기기 */}
      <DndContext sensors={sensors} onDragEnd={onDragEnd}>
        <div className="hidden min-h-0 flex-1 gap-3 overflow-x-auto p-4 scroll-thin md:flex">
          {STAGES.map((s) => (
            <Column key={s.id} stage={s.id} label={s.label} hint={s.hint} items={byStage.get(s.id)!} />
          ))}
        </div>
      </DndContext>
    </div>
  );
}

function Column({ stage, label, hint, items }: { stage: Stage; label: string; hint: string; items: Contest[] }) {
  const { setNodeRef, isOver } = useDroppable({ id: stage });
  const over = stage === 'doing' && items.length > DOING_LIMIT;
  return (
    <section ref={setNodeRef} className={`flex w-[260px] shrink-0 flex-col rounded-2xl border transition lg:w-[280px] ${isOver ? 'border-lime/60 bg-lime/5' : 'border-line bg-panel/40'}`}>
      <header className="flex items-baseline gap-2 px-3 pb-2 pt-3" title={hint}>
        <h2 className="text-[13px] font-bold">{label}</h2>
        <span className={`num text-[12px] ${over ? 'font-bold text-amber' : 'text-faint'}`}>
          {items.length}
          {stage === 'doing' && ` / ${DOING_LIMIT}`}
        </span>
      </header>
      <div className="min-h-[80px] flex-1 space-y-2 overflow-y-auto px-2 pb-2 scroll-thin">
        {items.map((c) => (
          <Draggable key={c.id} c={c} />
        ))}
      </div>
    </section>
  );
}

function Draggable({ c }: { c: Contest }) {
  const { attributes, listeners, setNodeRef, transform, isDragging } = useDraggable({ id: c.id });
  const style = transform ? { transform: `translate3d(${transform.x}px, ${transform.y}px, 0)`, zIndex: 30, position: 'relative' as const } : undefined;
  return (
    <div ref={setNodeRef} style={style} {...listeners} {...attributes} className={isDragging ? 'opacity-80 shadow-2xl' : ''}>
      <ContestCard c={c} flags={flagsOf(c)} compact={c.stage === 'done'} />
    </div>
  );
}
