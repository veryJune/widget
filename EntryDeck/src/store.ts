// 모든 상태와 동작 — 화면은 여기만 부름
import { create } from 'zustand';
import type { Contest, ContestEvent, EventKind, Outcome, RadarItem, RadarStatus, Source, Stage } from './types';
import { backend, type Session } from './lib/backend';
import { noticeOf, planImport } from './lib/fromSheet';
import { deadlineFrom } from './lib/noticeDates';
import { endOfDayKst } from './lib/dates';
import { sheetApi, type SearchFilter } from './lib/sheetApi';
import { OUTCOME_LABEL, STAGE_LABEL } from './lib/stages';
import { uid } from './lib/util';

export type View = 'today' | 'board' | 'inbox' | 'schedule';
type SaveState = 'saved' | 'saving' | 'error';

export interface Toast {
  id: string;
  text: string;
  tone: 'info' | 'error';
  action?: { label: string; run: () => void };
}

interface SheetState {
  status: RadarStatus | null;
  statusError: string;
  pulling: boolean;
  lastPullAt: string | null;
  lastPullMessage: string;
  search: RadarItem[] | null;
  searchTotal: number;
  searching: boolean;
}

interface State {
  ready: boolean;
  session: Session | null;
  contests: Contest[];
  view: View;
  selectedId: string | null;
  saveState: SaveState;
  toasts: Toast[];
  sheet: SheetState;
  /** 기획 시작 창을 연 공모전 */
  kickoffId: string | null;
  /** 공고 분석 창을 연 공모전 */
  analyzeId: string | null;

  init(): Promise<void>;
  signIn(email: string, password: string): Promise<void>;
  signOut(): Promise<void>;

  setView(v: View): void;
  select(id: string | null): void;
  toast(text: string, tone?: Toast['tone'], action?: Toast['action']): void;
  openKickoff(id: string | null): void;
  openAnalyze(id: string | null): void;
  dismissToast(id: string): void;

  addManual(input: { title: string; url?: string; deadline_at?: string | null; notice_text?: string; source?: Source }): Contest;
  update(id: string, patch: Partial<Contest>, log?: string): void;
  moveStage(id: string, stage: Stage, extra?: MoveExtra): void;
  remove(id: string): void;
  restore(id: string): void;
  loadEvents(id: string): Promise<ContestEvent[]>;

  refreshSheetStatus(): Promise<void>;
  pullFromSheet(opts?: { quiet?: boolean }): Promise<void>;
  searchSheet(f: SearchFilter): Promise<void>;
  importFromSheet(items: RadarItem[]): Promise<void>;
}

export interface MoveExtra {
  outcome?: Outcome | null;
  next_action?: string;
  next_due?: string | null;
  announce_at?: string | null;
  receipt?: string;
}

/* ---------- 저장 큐: 0.6초 묶어서 한 번에 ---------- */
const dirty = new Map<string, Contest>();
let pendingEvents: ContestEvent[] = [];
let timer: ReturnType<typeof setTimeout> | null = null;

function event(contestId: string, kind: EventKind, text: string): ContestEvent {
  return { id: uid(), contest_id: contestId, kind, text, at: new Date().toISOString() };
}

