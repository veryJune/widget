// 상세 원페이지 (PLAN 3-4) — PC는 오른쪽 패널, 좁은 화면은 전체 화면
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ExternalLink, History, MessageSquare, RotateCcw, Sparkles, Trash2, X } from 'lucide-react';
import type { Contest, ContestEvent } from '../types';
import { ddayOf, formatKst, fromLocalInput, kstDate, relative, toLocalInput } from '../lib/dates';
import { OUTCOME_LABEL, STAGES } from '../lib/stages';
import { hostOf, safeUrl } from '../lib/util';
import { useStore } from '../store';
import { deadlineFrom } from '../lib/noticeDates';
import { requestMove } from './MoveDialog';
import { Checklist, ResultDue, ResultPlace } from './DetailSections';
import { AnalysisView } from './AnalysisView';
import { Badge, Button, Dday, Field, IconButton, inputCls, textareaCls } from './ui';

export function Detail() {
  const contest = useStore((s) => s.contests.find((c) => c.id === s.selectedId));
  const select = useStore((s) => s.select);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !e.defaultPrevented && !(e.target as HTMLElement)?.closest('input,textarea,[role=dialog]')) select(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [select]);

  if (!contest) return null;
  return (
    <aside className="fixed inset-0 z-40 flex flex-col bg-bg lg:static lg:z-auto lg:w-[440px] lg:shrink-0 lg:border-l lg:border-line lg:bg-panel/60 xl:w-[480px]">
      <DetailBody key={contest.id} c={contest} onClose={() => select(null)} />
    </aside>
  );
}

