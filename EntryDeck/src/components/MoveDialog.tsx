// 단계 이동 — '할 것 · 작업 중'으로 갈 때는 다음 행동 한 칸만, '끝'으로 갈 때는 결과를 물어봄 (PLAN 5-1)
import { useEffect, useState } from 'react';
import { create } from 'zustand';
import type { Outcome, Stage } from '../types';
import { fromLocalInput, kstDate, toLocalInput } from '../lib/dates';
import { DOING_LIMIT, OUTCOMES, STAGE_LABEL, asksNextAction } from '../lib/stages';
import { useStore } from '../store';
import { Button, Field, Modal, inputCls } from './ui';

interface MoveState {
  request: { id: string; to: Stage } | null;
  open(id: string, to: Stage): void;
  close(): void;
}

const useMove = create<MoveState>((set) => ({
  request: null,
  open: (id, to) => set({ request: { id, to } }),
  close: () => set({ request: null }),
}));

/** 어디서든 단계를 옮길 때 부름 — 물어볼 게 없으면 바로 옮김 */
export function requestMove(id: string, to: Stage) {
  const { contests, moveStage } = useStore.getState();
  const c = contests.find((x) => x.id === id);
  if (!c || c.stage === to) return;
  const needAction = asksNextAction(to) && !c.next_action.trim();
  const overLimit = to === 'doing' && contests.filter((x) => x.stage === 'doing' && !x.deleted_at).length >= DOING_LIMIT;
  // 결과 대기로 갈 때는 제출 기록(발표일 · 접수 확인)과 남은 체크를 한 번 보여 줌
  if (to === 'done' || to === 'waiting' || needAction || overLimit) useMove.getState().open(id, to);
  else moveStage(id, to);
}

export function MoveDialog() {
  const request = useMove((s) => s.request);
  const close = useMove((s) => s.close);
  const contest = useStore((s) => s.contests.find((c) => c.id === request?.id));
  const doingCount = useStore((s) => s.contests.filter((c) => c.stage === 'doing' && !c.deleted_at).length);
  const moveStage = useStore((s) => s.moveStage);
  const [action, setAction] = useState('');
  const [due, setDue] = useState('');
  const [outcome, setOutcome] = useState<Outcome>('lost');
  const [announce, setAnnounce] = useState('');
  const [receipt, setReceipt] = useState('');

  useEffect(() => {
    if (!contest) return;
    setAction(contest.next_action);
    setDue(contest.next_due || '');
    setOutcome(contest.outcome || (contest.stage === 'waiting' ? 'lost' : 'gave_up'));
    setAnnounce(toLocalInput(contest.announce_at));
    setReceipt(contest.receipt);
  }, [contest?.id, request?.to]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!request || !contest) return null;
  const to = request.to;
  const ask = asksNextAction(to);
  const overLimit = to === 'doing' && doingCount >= DOING_LIMIT;

  const submit = () => {
    if (to === 'done') moveStage(contest.id, to, { outcome });
    else if (ask) moveStage(contest.id, to, { next_action: action.trim(), next_due: due || null });
    else if (to === 'waiting') moveStage(contest.id, to, { announce_at: fromLocalInput(announce), receipt: receipt.trim() });
    else moveStage(contest.id, to);
    close();
  };

  return (
    <Modal
      open
      onClose={close}
      title={`${STAGE_LABEL[to]}(으)로 옮기기`}
      footer={
        <>
          <Button variant="ghost" onClick={close}>
            취소
          </Button>
          <Button variant="primary" onClick={submit}>
            옮기기
          </Button>
        </>
      }
    >
      <p className="mb-4 line-clamp-2 text-[14px] font-semibold">{contest.title}</p>
      {overLimit && (
        <p className="mb-4 rounded-lg border border-amber/30 bg-amber/10 px-3 py-2 text-[13px] leading-relaxed text-amber">
          작업 중이 이미 {doingCount}개입니다. 하나를 마무리하거나 '할 것'으로 미루는 걸 권해요. 그래도 옮길 수는 있어요.
        </p>
      )}
      {ask && (
        <form
          className="space-y-3"
          onSubmit={(e) => {
            e.preventDefault();
            submit();
          }}
        >
          <Field label="다음 행동은?" hint="한 줄이면 충분">
            <input className={inputCls} value={action} onChange={(e) => setAction(e.target.value)} placeholder="예: 공고 규격 정리 · 콘티 3안" data-autofocus />
          </Field>
          <Field label="언제까지">
            <div className="flex gap-2">
              <input className={`${inputCls} num`} type="date" value={due} onChange={(e) => setDue(e.target.value)} />
              <Button size="sm" className="h-10" onClick={() => setDue(kstDate())}>
                오늘
              </Button>
            </div>
          </Field>
        </form>
      )}
      {to === 'waiting' && <WaitingFields left={contest.checklist.filter((x) => !x.done).map((x) => x.text)} announce={announce} setAnnounce={setAnnounce} receipt={receipt} setReceipt={setReceipt} onSubmit={submit} />}
      {to === 'done' && (
        <div className="grid grid-cols-2 gap-2">
          {OUTCOMES.map((o) => (
            <button
              key={o.id}
              type="button"
              onClick={() => setOutcome(o.id)}
              className={`h-11 rounded-lg border text-[14px] font-semibold transition ${outcome === o.id ? 'border-lime bg-lime/10 text-lime' : 'border-line text-mute hover:text-ink'}`}
            >
              {o.label}
            </button>
          ))}
        </div>
      )}
    </Modal>
  );
}

function WaitingFields({ left, announce, setAnnounce, receipt, setReceipt, onSubmit }: { left: string[]; announce: string; setAnnounce: (v: string) => void; receipt: string; setReceipt: (v: string) => void; onSubmit: () => void }) {
  return (
    <form
      className="space-y-3"
      onSubmit={(e) => {
        e.preventDefault();
        onSubmit();
      }}
    >
      {left.length > 0 && (
        <div className="rounded-lg border border-amber/30 bg-amber/10 px-3 py-2 text-[13px] leading-relaxed text-amber">
          체크리스트 {left.length}개가 남아 있어요. 제출 전에 한 번 더 보세요.
          <ul className="mt-1 space-y-0.5 text-[12.5px] text-amber/90">
            {left.slice(0, 5).map((t) => (
              <li key={t} className="truncate">
                · {t}
              </li>
            ))}
            {left.length > 5 && <li>· 외 {left.length - 5}개</li>}
          </ul>
        </div>
      )}
      <Field label="발표" hint="모르면 비워 두기 — 제출 4주 뒤 한 번 물어봐요">
        <input className={`${inputCls} num`} type="datetime-local" value={announce} onChange={(e) => setAnnounce(e.target.value)} data-autofocus />
      </Field>
      <Field label="접수 확인" hint="접수번호 · 확인 메일 · 캡처 위치">
        <input className={inputCls} value={receipt} onChange={(e) => setReceipt(e.target.value)} placeholder="예: 접수번호 2026-0123 · 12.09 확인 메일" />
      </Field>
    </form>
  );
}
