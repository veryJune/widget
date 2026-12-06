// + 직접 추가 (붙여넣기 AI 분석은 3단계에서 이 창에 붙음)
import { useState } from 'react';
import { fromLocalInput } from '../lib/dates';
import { safeUrl } from '../lib/util';
import { useStore } from '../store';
import { Button, Field, Modal, inputCls } from './ui';

export function AddDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const addManual = useStore((s) => s.addManual);
  const select = useStore((s) => s.select);
  const [title, setTitle] = useState('');
  const [url, setUrl] = useState('');
  const [deadline, setDeadline] = useState('');
  const submit = () => {
    if (!title.trim()) return;
    const c = addManual({ title, url: safeUrl(url.trim()) || '', deadline_at: fromLocalInput(deadline) });
    setTitle('');
    setUrl('');
    setDeadline('');
    onClose();
    select(c.id);
  };
  return (
    <Modal
      open={open}
      onClose={onClose}
      title="공모전 직접 추가"
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            취소
          </Button>
          <Button variant="primary" onClick={submit} disabled={!title.trim()}>
            수신함에 넣기
          </Button>
        </>
      }
    >
      <form
        className="space-y-3"
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        <Field label="공모전 이름">
          <input className={inputCls} value={title} onChange={(e) => setTitle(e.target.value)} data-autofocus />
        </Field>
        <Field label="링크" hint="선택">
          <input className={inputCls} value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://" inputMode="url" />
        </Field>
        <Field label="접수 마감" hint="선택 · 한국 시간">
          <input className={`${inputCls} num`} type="datetime-local" value={deadline} onChange={(e) => setDeadline(e.target.value)} />
        </Field>
        <p className="text-[12px] text-faint">링크 · 스크린샷 · 공고문을 붙여 넣어 AI가 채우는 기능은 다음 단계에서 이 창에 붙어요.</p>
        <button type="submit" hidden />
      </form>
    </Modal>
  );
}
