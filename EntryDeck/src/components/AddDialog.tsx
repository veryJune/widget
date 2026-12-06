// + 추가 — 공고 붙여넣기(→ 분석) 또는 직접 입력
import { useState, type ReactNode } from 'react';
import { ClipboardPaste, PenLine } from 'lucide-react';
import { guessFromNotice } from '../lib/analysis';
import { fromLocalInput } from '../lib/dates';
import { safeUrl } from '../lib/util';
import { useStore } from '../store';
import { Button, Field, Modal, inputCls, textareaCls } from './ui';

type Mode = 'paste' | 'manual';

export function AddDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const addManual = useStore((s) => s.addManual);
  const select = useStore((s) => s.select);
  const openAnalyze = useStore((s) => s.openAnalyze);
  const [mode, setMode] = useState<Mode>('paste');
  const [title, setTitle] = useState('');
  const [url, setUrl] = useState('');
  const [deadline, setDeadline] = useState('');
  const [notice, setNotice] = useState('');

  const guess = mode === 'paste' ? guessFromNotice(notice) : null;
  const finalTitle = (mode === 'paste' ? title.trim() || guess?.title : title.trim()) || '';
  const finalUrl = safeUrl(url.trim()) || (mode === 'paste' ? guess?.url : '') || '';
  const canSubmit = mode === 'paste' ? Boolean(notice.trim() || finalUrl) : Boolean(title.trim());

  const reset = () => {
    setTitle('');
    setUrl('');
    setDeadline('');
    setNotice('');
  };
  const submit = () => {
    if (!canSubmit) return;
    const c = addManual({
      title: finalTitle || '제목 확인 필요',
      url: finalUrl,
      deadline_at: mode === 'manual' ? fromLocalInput(deadline) : null,
      notice_text: mode === 'paste' ? notice.trim() : '',
      source: mode,
    });
    reset();
    onClose();
    select(c.id);
    if (mode === 'paste') openAnalyze(c.id);
  };

  const tab = (m: Mode, label: string, icon: ReactNode) => (
    <button type="button" onClick={() => setMode(m)} className={`flex h-9 flex-1 items-center justify-center gap-1.5 rounded-md text-[13px] font-semibold transition ${mode === m ? 'bg-raise text-ink' : 'text-mute hover:text-ink'}`}>
      {icon} {label}
    </button>
  );

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="공모전 추가"
      width={520}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            취소
          </Button>
          <Button variant="primary" onClick={submit} disabled={!canSubmit}>
            {mode === 'paste' ? '수신함에 넣고 분석' : '수신함에 넣기'}
          </Button>
        </>
      }
    >
      <div className="mb-4 flex gap-1 rounded-lg border border-line p-1">
        {tab('paste', '공고 붙여넣기', <ClipboardPaste size={14} />)}
        {tab('manual', '직접 입력', <PenLine size={14} />)}
      </div>
      <form
        className="space-y-3"
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        {mode === 'paste' ? (
          <>
            <Field label="공고 원문" hint="카톡 · 메일 · 홈페이지 글">
              <textarea className={`${textareaCls} h-[160px] text-[13px]`} value={notice} onChange={(e) => setNotice(e.target.value)} placeholder="공고문을 그대로 붙여 넣기. PDF · 포스터만 있으면 비워 두고 링크만 넣은 뒤, 분석할 때 Claude에 파일을 첨부하세요." data-autofocus />
            </Field>
            <Field label="링크" hint={guess?.url && !url ? `원문에서 찾음: ${guess.url.slice(0, 40)}` : '선택'}>
              <input className={inputCls} value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://" inputMode="url" />
            </Field>
            <Field label="공모전 이름" hint={guess?.title && !title ? '원문 첫 줄로 짐작 — 분석 뒤 바로잡힘' : '선택'}>
              <input className={inputCls} value={title} onChange={(e) => setTitle(e.target.value)} placeholder={guess?.title || '분석하면 채워져요'} />
            </Field>
            <p className="text-[12px] leading-relaxed text-faint">넣고 나면 분석 창이 열려요: 프롬프트 복사 → 내 Claude에서 실행 → 답 붙여넣기. API 비용은 없어요.</p>
          </>
        ) : (
          <>
            <Field label="공모전 이름">
              <input className={inputCls} value={title} onChange={(e) => setTitle(e.target.value)} data-autofocus />
            </Field>
            <Field label="링크" hint="선택">
              <input className={inputCls} value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://" inputMode="url" />
            </Field>
            <Field label="접수 마감" hint="선택 · 한국 시간">
              <input className={`${inputCls} num`} type="datetime-local" value={deadline} onChange={(e) => setDeadline(e.target.value)} />
            </Field>
          </>
        )}
        <button type="submit" hidden />
      </form>
    </Modal>
  );
}
