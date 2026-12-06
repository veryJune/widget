// 상세 — 제출 체크리스트 · 결과 보는 곳 (PLAN 3-1 · 3-7)
import { useState } from 'react';
import { Check, ExternalLink, ListChecks, Plus, Search, Trophy, X } from 'lucide-react';
import type { CheckItem, Contest, LinkKind, SavedLink } from '../types';
import { checklistCount, defaultChecklist } from '../lib/checklist';
import { ddayOf, fromLocalInput, toLocalInput } from '../lib/dates';
import { ANNOUNCE_METHODS, directSearchLinks } from '../lib/results';
import { hostOf, safeUrl, uid } from '../lib/util';
import { useStore } from '../store';
import { requestMove } from './MoveDialog';
import { Button, Field, IconButton, inputCls } from './ui';

/* ---------------- 제출 체크리스트 ---------------- */

export function Checklist({ c }: { c: Contest }) {
  const update = useStore((s) => s.update);
  const [draft, setDraft] = useState('');
  const { done, total } = checklistCount(c);
  const set = (checklist: CheckItem[], log?: string) => update(c.id, { checklist }, log);
  const add = () => {
    const text = draft.trim();
    if (!text) return;
    set(c.checklist.concat({ id: uid(), text, done: false }));
    setDraft('');
  };

  return (
    <section className="rounded-xl border border-line bg-panel">
      <header className="flex items-center gap-2 px-3 pt-3">
        <ListChecks size={14} className="text-lime" />
        <h3 className="text-[12px] font-bold text-mute">제출 체크리스트</h3>
        {total > 0 && (
          <span className={`num text-[12px] ${done === total ? 'text-lime' : 'text-faint'}`}>
            {done}/{total}
          </span>
        )}
        {total > 0 && (
          <div className="ml-auto h-1 w-20 overflow-hidden rounded-full bg-raise">
            <div className="h-full rounded-full bg-lime transition-all" style={{ width: `${(done / total) * 100}%` }} />
          </div>
        )}
      </header>

      <div className="px-3 py-2">
        {total === 0 ? (
          <div className="flex flex-wrap items-center gap-2 py-1">
            <Button size="sm" onClick={() => set(defaultChecklist(c), '체크리스트 기본 항목 넣음')}>
              <ListChecks size={14} /> 기본 항목 넣기
            </Button>
            <span className="text-[12px] text-faint">규격 · 파일명 · 서류 · AI 표기 · 라이선스 · 접수 캡처</span>
          </div>
        ) : (
          <ul className="space-y-0.5">
            {c.checklist.map((item) => (
              <li key={item.id} className="group flex items-start gap-2 rounded-md px-1 py-1 hover:bg-raise/50">
                <button
                  type="button"
                  aria-label={item.done ? '체크 해제' : '체크'}
                  onClick={() => set(c.checklist.map((x) => (x.id === item.id ? { ...x, done: !x.done } : x)))}
                  className={`mt-0.5 flex h-[18px] w-[18px] shrink-0 items-center justify-center rounded border transition ${item.done ? 'border-lime bg-lime text-on-lime' : 'border-faint hover:border-lime'}`}
                >
                  {item.done && <Check size={12} strokeWidth={3} />}
                </button>
                <input
                  className={`min-w-0 flex-1 bg-transparent text-[13px] leading-snug focus:outline-none ${item.done ? 'text-faint line-through' : 'text-ink'}`}
                  value={item.text}
                  onChange={(e) => set(c.checklist.map((x) => (x.id === item.id ? { ...x, text: e.target.value } : x)))}
                  aria-label="체크 항목"
                />
                <button type="button" aria-label="항목 지우기" onClick={() => set(c.checklist.filter((x) => x.id !== item.id))} className="text-faint opacity-60 hover:text-coral group-hover:opacity-100">
                  <X size={14} />
                </button>
              </li>
            ))}
          </ul>
        )}
        <form
          className="mt-1 flex items-center gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            add();
          }}
        >
          <Plus size={14} className="ml-1 shrink-0 text-faint" />
          <input className="h-8 min-w-0 flex-1 bg-transparent text-[13px] placeholder:text-faint focus:outline-none" value={draft} onChange={(e) => setDraft(e.target.value)} placeholder="항목 추가 (Enter)" />
        </form>
      </div>

      {(c.stage === 'waiting' || c.stage === 'done' || c.receipt) && (
        <div className="border-t border-line px-3 py-3">
          <Field label="접수 확인" hint="접수번호 · 확인 메일 · 캡처 위치">
            <input className={inputCls} value={c.receipt} onChange={(e) => update(c.id, { receipt: e.target.value })} placeholder="예: 접수번호 2026-0123" />
          </Field>
        </div>
      )}
    </section>
  );
}

