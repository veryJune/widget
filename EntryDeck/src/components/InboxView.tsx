// 수신함 + 시트 가져오기 (PLAN 2-1 · 3-4)
import { useMemo, useState } from 'react';
import { Check, ChevronDown, Download, Loader2, RefreshCw, Search, Sheet } from 'lucide-react';
import type { RadarItem } from '../types';
import { formatKst, ddayOf, relative } from '../lib/dates';
import { indexByAlcon } from '../lib/fromSheet';
import { STAGE_LABEL } from '../lib/stages';
import type { SearchFilter } from '../lib/sheetApi';
import { useStore } from '../store';
import { ContestCard } from './ContestCard';
import { requestMove } from './MoveDialog';
import { Badge, Button, Dday, Empty, Field, inputCls } from './ui';

const FIELDS = ['사진·영상', '아이디어·창업·마케팅·네이밍', '디자인·그림·웹툰', '문학·학술'];

export function InboxView() {
  const contests = useStore((s) => s.contests);
  const inbox = useMemo(() => contests.filter((c) => c.stage === 'inbox' && !c.deleted_at).sort((a, b) => (a.deadline_at || '9999').localeCompare(b.deadline_at || '9999')), [contests]);

  return (
    <div className="mx-auto w-full max-w-[980px] px-4 py-6 sm:px-8">
      <h1 className="mb-5 text-[26px] font-extrabold tracking-tight">수신함</h1>
      <SheetPanel />

      <section className="mt-8">
        <h2 className="mb-3 text-[13px] font-bold text-mute">
          아직 안 본 공모전 <span className="num text-faint">{inbox.length}</span>
        </h2>
        {inbox.length === 0 ? (
          <Empty title="수신함이 비었어요">시트에서 '앱으로'를 체크하고 위의 [체크한 것 가져오기]를 누르거나, 조건으로 찾아 가져오세요.</Empty>
        ) : (
          <div className="grid gap-2 sm:grid-cols-2">
            {inbox.map((c) => (
              <div key={c.id} className="rise">
                <ContestCard c={c} />
                <div className="mt-1 flex gap-1 px-1">
                  <Button size="sm" variant="ghost" onClick={() => requestMove(c.id, 'review')}>
                    검토로
                  </Button>
                  <Button size="sm" variant="ghost" onClick={() => requestMove(c.id, 'todo')}>
                    할 것
                  </Button>
                  <Button size="sm" variant="ghost" className="ml-auto text-faint" onClick={() => useStore.getState().moveStage(c.id, 'done', { outcome: 'gave_up' })}>
                    포기
                  </Button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}

function SheetPanel() {
  const sheet = useStore((s) => s.sheet);
  const pull = useStore((s) => s.pullFromSheet);
  const refreshStatus = useStore((s) => s.refreshSheetStatus);
  const [open, setOpen] = useState(false);
  const st = sheet.status;

  return (
    <section className="rounded-2xl border border-line bg-panel">
      <div className="flex flex-wrap items-center gap-3 p-4">
        <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-lime/15 text-lime">
          <Sheet size={18} />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-[14px] font-bold">레이더 시트</p>
          <p className="truncate text-[12px] text-mute">
            {sheet.statusError
              ? sheet.statusError
              : st
                ? `수집 ${st.lastRun ? formatKst(st.lastRun) : '—'} · ${st.health || '상태 모름'} · 체크 대기 ${st.pending} · 앱에 있음 ${st.inApp}`
                : '상태 확인 중…'}
          </p>
          {sheet.lastPullMessage && (
            <p className="truncate text-[12px] text-faint">
              {sheet.lastPullAt ? `${relative(sheet.lastPullAt)} · ` : ''}
              {sheet.lastPullMessage}
            </p>
          )}
        </div>
        <Button size="sm" variant="ghost" onClick={() => void refreshStatus()} aria-label="상태 새로고침">
          <RefreshCw size={14} />
        </Button>
        <Button variant="primary" onClick={() => void pull()} disabled={sheet.pulling}>
          {sheet.pulling ? <Loader2 size={15} className="animate-spin" /> : <Download size={15} />} 체크한 것 가져오기
        </Button>
      </div>
      <button type="button" onClick={() => setOpen(!open)} className="flex w-full items-center gap-2 border-t border-line px-4 py-2.5 text-[13px] font-semibold text-mute hover:text-ink">
        <Search size={14} /> 조건으로 찾아 가져오기
        <ChevronDown size={14} className={`ml-auto transition ${open ? 'rotate-180' : ''}`} />
      </button>
      {open && <SheetSearch />}
    </section>
  );
}

function SheetSearch() {
  const sheet = useStore((s) => s.sheet);
  const contests = useStore((s) => s.contests);
  const search = useStore((s) => s.searchSheet);
  const importItems = useStore((s) => s.importFromSheet);
  const [f, setF] = useState<SearchFilter>({ q: '', fields: '', minGrade: '', classes: '추천,검토', maxDday: '30', minScore: '', notInApp: true });
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const inApp = useMemo(() => indexByAlcon(contests), [contests]);
  const results = sheet.search;

  const toggle = (id: string) => {
    const next = new Set(picked);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    setPicked(next);
  };
  const run = () => {
    setPicked(new Set());
    void search(f);
  };

  return (
    <div className="border-t border-line p-4">
      <form
        className="grid gap-3 sm:grid-cols-6"
        onSubmit={(e) => {
          e.preventDefault();
          run();
        }}
      >
        <div className="sm:col-span-2">
          <Field label="검색어">
            <input className={inputCls} value={f.q} onChange={(e) => setF({ ...f, q: e.target.value })} placeholder="숏폼 · 영상 · 주최 이름" />
          </Field>
        </div>
        <div className="sm:col-span-2">
          <Field label="분야">
            <select className={inputCls} value={f.fields} onChange={(e) => setF({ ...f, fields: e.target.value })}>
              <option value="">전체</option>
              {FIELDS.map((x) => (
                <option key={x}>{x}</option>
              ))}
            </select>
          </Field>
        </div>
        <Field label="주최등급">
          <select className={inputCls} value={f.minGrade} onChange={(e) => setF({ ...f, minGrade: e.target.value })}>
            <option value="">전체</option>
            <option value="S">S</option>
            <option value="A">A 이상</option>
            <option value="B">B 이상</option>
            <option value="C">C 이상</option>
          </select>
        </Field>
        <Field label="마감 (일 이내)">
          <input className={`${inputCls} num`} inputMode="numeric" value={f.maxDday} onChange={(e) => setF({ ...f, maxDday: e.target.value.replace(/\D/g, '') })} />
        </Field>
        <div className="sm:col-span-2">
          <Field label="분류">
            <select className={inputCls} value={f.classes} onChange={(e) => setF({ ...f, classes: e.target.value })}>
              <option value="추천,검토">추천 · 검토</option>
              <option value="추천">추천만</option>
              <option value="">제외 빼고 전부</option>
            </select>
          </Field>
        </div>
        <Field label="최소 점수">
          <input className={`${inputCls} num`} inputMode="numeric" value={f.minScore} onChange={(e) => setF({ ...f, minScore: e.target.value.replace(/\D/g, '') })} placeholder="예: 400" />
        </Field>
        <label className="flex items-end gap-2 pb-2.5 text-[13px] text-mute sm:col-span-2">
          <input type="checkbox" checked={!!f.notInApp} onChange={(e) => setF({ ...f, notInApp: e.target.checked })} className="h-4 w-4 accent-[var(--lime)]" /> 앱에 없는 것만
        </label>
        <div className="flex items-end sm:col-span-1">
          <Button type="submit" className="w-full" disabled={sheet.searching}>
            {sheet.searching ? <Loader2 size={14} className="animate-spin" /> : <Search size={14} />} 찾기
          </Button>
        </div>
      </form>

      {results && (
        <div className="mt-4">
          <div className="mb-2 flex items-center gap-2 text-[12.5px] text-mute">
            <span>
              {sheet.searchTotal}건 중 <b className="num text-ink">{results.length}</b>건
            </span>
            <span className="flex-1" />
            {picked.size > 0 && (
              <Button
                variant="primary"
                size="sm"
                onClick={async () => {
                  await importItems(results.filter((r) => picked.has(r.id)));
                  setPicked(new Set());
                }}
              >
                <Download size={14} /> {picked.size}건 가져오기
              </Button>
            )}
          </div>
          <ul className="divide-y divide-line overflow-hidden rounded-xl border border-line">
            {results.map((r) => (
              <ResultRow key={r.id} r={r} picked={picked.has(r.id)} onToggle={() => toggle(r.id)} appStage={inApp.get(r.id)?.stage} />
            ))}
            {results.length === 0 && <li className="px-4 py-8 text-center text-[13px] text-faint">조건에 맞는 공모전이 없어요</li>}
          </ul>
        </div>
      )}
    </div>
  );
}

function ResultRow({ r, picked, onToggle, appStage }: { r: RadarItem; picked: boolean; onToggle: () => void; appStage?: keyof typeof STAGE_LABEL }) {
  const d = r.endDate ? ddayOf(r.endDate) : r.dday;
  return (
    <li>
      <label className={`flex cursor-pointer items-start gap-3 px-3 py-2.5 transition ${picked ? 'bg-lime/5' : 'hover:bg-raise/50'}`}>
        <span className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded border ${picked ? 'border-lime bg-lime text-on-lime' : 'border-line'}`}>{picked && <Check size={13} strokeWidth={3} />}</span>
        <input type="checkbox" className="sr-only" checked={picked} onChange={onToggle} />
        <span className="min-w-0 flex-1">
          <span className="line-clamp-1 text-[13.5px] font-semibold">{r.title}</span>
          <span className="mt-0.5 flex flex-wrap items-center gap-1 text-[12px] text-mute">
            {r.host} · {r.hostGrade} · {r.field}
            <span className="num text-faint">· {r.score}점</span>
            {r.ai.label && <Badge tone={r.ai.label === '금지' ? 'coral' : 'mute'}>AI {r.ai.label}</Badge>}
            {r.isNew && <Badge tone="lime">NEW</Badge>}
            {appStage && <Badge tone="sky">앱 · {STAGE_LABEL[appStage]}</Badge>}
            {!appStage && r.app?.status === '대기' && <Badge tone="amber">체크됨</Badge>}
          </span>
        </span>
        <Dday d={d} />
      </label>
    </li>
  );
}
