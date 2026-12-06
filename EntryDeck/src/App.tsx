// 화면 틀 — PC · 아이패드 가로: 왼쪽 메뉴 + 본문 + 오른쪽 상세 / 좁은 화면: 하단 탭 (PLAN 3-5)
import { useEffect, useState, type ReactNode } from 'react';
import { CalendarDays, Cloud, CloudOff, Columns3, Inbox, Loader2, LogOut, Plus, Sun } from 'lucide-react';
import { backend } from './lib/backend';
import { useStore, type View } from './store';
import { AddDialog } from './components/AddDialog';
import { BoardView } from './components/BoardView';
import { Detail } from './components/Detail';
import { InboxView } from './components/InboxView';
import { KickoffDialog } from './components/KickoffDialog';
import { AnalyzeDialog } from './components/AnalyzeDialog';
import { Login, Logo } from './components/Login';
import { MoveDialog } from './components/MoveDialog';
import { ScheduleView } from './components/ScheduleView';
import { Toasts } from './components/Toasts';
import { TodayView } from './components/TodayView';
import { IconButton } from './components/ui';

const NAV: { id: View; label: string; icon: ReactNode; key: string }[] = [
  { id: 'today', label: '오늘', icon: <Sun size={18} />, key: '1' },
  { id: 'board', label: '보드', icon: <Columns3 size={18} />, key: '2' },
  { id: 'schedule', label: '일정', icon: <CalendarDays size={18} />, key: '3' },
  { id: 'inbox', label: '수신함', icon: <Inbox size={18} />, key: '4' },
];

const PULL_EVERY_MS = 5 * 60_000;

export default function App() {
  const ready = useStore((s) => s.ready);
  const session = useStore((s) => s.session);
  const init = useStore((s) => s.init);

  useEffect(() => {
    void init();
  }, [init]);

  // 앱을 열 때 · 다시 볼 때(5분 넘게 지났으면) 시트에서 체크한 것을 당겨 옴
  useEffect(() => {
    if (!session) return;
    const { refreshSheetStatus, pullFromSheet } = useStore.getState();
    let last = 0;
    const run = () => {
      if (Date.now() - last < PULL_EVERY_MS) return;
      last = Date.now();
      void pullFromSheet({ quiet: true }).then(() => refreshSheetStatus());
    };
    run();
    const onVis = () => document.visibilityState === 'visible' && run();
    document.addEventListener('visibilitychange', onVis);
    return () => document.removeEventListener('visibilitychange', onVis);
  }, [session]);

  if (!ready)
    return (
      <div className="flex h-full items-center justify-center text-mute">
        <Loader2 className="animate-spin" />
      </div>
    );
  if (!session) return <Login />;
  return <Shell />;
}

