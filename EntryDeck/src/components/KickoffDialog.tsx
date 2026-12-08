// 기획 시작 — 공모전 정보 + 내 제작 조건을 묶은 Claude 전달용 프롬프트 (PLAN 3-8)
import { useEffect, useMemo, useState } from 'react';
import { Check, Copy, Download, ExternalLink, MessageSquare } from 'lucide-react';
import { DESKTOP_LINK_LIMIT, FRAMES, IDEA_COUNTS, buildIdeas, buildKickoff, buildMoreIdeas, buildPlan, desktopLink, loadKickoffOptions, saveKickoffOptions, type KickoffConditions, type KickoffOptions } from '../lib/kickoff';
import { copyText } from '../lib/clipboard';
import { useStore } from '../store';
import { LinkAdd, LinkList } from './DetailSections';
import { Button, Field, Modal, inputCls, textareaCls } from './ui';

type Stage = 1 | 2 | 3;
const STAGE_HELP: Record<Stage, string> = {
  1: '1차 — 사실 확인 · 심사 해석 · 수상작 경향 · 브리프 (아이디어는 아직 안 냄)',
  2: '2차 — 아이디어 발산(최소 10개) → 번호로 3안 수렴',
  3: '3차 — 고른 안의 1쪽 기획안',
};

const COND_FIELDS: { key: keyof KickoffConditions; label: string }[] = [
  { key: 'people', label: '인원' },
  { key: 'time', label: '쓸 수 있는 시간' },
  { key: 'budget', label: '예산' },
  { key: 'tools', label: '도구' },
  { key: 'shoot', label: '촬영' },
  { key: 'look', label: '선호 룩' },
];

export function KickoffDialog() {
  const id = useStore((s) => s.kickoffId);
  const close = () => useStore.getState().openKickoff(null);
  const c = useStore((s) => s.contests.find((x) => x.id === s.kickoffId));
  if (!id || !c) return null;
  return (
    <Modal open onClose={close} title="기획 시작" width={760}>
      <KickoffBody key={c.id} contestId={c.id} />
    </Modal>
  );
}