/* ---------------- 발표 지남 배너 ---------------- */

export function ResultDue({ c }: { c: Contest }) {
  const moveStage = useStore((s) => s.moveStage);
  const a = ddayOf(c.announce_at);
  if (c.stage !== 'waiting' || a === null || a > 0) return null;
  const where = safeUrl(c.announce_url) || safeUrl(c.official_url);
  return (
    <section className="rounded-xl border border-sky/30 bg-sky/10 p-3">
      <p className="flex items-center gap-2 text-[13.5px] font-bold text-sky">
        <Trophy size={15} /> {a === 0 ? '오늘 발표예요' : `발표 ${-a}일 지났어요`} — 결과 확인
      </p>
      <div className="mt-2.5 flex flex-wrap gap-2">
        {where && (
          <a href={where} target="_blank" rel="noreferrer noopener" className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-sky/20 px-3 text-[13px] font-semibold text-sky hover:bg-sky/30">
            발표 보러 가기 <ExternalLink size={13} />
          </a>
        )}
        <Button size="sm" variant="primary" onClick={() => moveStage(c.id, 'done', { outcome: 'won' })}>
          수상
        </Button>
        <Button size="sm" onClick={() => moveStage(c.id, 'done', { outcome: 'lost' })}>
          낙선
        </Button>
        <Button size="sm" variant="ghost" onClick={() => requestMove(c.id, 'done')}>
          그 밖에…
        </Button>
      </div>
    </section>
  );
}

/* ---------------- 결과 보는 곳 ---------------- */

export function ResultPlace({ c }: { c: Contest }) {
  const update = useStore((s) => s.update);
  const announceUrl = safeUrl(c.announce_url);
  const past = c.links.filter((l) => l.kind === 'past');
  return (
    <section className="rounded-xl border border-line bg-panel">
      <header className="flex items-center gap-2 px-3 pt-3">
        <Trophy size={14} className="text-sky" />
        <h3 className="text-[12px] font-bold text-mute">결과 보는 곳</h3>
      </header>

      {/* 이번 회차 발표 */}
      <div className="space-y-2.5 px-3 py-3">
        <p className="text-[11.5px] font-bold text-faint">이번 회차 발표</p>
        <div className="grid grid-cols-[1fr_auto] gap-2">
          <input
            className={`${inputCls} num`}
            type="datetime-local"
            value={toLocalInput(c.announce_at)}
            onChange={(e) => update(c.id, { announce_at: fromLocalInput(e.target.value) }, '발표일 수정')}
            aria-label="발표 일시"
          />
          <select className={`${inputCls} w-[132px]`} value={c.announce_method} onChange={(e) => update(c.id, { announce_method: e.target.value })} aria-label="발표 방법">
            <option value="">발표 방법</option>
            {ANNOUNCE_METHODS.map((m) => (
              <option key={m}>{m}</option>
            ))}
          </select>
        </div>
        <div className="flex gap-2">
          <input className={inputCls} value={c.announce_url} onChange={(e) => update(c.id, { announce_url: e.target.value.trim() })} placeholder="발표 게시판 링크 (https://…)" aria-label="발표 링크" />
          {announceUrl && (
            <a href={announceUrl} target="_blank" rel="noreferrer noopener" aria-label="발표 링크 열기" className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-raise text-mute hover:text-ink">
              <ExternalLink size={15} />
            </a>
          )}
        </div>
        {c.stage === 'waiting' && !c.announce_at && <p className="text-[12px] text-faint">발표일을 모르면 비워 두세요 — 제출 4주 뒤 오늘 화면에서 한 번 물어봐요.</p>}
      </div>

      {/* 지난 회차 결과 */}
      <div className="space-y-2 border-t border-line px-3 py-3">
        <p className="text-[11.5px] font-bold text-faint">지난 회차 결과 · 수상작</p>
        <LinkList c={c} kind="past" items={past} empty="아직 없음 — 아래 직접 찾기로 찾아 링크를 붙여 두면 기획 시작 프롬프트에 들어가요." />
        <LinkAdd c={c} kind="past" placeholder="수상작 발표 · 갤러리 · 재생목록 링크" />
      </div>

      {/* 직접 찾기 */}
      <div className="border-t border-line px-3 py-3">
        <p className="mb-2 flex items-center gap-1.5 text-[11.5px] font-bold text-faint">
          <Search size={12} /> 직접 찾기 <span className="font-normal">· 새 탭에서 검색 (비용 없음)</span>
        </p>
        <div className="flex flex-wrap gap-1.5">
          {directSearchLinks(c).map((l) => (
            <a key={l.id} href={l.url} target="_blank" rel="noreferrer noopener" className="inline-flex h-8 items-center gap-1 rounded-lg border border-line px-2.5 text-[12.5px] font-semibold text-mute hover:border-faint hover:text-ink">
              {l.label} <span className="font-normal text-faint">{l.hint}</span>
            </a>
          ))}
        </div>
      </div>
    </section>
  );
}