function Shell() {
  const view = useStore((s) => s.view);
  const setView = useStore((s) => s.setView);
  const selectedId = useStore((s) => s.selectedId);
  const inboxCount = useStore((s) => s.contests.filter((c) => c.stage === 'inbox' && !c.deleted_at).length);
  const [adding, setAdding] = useState(false);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (e.metaKey || e.ctrlKey || e.altKey || t.closest('input,textarea,select,[contenteditable],[role=dialog]')) return;
      const nav = NAV.find((n) => n.key === e.key);
      if (nav) setView(nav.id);
      if (e.key === 'n') {
        e.preventDefault();
        setAdding(true);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [setView]);

  return (
    <div className="flex h-full">
      {/* 왼쪽 메뉴 (md 이상) */}
      <nav className="hidden w-[208px] shrink-0 flex-col border-r border-line bg-panel/50 px-3 py-4 md:flex">
        <div className="mb-6 flex items-center gap-2.5 px-2">
          <Logo className="h-8 w-8 rounded-lg" />
          <span className="text-[16px] font-extrabold tracking-tight">EntryDeck</span>
        </div>
        <button type="button" onClick={() => setAdding(true)} className="mb-4 flex h-10 items-center justify-center gap-1.5 rounded-lg bg-lime text-[14px] font-bold text-on-lime hover:brightness-105">
          <Plus size={16} /> 추가 <kbd className="ml-1 text-[11px] opacity-60">N</kbd>
        </button>
        <ul className="space-y-0.5">
          {NAV.map((n) => (
            <li key={n.id}>
              <button
                type="button"
                onClick={() => setView(n.id)}
                className={`flex h-10 w-full items-center gap-3 rounded-lg px-3 text-[14px] font-semibold transition ${view === n.id ? 'bg-raise text-ink' : 'text-mute hover:bg-raise/60 hover:text-ink'}`}
              >
                <span className={view === n.id ? 'text-lime' : ''}>{n.icon}</span>
                {n.label}
                {n.id === 'inbox' && inboxCount > 0 && <span className="num ml-auto rounded bg-lime/15 px-1.5 text-[12px] text-lime">{inboxCount}</span>}
              </button>
            </li>
          ))}
        </ul>
        <span className="flex-1" />
        <Footer />
      </nav>

      <main className={`min-w-0 flex-1 overflow-y-auto pb-20 scroll-thin md:pb-0 ${view === 'board' ? 'flex flex-col overflow-hidden' : ''}`}>
        {view === 'today' && <TodayView />}
        {view === 'board' && <BoardView />}
        {view === 'inbox' && <InboxView />}
        {view === 'schedule' && <ScheduleView />}
      </main>

      {selectedId && <Detail />}

      {/* 하단 탭 (좁은 화면): 오늘 · 보드 · + · 일정 · 수신함 */}
      <nav className="safe-bottom fixed inset-x-0 bottom-0 z-30 border-t border-line bg-panel/95 backdrop-blur md:hidden">
        <div className="grid h-16 grid-cols-5">
          {[NAV[0], NAV[1], null, NAV[2], NAV[3]].map((n, i) =>
            n ? (
              <button key={n.id} type="button" onClick={() => setView(n.id)} className={`relative flex flex-col items-center justify-center gap-0.5 text-[11px] font-semibold ${view === n.id ? 'text-lime' : 'text-mute'}`}>
                {n.icon}
                {n.label}
                {n.id === 'inbox' && inboxCount > 0 && <span className="num absolute right-[22%] top-2 rounded-full bg-lime px-1 text-[10px] text-on-lime">{inboxCount}</span>}
              </button>
            ) : (
              <button key={`add-${i}`} type="button" onClick={() => setAdding(true)} aria-label="추가" className="flex items-center justify-center">
                <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-lime text-on-lime shadow-[0_6px_20px_-6px_rgba(212,243,106,0.6)]">
                  <Plus size={22} />
                </span>
              </button>
            ),
          )}
        </div>
      </nav>

      <AddDialog open={adding} onClose={() => setAdding(false)} />
      <MoveDialog />
      <KickoffDialog />
      <AnalyzeDialog />
      <Toasts />
    </div>
  );
}

function Footer() {
  const saveState = useStore((s) => s.saveState);
  const session = useStore((s) => s.session);
  const signOut = useStore((s) => s.signOut);
  return (
    <div className="space-y-2 px-2 text-[12px] text-faint">
      <p className="flex items-center gap-1.5">
        {backend.mode === 'local' ? (
          <>
            <CloudOff size={13} /> 체험 모드 · 이 브라우저에만 저장
          </>
        ) : saveState === 'error' ? (
          <span className="flex items-center gap-1.5 text-coral">
            <CloudOff size={13} /> 저장 실패 · 재시도 중
          </span>
        ) : (
          <>
            <Cloud size={13} /> {saveState === 'saving' ? '저장 중…' : '저장됨'}
          </>
        )}
      </p>
      {backend.mode === 'cloud' && (
        <div className="flex items-center gap-1">
          <span className="min-w-0 flex-1 truncate">{session?.email}</span>
          <IconButton label="로그아웃" onClick={() => void signOut()} className="h-7 w-7">
            <LogOut size={14} />
          </IconButton>
        </div>
      )}
    </div>
  );
}