function KickoffBody({ contestId }: { contestId: string }) {
  const c = useStore((s) => s.contests.find((x) => x.id === contestId))!;
  const toast = useStore((s) => s.toast);
  const [o, setO] = useState<KickoffOptions>(() => loadKickoffOptions());
  const [stage, setStage] = useState<Stage>(1);
  const [mode, setMode] = useState<'same' | 'fresh'>('same');
  const [copied, setCopied] = useState<string | null>(null);
  const [showConditions, setShowConditions] = useState(false);

  useEffect(() => saveKickoffOptions(o), [o]);
  const prompts = useMemo(
    () => ({
      1: buildKickoff(c, o),
      2: buildIdeas(c, o, mode),
      3: buildPlan(c),
    }),
    [c, o, mode],
  );
  const prompt = prompts[stage];
  const more = useMemo(() => buildMoreIdeas(o), [o]);
  const link = desktopLink(prompt);
  const plans = c.links.filter((l) => l.kind === 'plan');

  const copy = async (key: string, text: string) => {
    const ok = await copyText(text);
    if (!ok) return toast('복사하지 못했어요 — 미리보기를 길게 눌러 직접 복사하세요', 'error');
    setCopied(key);
    setTimeout(() => setCopied(null), 1800);
  };
  const download = () => {
    const blob = new Blob([`# 기획 시작 — ${c.title}\n\n## 1차 분석\n\n${prompts[1]}\n\n## 2차 아이디어 (분석이 끝난 뒤)\n\n${prompts[2]}\n\n## 3차 기획안 (안을 고른 뒤)\n\n${prompts[3]}\n`], { type: 'text/markdown;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `기획시작_${c.title.replace(/[\\/:*?"<>|]+/g, ' ').slice(0, 40).trim() || 'contest'}.md`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };

  const toggleFrame = (f: string) => setO({ ...o, frames: o.frames.includes(f) ? o.frames.filter((x) => x !== f) : o.frames.concat(f) });
  const inc = (k: keyof KickoffOptions['include'], label: string, disabled = false) => (
    <label className={`flex items-center gap-2 text-[13px] ${disabled ? 'text-faint' : 'text-ink'}`}>
      <input type="checkbox" className="h-4 w-4 accent-[var(--lime)]" checked={o.include[k] && !disabled} disabled={disabled} onChange={(e) => setO({ ...o, include: { ...o.include, [k]: e.target.checked } })} />
      {label}
    </label>
  );
  const pastCount = c.links.filter((l) => l.kind === 'past').length;

  return (
    <div className="grid gap-5 md:grid-cols-[260px_1fr]">
      {/* 고르는 칸 */}
      <div className="space-y-5">
        {stage === 1 && (
        <div>
          <p className="mb-2 text-[12px] font-bold text-mute">넣을 정보</p>
          <div className="space-y-1.5">
            {inc('summary', '레이더 요약', !c.sheet?.summary)}
            {inc('clauses', 'AI · 저작권 조항 문장', !c.sheet)}
            {inc('past', `지난 수상작 링크 ${pastCount}개`, !pastCount)}
            {inc('memo', '내 메모', !c.memo.trim())}
          </div>
          <div className="mt-3" />
          <Field label="첨부할 파일" hint="공고 PDF · 포스터 권장">
            <input className={`${inputCls} mt-1 h-9 text-[13px]`} value={o.attachment} onChange={(e) => setO({ ...o, attachment: e.target.value })} placeholder="예: 공고문.pdf" />
          </Field>
        </div>
        )}

        {stage === 2 && (
        <div className="space-y-4">
        <div>
          <p className="mb-2 text-[12px] font-bold text-mute">어디서 이어 가나요</p>
          <div className="space-y-1.5 text-[13px]">
            {([['same', '1차와 같은 대화 (추천)', '첨부 파일과 분석을 그대로 이어 씀'], ['fresh', '새 대화 + 브리프만', '맥락이 깨끗해 더 자유롭게 나옴']] as const).map(([v, l, d]) => (
              <label key={v} className="flex cursor-pointer items-start gap-2">
                <input type="radio" name="idea-mode" className="mt-1 accent-[var(--lime)]" checked={mode === v} onChange={() => setMode(v)} />
                <span><span className="font-semibold text-ink">{l}</span><br /><span className="text-[12px] text-faint">{d}</span></span>
              </label>
            ))}
          </div>
        </div>
        <div>
          <p className="mb-2 flex items-baseline justify-between text-[12px] font-bold text-mute">
            사고 프레임 <span className="font-normal text-faint">{o.frames.length}개</span>
          </p>
          <div className="flex flex-wrap gap-1.5">
            {FRAMES.map((f) => {
              const on = o.frames.includes(f);
              return (
                <button key={f} type="button" onClick={() => toggleFrame(f)} className={`h-7 rounded-md border px-2 text-[12px] font-semibold transition ${on ? 'border-lime/50 bg-lime/10 text-lime' : 'border-line text-mute hover:text-ink'}`}>
                  {f}
                </button>
              );
            })}
          </div>
          <div className="mt-3 flex items-center gap-2 text-[13px]">
            <span className="whitespace-nowrap text-mute">아이디어</span>
            {IDEA_COUNTS.map((n) => (
              <button key={n} type="button" onClick={() => setO({ ...o, ideaCount: n })} className={`num h-7 w-9 rounded-md border text-[12.5px] font-bold ${o.ideaCount === n ? 'border-lime/50 bg-lime/10 text-lime' : 'border-line text-mute'}`}>
                {n}
              </button>
            ))}
            <span className="whitespace-nowrap text-mute">개 이상</span>
          </div>
        </div>
        </div>
        )}

        {stage !== 3 && (stage === 1 || mode === 'fresh') && (
        <div>
          <button type="button" onClick={() => setShowConditions(!showConditions)} className="text-[12px] font-bold text-mute hover:text-ink">
            내 제작 조건 {showConditions ? '접기' : '고치기'} <span className="font-normal text-faint">· 이 기기에 기억</span>
          </button>
          {showConditions && (
            <div className="mt-2 space-y-2">
              {COND_FIELDS.map((f) => (
                <Field key={f.key} label={f.label}>
                  <input className={`${inputCls} h-9 text-[13px]`} value={o.conditions[f.key]} onChange={(e) => setO({ ...o, conditions: { ...o.conditions, [f.key]: e.target.value } })} />
                </Field>
              ))}
            </div>
          )}
        </div>
        )}
        {stage === 3 && <p className="text-[12.5px] leading-relaxed text-faint">2차에서 마음에 드는 안을 골라, 같은 대화에 이 프롬프트를 붙여 보내세요. 맨 위 ( ) 칸에 안 번호를 적습니다.</p>}
      </div>

      {/* 미리보기 · 보내기 — 휴대폰에서는 위로 */}
      <div className="order-first min-w-0 space-y-3 md:order-none">
        <div className="flex gap-1 rounded-lg border border-line p-1">
          {([[1, '1차 분석'], [2, '2차 아이디어'], [3, '3차 기획안']] as const).map(([n, l]) => (
            <button key={n} type="button" onClick={() => setStage(n)} className={`h-8 flex-1 rounded-md text-[13px] font-semibold transition ${stage === n ? 'bg-raise text-ink' : 'text-mute hover:text-ink'}`}>
              {l}
            </button>
          ))}
        </div>
        <div className="flex items-baseline justify-between">
          <p className="text-[12px] font-bold text-mute">{STAGE_HELP[stage]}</p>
          <span className={`num text-[11.5px] ${link ? 'text-faint' : 'text-amber'}`}>{prompt.length.toLocaleString()}자</span>
        </div>
        <textarea readOnly className={`${textareaCls} h-[180px] md:h-[300px] resize-none font-mono text-[12px] leading-relaxed`} value={prompt} onFocus={(e) => e.currentTarget.select()} />
        <div className="flex flex-wrap gap-2">
          <Button variant="primary" onClick={() => void copy('main', prompt)}>
            {copied === 'main' ? <Check size={15} /> : <Copy size={15} />} {copied === 'main' ? '복사됨' : `${stage}차 복사`}
          </Button>
          {link ? (
            <a href={link} className="hidden h-10 items-center gap-1.5 rounded-lg bg-raise md:inline-flex px-4 text-[14px] font-semibold text-ink hover:bg-line">
              <ExternalLink size={15} /> Claude 데스크톱 앱에서 열기
            </a>
          ) : (
            <span className="inline-flex h-10 items-center text-[12px] text-amber">{DESKTOP_LINK_LIMIT.toLocaleString()}자가 넘어 앱 열기 링크는 잘려요 — 복사해서 붙여넣기</span>
          )}
          <Button variant="ghost" onClick={download}>
            <Download size={15} /> .md
          </Button>
        </div>
        <p className="text-[12px] leading-relaxed text-faint">
          Claude에서 <b className="text-mute">웹 검색을 켜고</b> 공고 PDF를 같이 첨부하세요. 앱 열기 링크는 내용을 채워 두기만 하고 보내지 않아요. 아이패드 · 휴대폰은 복사 → Claude 앱에 붙여넣기.
        </p>

        {stage === 2 && (
          <div className="flex items-center justify-between rounded-lg border border-line px-3 py-2">
            <p className="text-[12.5px] text-mute">더 받고 싶을 때 — 겹치지 않게 {IDEA_COUNTS[0]}개 더</p>
            <Button size="sm" variant="ghost" onClick={() => void copy('more', more)}>
              {copied === 'more' ? <Check size={14} /> : <Copy size={14} />} {copied === 'more' ? '복사됨' : '더 받기 복사'}
            </Button>
          </div>
        )}

        <div className="space-y-2 rounded-lg border border-line px-3 py-3">
          <p className="flex items-center gap-1.5 text-[12px] font-bold text-mute">
            <MessageSquare size={13} /> 기획 대화 링크
          </p>
          <LinkList c={c} kind="plan" items={plans} empty="Claude 대화를 시작한 뒤 주소를 붙여 두면 상세에서 바로 열려요." />
          <LinkAdd c={c} kind="plan" placeholder="https://claude.ai/chat/…" />
        </div>
      </div>
    </div>
  );
}
