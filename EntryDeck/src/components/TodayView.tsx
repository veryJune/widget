// 홈 — 오늘 (관제탑, PLAN 3-3 A)
import { useMemo } from 'react';
import { AlertTriangle, Inbox, Sparkles } from 'lucide-react';
import { buildToday } from '../lib/today';
import { DOING_LIMIT } from '../lib/stages';
import { formatKst, kstDate } from '../lib/dates';
import { useStore } from '../store';
import { ContestCard } from './ContestCard';
import { Button, Empty } from './ui';

export function TodayView() {
  const contests = useStore((s) => s.contests);
  const setView = useStore((s) => s.setView);
  const sheet = useStore((s) => s.sheet);
  const view = useMemo(() => buildToday(contests), [contests]);
  const today = kstDate();

  return (
    <div className="mx-auto w-full max-w-[880px] px-4 py-6 sm:px-8">
      <header className="mb-6">
        <p className="num text-[13px] font-semibold text-lime">{formatKst(`${today}T12:00:00+09:00`, false)}</p>
        <h1 className="mt-1 text-[26px] font-extrabold tracking-tight">오늘</h1>
        <div className="mt-3 flex flex-wrap gap-2 text-[12.5px]">
          <Stat label="작업 중" value={`${view.doingCount} / ${DOING_LIMIT}`} warn={view.overLimit} />
          <button type="button" onClick={() => setView('inbox')} className="text-left">
            <Stat label="수신함" value={String(view.inboxCount)} warn={view.inboxOld > 0} note={view.inboxOld ? `${view.inboxOld}건 7일 넘음` : undefined} />
          </button>
          {sheet.status && <Stat label="시트 수집" value={sheet.status.lastRun ? formatKst(sheet.status.lastRun) : '—'} note={sheet.status.pending ? `안 가져온 체크 ${sheet.status.pending}` : undefined} warn={sheet.status.pending > 0} />}
        </div>
      </header>

      {view.overLimit && (
        <p className="mb-5 flex items-start gap-2 rounded-xl border border-amber/30 bg-amber/10 px-4 py-3 text-[13px] leading-relaxed text-amber">
          <AlertTriangle size={16} className="mt-0.5 shrink-0" />
          작업 중이 {view.doingCount}개예요. 하나를 마무리하거나 '할 것'으로 미루면 마감을 덜 놓쳐요.
        </p>
      )}

      {view.empty ? (
        <Empty title="오늘 급한 일은 없어요">
          {view.inboxCount ? (
            <>
              수신함에 {view.inboxCount}건이 기다리고 있어요.
              <div className="mt-3">
                <Button size="sm" onClick={() => setView('inbox')}>
                  <Inbox size={14} /> 수신함 정리
                </Button>
              </div>
            </>
          ) : (
            <>
              레이더 시트에서 '앱으로'를 체크하면 수신함으로 들어와요.
              <br />
              할 것 · 작업 중에 다음 행동을 적어 두면 여기서 챙겨 드려요.
            </>
          )}
        </Empty>
      ) : (
        <div className="space-y-7">
          {view.sections.map((s) => (
            <section key={s.kind} className="rise">
              <h2 className="mb-2.5 flex items-center gap-2 text-[13px] font-bold text-mute">
                {s.kind === 'deadline_soon' || s.kind === 'deadline_passed' ? <span className="h-1.5 w-1.5 rounded-full bg-coral" /> : s.kind === 'announce_overdue' ? <span className="h-1.5 w-1.5 rounded-full bg-sky" /> : <span className="h-1.5 w-1.5 rounded-full bg-faint" />}
                {s.title}
                <span className="num text-faint">{s.items.length}</span>
              </h2>
              <div className="grid gap-2 sm:grid-cols-2">
                {s.items.map(({ contest, flags }) => (
                  <ContestCard key={contest.id} c={contest} flags={flags} showStage />
                ))}
              </div>
            </section>
          ))}
        </div>
      )}

      <p className="mt-10 flex items-center gap-1.5 text-[12px] text-faint">
        <Sparkles size={12} /> 다음 행동이 비거나 7일 동안 손대지 않은 공모전도 여기 떠요.
      </p>
    </div>
  );
}

function Stat({ label, value, note, warn }: { label: string; value: string; note?: string; warn?: boolean }) {
  return (
    <span className={`inline-flex h-8 items-center gap-2 rounded-lg border px-3 ${warn ? 'border-amber/40 bg-amber/10' : 'border-line bg-panel'}`}>
      <span className="text-mute">{label}</span>
      <b className="num text-ink">{value}</b>
      {note && <span className={warn ? 'text-amber' : 'text-faint'}>{note}</span>}
    </span>
  );
}
