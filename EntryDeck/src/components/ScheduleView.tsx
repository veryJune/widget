// 일정 — 주 단위 목록: 마감 ◆ · 발표 ● · 내 할 일 → (타임라인 막대는 Phase 2)
import { useMemo } from 'react';
import type { Contest } from '../types';
import { addDays, formatYmd, kstDate, weekStart } from '../lib/dates';
import { isActive } from '../lib/stages';
import { useStore } from '../store';
import { Empty } from './ui';

type Kind = 'deadline' | 'announce' | 'due';
interface Entry {
  date: string;
  kind: Kind;
  c: Contest;
}

const MARK: Record<Kind, { sym: string; cls: string; label: string }> = {
  deadline: { sym: '◆', cls: 'text-coral', label: '마감' },
  announce: { sym: '●', cls: 'text-sky', label: '발표' },
  due: { sym: '→', cls: 'text-lime', label: '할 일' },
};

export function entriesOf(contests: Contest[]): Entry[] {
  const out: Entry[] = [];
  for (const c of contests) {
    if (c.deleted_at) continue;
    if ((isActive(c.stage) || c.stage === 'inbox') && c.deadline_at) out.push({ date: kstDate(c.deadline_at), kind: 'deadline', c });
    if (c.stage === 'waiting' && c.announce_at) out.push({ date: kstDate(c.announce_at), kind: 'announce', c });
    if (isActive(c.stage) && c.next_due && c.next_action) out.push({ date: c.next_due, kind: 'due', c });
  }
  return out.sort((a, b) => a.date.localeCompare(b.date));
}

export function ScheduleView() {
  const contests = useStore((s) => s.contests);
  const select = useStore((s) => s.select);
  const today = kstDate();
  const groups = useMemo(() => {
    const entries = entriesOf(contests);
    const past = entries.filter((e) => e.date < today && e.c.stage !== 'inbox');
    const map = new Map<string, Entry[]>();
    for (const e of entries) {
      if (e.date < today) continue;
      const w = weekStart(e.date);
      map.set(w, (map.get(w) || []).concat(e));
    }
    return { past, weeks: [...map.entries()].sort((a, b) => a[0].localeCompare(b[0])) };
  }, [contests, today]);

  const thisWeek = weekStart(today);
  const weekTitle = (w: string) => (w === thisWeek ? '이번 주' : w === addDays(thisWeek, 7) ? '다음 주' : `${formatYmd(w)} 주`);

  return (
    <div className="mx-auto w-full max-w-[760px] px-4 py-6 sm:px-8">
      <h1 className="mb-1 text-[26px] font-extrabold tracking-tight">일정</h1>
      <p className="mb-6 flex gap-3 text-[12px] text-mute">
        {Object.values(MARK).map((m) => (
          <span key={m.label}>
            <span className={m.cls}>{m.sym}</span> {m.label}
          </span>
        ))}
      </p>

      {groups.past.length > 0 && <Week title="지난 것 — 처리 안 됨" entries={groups.past} onPick={select} warn />}
      {groups.weeks.map(([w, entries]) => {
        const deadlines = entries.filter((e) => e.kind !== 'announce').length;
        return <Week key={w} title={weekTitle(w)} entries={entries} onPick={select} note={deadlines >= 4 ? `마감 · 할 일 ${deadlines}건이 겹쳐요` : undefined} />;
      })}
      {groups.weeks.length === 0 && groups.past.length === 0 && <Empty title="잡힌 일정이 없어요">공모전에 마감 · 발표일 · 다음 행동 기한을 넣으면 여기 모여요.</Empty>}
    </div>
  );
}

function Week({ title, entries, onPick, note, warn }: { title: string; entries: Entry[]; onPick: (id: string) => void; note?: string; warn?: boolean }) {
  return (
    <section className="mb-6">
      <h2 className={`mb-2 flex items-center gap-2 text-[13px] font-bold ${warn ? 'text-coral' : 'text-mute'}`}>
        {title}
        {note && <span className="rounded bg-amber/15 px-1.5 py-0.5 text-[11px] text-amber">{note}</span>}
      </h2>
      <ul className="overflow-hidden rounded-xl border border-line bg-panel">
        {entries.map((e, i) => (
          <li key={`${e.c.id}-${e.kind}-${i}`} className="border-b border-line last:border-0">
            <button type="button" onClick={() => onPick(e.c.id)} className="flex w-full items-center gap-3 px-3 py-2.5 text-left hover:bg-raise/60">
              <span className="num w-[74px] shrink-0 text-[12.5px] text-mute">{formatYmd(e.date)}</span>
              <span className={`w-4 text-center ${MARK[e.kind].cls}`}>{MARK[e.kind].sym}</span>
              <span className="min-w-0 flex-1">
                <span className="line-clamp-1 text-[13.5px] font-semibold">{e.c.title}</span>
                {e.kind === 'due' && <span className="line-clamp-1 text-[12px] text-mute">{e.c.next_action}</span>}
              </span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