export const useStore = create<State>((set, get) => {
  const schedule = () => {
    if (timer) clearTimeout(timer);
    timer = setTimeout(flush, 600);
  };

  async function flush() {
    timer = null;
    if (!dirty.size && !pendingEvents.length) return;
    const contests = [...dirty.values()];
    const events = pendingEvents;
    dirty.clear();
    pendingEvents = [];
    set({ saveState: 'saving' });
    try {
      await backend.saveContests(contests);
      await backend.addEvents(events);
      set({ saveState: dirty.size ? 'saving' : 'saved' });
    } catch (e) {
      // 실패한 것은 다시 큐에 넣고 잠시 뒤 재시도 (더 새 값이 있으면 그것을 유지)
      for (const c of contests) if (!dirty.has(c.id)) dirty.set(c.id, c);
      pendingEvents = events.concat(pendingEvents);
      set({ saveState: 'error' });
      get().toast(`저장하지 못했습니다 — 다시 시도합니다 (${(e as Error).message})`, 'error');
      if (timer) clearTimeout(timer);
      timer = setTimeout(flush, 5000);
    }
  }

  const persist = (list: Contest[], events: ContestEvent[] = []) => {
    for (const c of list) dirty.set(c.id, c);
    pendingEvents.push(...events);
    schedule();
  };

  const patchContests = (changed: Contest[]) => {
    const map = new Map(changed.map((c) => [c.id, c]));
    const existing = new Set(get().contests.map((c) => c.id));
    const fresh = changed.filter((c) => !existing.has(c.id));
    set({ contests: fresh.concat(get().contests.map((c) => map.get(c.id) || c)) });
  };

  if (typeof window !== 'undefined') {
    window.addEventListener('beforeunload', (e) => {
      if (dirty.size || pendingEvents.length) {
        void flush();
        e.preventDefault();
      }
    });
  }

  return {
    ready: false,
    session: null,
    contests: [],
    view: 'today',
    selectedId: null,
    saveState: 'saved',
    toasts: [],
    kickoffId: null,
    analyzeId: null,
    sheet: {
      status: null,
      statusError: '',
      pulling: false,
      lastPullAt: null,
      lastPullMessage: '',
      search: null,
      searchTotal: 0,
      searching: false,
    },

    async init() {
      const session = await backend.session();
      set({ session });
      backend.onAuth((s) => {
        set({ session: s });
        if (!s) set({ contests: [] });
      });
      if (session) {
        try {
          set({ contests: await backend.fetchContests() });
        } catch (e) {
          get().toast(`불러오지 못했습니다: ${(e as Error).message}`, 'error');
        }
      }
      set({ ready: true });
    },

    async signIn(email, password) {
      const session = await backend.signIn(email, password);
      set({ session, contests: await backend.fetchContests() });
    },

    async signOut() {
      await flush();
      await backend.signOut();
      set({ session: null, contests: [], selectedId: null });
    },

    setView(view) {
      set({ view });
    },
    select(selectedId) {
      set({ selectedId });
    },
    toast(text, tone = 'info', action) {
      const t: Toast = { id: uid(), text, tone, action };
      set({ toasts: get().toasts.concat(t).slice(-4) });
      setTimeout(() => get().dismissToast(t.id), tone === 'error' || action ? 7000 : 3500);
    },
    openKickoff(kickoffId) {
      set({ kickoffId });
    },
    openAnalyze(analyzeId) {
      set({ analyzeId });
    },
    dismissToast(id) {
      set({ toasts: get().toasts.filter((t) => t.id !== id) });
    },

    addManual({ title, url = '', deadline_at = null, notice_text = '', source }) {
      const at = new Date().toISOString();
      const c: Contest = {
        id: uid(),
        title: title.trim() || '제목 없음',
        host: '',
        alcon_id: null,
        source: source ?? (notice_text ? 'paste' : 'manual'),
        url,
        official_url: '',
        field: '',
        stage: 'inbox',
        outcome: null,
        deadline_at,
        deadline_time_known: Boolean(deadline_at),
        announce_at: null,
        announce_method: '',
        announce_url: '',
        prize: '',
        next_action: '',
        next_due: null,
        progress: 0,
        memo: '',
        checklist: [],
        links: [],
        receipt: '',
        notice_text,
        analysis: null,
        sheet: null,
        status_changed_at: at,
        touched_at: at,
        created_at: at,
        updated_at: at,
        deleted_at: null,
      };
      patchContests([c]);
      persist([c], [event(c.id, 'created', c.source === 'paste' ? '공고 붙여넣기로 추가' : '직접 추가')]);
      return c;
    },

    update(id, patch, log) {
      const old = get().contests.find((c) => c.id === id);
      if (!old) return;
      const at = new Date().toISOString();
      const next = { ...old, ...patch, updated_at: at, touched_at: at };
      patchContests([next]);
      persist([next], log ? [event(id, 'edit', log)] : []);
    },

    moveStage(id, stage, extra = {}) {
      const old = get().contests.find((c) => c.id === id);
      if (!old || (old.stage === stage && extra.outcome === undefined)) return;
      const at = new Date().toISOString();
      const outcome = stage === 'done' ? (extra.outcome ?? old.outcome ?? null) : null;
      const next: Contest = {
        ...old,
        stage,
        outcome,
        next_action: extra.next_action ?? old.next_action,
        next_due: extra.next_due !== undefined ? extra.next_due : old.next_due,
        announce_at: extra.announce_at !== undefined ? extra.announce_at : old.announce_at,
        receipt: extra.receipt ?? old.receipt,
        progress: stage === 'waiting' || (stage === 'done' && outcome !== 'gave_up' && outcome !== 'missed') ? 100 : old.progress,
        status_changed_at: at,
        touched_at: at,
        updated_at: at,
      };
      patchContests([next]);
      const text = `${STAGE_LABEL[old.stage]} → ${STAGE_LABEL[stage]}${outcome ? ` (${OUTCOME_LABEL[outcome]})` : ''}`;
      persist([next], [event(id, 'stage', text)]);
      // '할 것'으로 오면 기획 시작을 권함 (PLAN 3-8)
      if (stage === 'todo' && old.stage !== 'doing') get().toast('할 것으로 옮겼어요', 'info', { label: '기획 시작', run: () => get().openKickoff(id) });
    },

    remove(id) {
      const old = get().contests.find((c) => c.id === id);
      if (!old) return;
      const next = { ...old, deleted_at: new Date().toISOString() };
      patchContests([next]);
      persist([next], [event(id, 'edit', '삭제')]);
      if (get().selectedId === id) set({ selectedId: null });
      get().toast('삭제했어요', 'info', { label: '되돌리기', run: () => get().restore(id) });
    },
    restore(id) {
      const old = get().contests.find((c) => c.id === id);
      if (!old) return;
      const next = { ...old, deleted_at: null };
      patchContests([next]);
      persist([next], [event(id, 'edit', '복구')]);
    },

    async loadEvents(id) {
      await flush();
      return backend.fetchEvents(id);
    },

    async refreshSheetStatus() {
      try {
        const status = await sheetApi.status();
        set({ sheet: { ...get().sheet, status, statusError: '' } });
      } catch (e) {
        set({ sheet: { ...get().sheet, statusError: (e as Error).message } });
      }
    },

    /** 시트에서 '앱으로' 체크한 것 → 수신함. 저장이 끝난 뒤에 시트에 '앱에 있음' 표시 */
    async pullFromSheet({ quiet = false } = {}) {
      if (get().sheet.pulling) return;
      set({ sheet: { ...get().sheet, pulling: true } });
      try {
        const res = await sheetApi.pending();
        const plan = planImport(get().contests, res.items || []);
        await applyPlan(plan);
        void enrichNotices(plan.created.map((c) => c.id));
        const msg = plan.created.length
          ? `시트에서 ${plan.created.length}건을 수신함에 넣었습니다`
          : plan.ackIds.length
            ? `이미 앱에 있는 ${plan.ackIds.length}건을 시트에 표시했습니다`
            : '시트에 새로 체크한 공모전이 없습니다';
        set({ sheet: { ...get().sheet, lastPullAt: new Date().toISOString(), lastPullMessage: res.harvested ? msg : `${msg} — ${res.message}` } });
        if (!quiet || plan.created.length) get().toast(msg);
      } catch (e) {
        set({ sheet: { ...get().sheet, lastPullMessage: (e as Error).message } });
        if (!quiet) get().toast((e as Error).message, 'error');
      } finally {
        set({ sheet: { ...get().sheet, pulling: false } });
      }
    },

    async searchSheet(f) {
      set({ sheet: { ...get().sheet, searching: true } });
      try {
        const res = await sheetApi.search(f);
        set({ sheet: { ...get().sheet, search: res.items || [], searchTotal: res.total || 0 } });
      } catch (e) {
        get().toast((e as Error).message, 'error');
      } finally {
        set({ sheet: { ...get().sheet, searching: false } });
      }
    },

    async importFromSheet(items) {
      const plan = planImport(get().contests, items);
      try {
        await applyPlan(plan);
        void enrichNotices(plan.created.map((c) => c.id));
        get().toast(`${plan.created.length}건 가져옴${plan.refreshed.length ? ` · ${plan.refreshed.length}건은 이미 있어 정보만 갱신` : ''}`);
      } catch (e) {
        get().toast((e as Error).message, 'error');
      }
    },
  };

  /**
   * 새로 들어온 공모전의 공고 원문 전체를 시트에서 한 건씩 보충 (가져오기를 느리게 하지 않으려고 뒤에서).
   * 원문이 들어오면 분석 프롬프트가 미리 채워지고, "12.9(수) 16시까지" 같은 마감 시각도 읽음.
   * 이미 사람이 적은 원문 · 고친 마감은 덮지 않음. 실패하면 조용히 넘어감(분석 창에서 직접 가져올 수 있음).
   */
  async function enrichNotices(ids: string[]) {
    for (const id of ids.slice(0, 8)) {
      const c = get().contests.find((x) => x.id === id);
      if (!c?.alcon_id || c.notice_text.trim()) continue;
      try {
        const { item } = await sheetApi.item(c.alcon_id);
        const text = noticeOf(item);
        if (!text) continue;
        const cur = get().contests.find((x) => x.id === id);
        if (!cur || cur.notice_text.trim()) continue;
        const patch: Partial<Contest> = { notice_text: text };
        const end = cur.sheet?.endDate;
        // 시각이 아직 '그날 23:59 가정'일 때만 공고에서 읽은 시각으로 바꿈 (사람이 고친 마감은 건드리지 않음)
        if (end && !cur.deadline_time_known && cur.deadline_at === endOfDayKst(end)) {
          const dl = deadlineFrom(end, text);
          if (dl.guessed && dl.iso) patch.deadline_at = dl.iso;
        }
        get().update(id, patch);
      } catch {
        // 다음 기회에 — 분석 창의 [시트에서 공고 원문 가져오기]
      }
      await new Promise((r) => setTimeout(r, 700));
    }
  }

  async function applyPlan(plan: ReturnType<typeof planImport>) {
    if (!plan.ackIds.length) return;
    const changed = plan.created.concat(plan.refreshed);
    patchContests(changed);
    const events = plan.created.map((c) => event(c.id, 'imported', `시트에서 가져옴 (올콘 ${c.alcon_id})`));
    // 앱에 확실히 저장한 뒤에만 시트에 '앱에 있음' 표시 — 중간에 실패하면 다음 번에 다시 옴
    for (const c of changed) dirty.delete(c.id);
    set({ saveState: 'saving' });
    await backend.saveContests(changed);
    await backend.addEvents(events);
    set({ saveState: 'saved' });
    try {
      await sheetApi.ack(plan.ackIds);
    } catch (e) {
      get().toast(`앱에는 넣었지만 시트 표시에 실패했습니다 — 다음 가져오기 때 다시 표시합니다 (${(e as Error).message})`, 'error');
    }
  }
});