function DetailBody({ c, onClose }: { c: Contest; onClose: () => void }) {
  const update = useStore((s) => s.update);
  const remove = useStore((s) => s.remove);
  const restore = useStore((s) => s.restore);
  const d = ddayOf(c.deadline_at);
  const url = safeUrl(c.url);
  const official = safeUrl(c.official_url);
  const openKickoff = useStore((s) => s.openKickoff);
  const plan = c.links.filter((l) => l.kind === 'plan').at(-1);
  const planUrl = plan ? safeUrl(plan.url) : null;

  return (
    <>
      <header className="flex items-center gap-1 border-b border-line px-3 py-2">
        <IconButton label="닫기 (Esc)" onClick={onClose}>
          <X size={18} />
        </IconButton>
        <span className="flex-1" />
        {c.deleted_at ? (
          <Button size="sm" onClick={() => restore(c.id)}>
            <RotateCcw size={14} /> 복구
          </Button>
        ) : (
          <IconButton
            label="삭제"
            onClick={() => {
              if (confirm('이 공모전을 삭제할까요? (기록은 남고 나중에 복구할 수 있어요)')) remove(c.id);
            }}
          >
            <Trash2 size={16} />
          </IconButton>
        )}
      </header>

      <div className="flex-1 space-y-6 overflow-y-auto px-5 py-5 scroll-thin safe-bottom">
        {/* 제목 · 주최 · 링크 */}
        <section>
          <AutoTitle value={c.title} onChange={(title) => update(c.id, { title })} />
          <input className="mt-1 w-full bg-transparent text-[13px] text-mute focus:text-ink focus:outline-none" value={c.host} placeholder="주최" onChange={(e) => update(c.id, { host: e.target.value })} aria-label="주최" />
          <div className="mt-3 flex flex-wrap gap-2">
            {official && (
              <a href={official} target="_blank" rel="noreferrer noopener" className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-lime/15 px-3 text-[13px] font-semibold text-lime hover:bg-lime/25">
                접수처 · {hostOf(official)} <ExternalLink size={13} />
              </a>
            )}
            {url && (
              <a href={url} target="_blank" rel="noreferrer noopener" className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-raise px-3 text-[13px] font-semibold text-mute hover:text-ink">
                원문 · {hostOf(url)} <ExternalLink size={13} />
              </a>
            )}
            {planUrl && (
              <a href={planUrl} target="_blank" rel="noreferrer noopener" className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-raise px-3 text-[13px] font-semibold text-mute hover:text-ink">
                <MessageSquare size={13} /> 기획 대화
              </a>
            )}
            {c.stage !== 'done' && c.stage !== 'waiting' && (
              <button type="button" onClick={() => openKickoff(c.id)} className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-lime/40 px-3 text-[13px] font-semibold text-lime hover:bg-lime/10">
                <Sparkles size={13} /> 기획 시작
              </button>
            )}
          </div>
        </section>

        {/* 단계 */}
        <section>
          <div className="grid grid-cols-6 gap-1">
            {STAGES.map((s) => {
              const on = s.id === c.stage;
              return (
                <button
                  key={s.id}
                  type="button"
                  title={s.hint}
                  onClick={() => requestMove(c.id, s.id)}
                  className={`h-9 rounded-md text-[11.5px] font-bold transition ${on ? 'bg-lime text-on-lime' : 'bg-raise text-mute hover:text-ink'}`}
                >
                  {s.label}
                </button>
              );
            })}
          </div>
          {c.stage === 'done' && (
            <p className="mt-2 text-[13px] text-mute">
              결과: <b className="text-ink">{c.outcome ? OUTCOME_LABEL[c.outcome] : '미입력'}</b>{' '}
              <button className="ml-1 text-lime underline-offset-2 hover:underline" onClick={() => requestMove(c.id, 'done')} type="button">
                바꾸기
              </button>
            </p>
          )}
        </section>

        <ResultDue c={c} />

        {/* 다음 행동 */}
        {c.stage !== 'done' && c.stage !== 'waiting' && (
          <section className="rounded-xl border border-line bg-panel p-3">
            <Field label="다음 행동">
              <input className={inputCls} value={c.next_action} placeholder="예: 콘티 확정" onChange={(e) => update(c.id, { next_action: e.target.value })} />
            </Field>
            <div className="mt-2 flex items-center gap-2">
              <input className={`${inputCls} num max-w-[180px]`} type="date" value={c.next_due || ''} onChange={(e) => update(c.id, { next_due: e.target.value || null })} aria-label="다음 행동 기한" />
              <Button size="sm" variant="ghost" onClick={() => update(c.id, { next_due: kstDate() })}>
                오늘
              </Button>
              {(c.stage === 'todo' || c.stage === 'doing') && (
                <label className="ml-auto flex items-center gap-2 text-[12px] text-mute">
                  진척 <span className="num w-9 text-right text-ink">{c.progress}%</span>
                  <input type="range" min={0} max={100} step={5} value={c.progress} onChange={(e) => update(c.id, { progress: Number(e.target.value) })} className="w-24 accent-[var(--lime)]" />
                </label>
              )}
            </div>
          </section>
        )}

        {/* 일정 · 상금 */}
        <section className="space-y-3">
          <div className="flex items-end gap-3">
            <div className="flex-1">
              <Field label="접수 마감" hint={c.deadline_at && !c.deadline_time_known ? '시각 확인 필요 — 공고에서 읽은 추정값' : undefined}>
                <input className={`${inputCls} num`} type="datetime-local" value={toLocalInput(c.deadline_at)} onChange={(e) => update(c.id, { deadline_at: fromLocalInput(e.target.value), deadline_time_known: true }, '마감 수정')} />
              </Field>
            </div>
            <Dday d={d} className="mb-2" />
          </div>
          {c.deadline_at && !c.deadline_time_known && (
            <button type="button" onClick={() => update(c.id, { deadline_time_known: true }, '마감 시각 확인')} className="text-[12px] text-mute underline-offset-2 hover:text-lime hover:underline">
              공고에서 마감 시각이 맞는지 확인했어요
            </button>
          )}
          <SheetDeadlineChanged c={c} />
          <Field label="상금 · 혜택">
            <input className={inputCls} value={c.prize} onChange={(e) => update(c.id, { prize: e.target.value })} />
          </Field>
        </section>

        {c.stage !== 'done' && <AnalysisView c={c} />}

        {c.stage !== 'inbox' && <Checklist c={c} />}

        <ResultPlace c={c} />

        {c.sheet && <SheetInfo c={c} />}

        <section>
          <Field label="메모">
            <textarea className={textareaCls} rows={4} value={c.memo} onChange={(e) => update(c.id, { memo: e.target.value })} placeholder="작년 수상작 메모 · 아이디어 · 주의할 점" />
          </Field>
        </section>

        <Events c={c} />
      </div>
    </>
  );
}

function SheetInfo({ c }: { c: Contest }) {
  const s = c.sheet!;
  const [open, setOpen] = useState(false);
  return (
    <section className="rounded-xl border border-line bg-panel">
      <div className="flex items-center justify-between px-3 pt-3">
        <h3 className="text-[12px] font-bold text-mute">레이더 시트 정보</h3>
        <span className="text-[11px] text-faint">{relative(s.fetchedAt)} 받음 · 원문 확인 전 참고용</span>
      </div>
      <dl className="grid grid-cols-[72px_1fr] gap-x-3 gap-y-2 px-3 py-3 text-[13px]">
        <dt className="text-faint">주최등급</dt>
        <dd>
          {s.hostGrade || '—'} {s.classification && <span className="text-mute">· {s.classification}</span>}
          {s.reason && <span className="block text-[12px] text-faint">{s.reason}</span>}
        </dd>
        <dt className="text-faint">분야</dt>
        <dd>{s.field || '—'}</dd>
        <dt className="text-faint">응모대상</dt>
        <dd>{s.target || '—'}</dd>
        <dt className="text-faint">점수</dt>
        <dd className="num">
          {s.score} {s.keywords.length > 0 && <span className="font-sans text-mute">· {s.keywords.join(', ')}</span>}
        </dd>
        <dt className="text-faint">AI 조건</dt>
        <dd>
          {s.ai.label ? <Badge tone={s.ai.label === '금지' ? 'coral' : s.ai.label.includes('필수') ? 'lime' : 'mute'}>{s.ai.label}</Badge> : '언급 없음'}
          {s.ai.text && <span className="mt-1 block text-[12.5px] leading-relaxed text-mute">{s.ai.text}</span>}
        </dd>
        <dt className="text-faint">저작권</dt>
        <dd>
          {s.copyright.labels.length ? (
            <span className="flex flex-wrap gap-1">
              {s.copyright.labels.map((l) => (
                <Badge key={l} tone={l === '주최 귀속' ? 'amber' : 'mute'}>
                  {l}
                </Badge>
              ))}
            </span>
          ) : (
            '—'
          )}
          {s.copyright.text && <span className="mt-1 block text-[12.5px] leading-relaxed text-mute">{s.copyright.text}</span>}
        </dd>
      </dl>
      {s.summary && (
        <div className="border-t border-line px-3 py-2">
          <button type="button" className="text-[12px] font-semibold text-mute hover:text-ink" onClick={() => setOpen(!open)}>
            {open ? '상세요약 접기' : '상세요약 펼치기'}
          </button>
          {open && <p className="mt-2 whitespace-pre-wrap text-[12.5px] leading-relaxed text-mute">{s.summary.replace(/ ○ /g, '\n○ ')}</p>}
        </div>
      )}
    </section>
  );
}