export function LinkList({ c, kind, items, empty }: { c: Contest; kind: LinkKind; items: SavedLink[]; empty?: string }) {
  const update = useStore((s) => s.update);
  if (!items.length) return empty ? <p className="text-[12px] leading-relaxed text-faint">{empty}</p> : null;
  return (
    <ul className="space-y-1">
      {items.map((l) => {
        const href = safeUrl(l.url);
        return (
          <li key={l.id} className="group flex items-center gap-2 rounded-md px-1 py-1 hover:bg-raise/50">
            <ExternalLink size={13} className="shrink-0 text-faint" />
            {href ? (
              <a href={href} target="_blank" rel="noreferrer noopener" className="min-w-0 flex-1 truncate text-[13px] text-ink hover:text-lime">
                {l.label || hostOf(href)} <span className="text-[11.5px] text-faint">{l.label ? hostOf(href) : ''}</span>
              </a>
            ) : (
              <span className="min-w-0 flex-1 truncate text-[13px] text-faint">{l.url}</span>
            )}
            <IconButton
              label="링크 지우기"
              className="h-7 w-7 opacity-60 group-hover:opacity-100"
              onClick={() => update(c.id, { links: c.links.filter((x) => x.id !== l.id) }, kind === 'plan' ? '기획 대화 링크 지움' : '링크 지움')}
            >
              <X size={13} />
            </IconButton>
          </li>
        );
      })}
    </ul>
  );
}

export function LinkAdd({ c, kind, placeholder }: { c: Contest; kind: LinkKind; placeholder: string }) {
  const update = useStore((s) => s.update);
  const toast = useStore((s) => s.toast);
  const [url, setUrl] = useState('');
  const [label, setLabel] = useState('');
  const submit = () => {
    const href = safeUrl(url.trim());
    if (!href) {
      toast('https:// 로 시작하는 링크를 넣어 주세요', 'error');
      return;
    }
    const link: SavedLink = { id: uid(), kind, url: href, label: label.trim(), at: new Date().toISOString() };
    update(c.id, { links: c.links.concat(link) }, kind === 'plan' ? '기획 대화 링크 저장' : `링크 저장${link.label ? ` · ${link.label}` : ''}`);
    setUrl('');
    setLabel('');
  };
  return (
    <form
      className="grid grid-cols-[1fr_auto] gap-2 sm:grid-cols-[1fr_120px_auto]"
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
    >
      <input className={`${inputCls} h-9 text-[13px]`} value={url} onChange={(e) => setUrl(e.target.value)} placeholder={placeholder} inputMode="url" />
      <input className={`${inputCls} hidden h-9 text-[13px] sm:block`} value={label} onChange={(e) => setLabel(e.target.value)} placeholder="이름 (선택)" />
      <Button type="submit" size="sm" className="h-9" disabled={!url.trim()}>
        저장
      </Button>
    </form>
  );
}