function Events({ c }: { c: Contest }) {
  const loadEvents = useStore((s) => s.loadEvents);
  const [events, setEvents] = useState<ContestEvent[] | null>(null);
  const stamp = c.status_changed_at;
  useEffect(() => {
    let live = true;
    loadEvents(c.id)
      .then((e) => live && setEvents(e))
      .catch(() => live && setEvents([]));
    return () => {
      live = false;
    };
  }, [c.id, stamp, loadEvents]);
  return (
    <section>
      <h3 className="mb-2 flex items-center gap-1.5 text-[12px] font-bold text-mute">
        <History size={13} /> 기록
      </h3>
      {!events ? (
        <p className="text-[12px] text-faint">불러오는 중…</p>
      ) : events.length === 0 ? (
        <p className="text-[12px] text-faint">기록 없음</p>
      ) : (
        <ol className="space-y-1.5 border-l border-line pl-3">
          {events.slice(0, 30).map((e) => (
            <li key={e.id} className="text-[12.5px] text-mute">
              <span className="num mr-2 text-faint">{formatKst(e.at)}</span>
              {e.text}
            </li>
          ))}
        </ol>
      )}
      <p className="mt-3 text-[11px] text-faint">
        추가 {formatKst(c.created_at)} · 마지막 손댄 때 {relative(c.touched_at)}
      </p>
    </section>
  );
}

/** 제목 — 내용 길이만큼만 높이를 잡는 textarea */
function AutoTitle({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const ref = useRef<HTMLTextAreaElement>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${el.scrollHeight}px`;
  }, [value]);
  return (
    <textarea
      ref={ref}
      className="block w-full resize-none overflow-hidden bg-transparent text-[19px] font-bold leading-snug text-ink focus:outline-none"
      rows={1}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      aria-label="공모전 이름"
    />
  );
}

/** 시트의 마감일이 앱에 적어 둔 마감일과 다를 때 — 연장 · 정정을 조용히 놓치지 않도록 */
function SheetDeadlineChanged({ c }: { c: Contest }) {
  const update = useStore((s) => s.update);
  const sheetEnd = c.sheet?.endDate;
  if (!c.sheet || !sheetEnd || !c.deadline_at) return null;
  if (formatKst(c.deadline_at, false) === formatKst(`${sheetEnd}T12:00:00+09:00`, false) || c.sheet.endAck === sheetEnd) return null;
  const take = () => {
    const dl = deadlineFrom(sheetEnd, `${c.notice_text} ${c.sheet?.summary || ''}`);
    update(c.id, { deadline_at: dl.iso, deadline_time_known: false }, '시트 마감일로 바꿈');
  };
  const keep = () => update(c.id, { sheet: { ...c.sheet!, endAck: sheetEnd } }, '시트 마감일 차이 확인');
  return (
    <div className="rounded-lg border border-amber/40 bg-amber/10 px-3 py-2.5 text-[12.5px]">
      <p className="text-amber">
        시트의 마감일은 <b className="num">{formatKst(`${sheetEnd}T12:00:00+09:00`, false)}</b>인데 앱에는 <b className="num">{formatKst(c.deadline_at, false)}</b>로 되어 있어요. 연장 · 정정이 있었는지 공고를 확인하세요.
      </p>
      <div className="mt-2 flex gap-2">
        <Button size="sm" variant="ghost" onClick={take}>
          시트 값으로 바꾸기
        </Button>
        <Button size="sm" variant="ghost" onClick={keep}>
          지금 값이 맞아요
        </Button>
      </div>
    </div>
  );
}
