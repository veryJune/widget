// 로그인 (Supabase 연결 시에만). 가입은 없음 — StealBook · MoodGrid 와 같은 내 계정 하나
import { useState } from 'react';
import { Loader2 } from 'lucide-react';
import { useStore } from '../store';
import { Button, Field, inputCls } from './ui';

export function Login() {
  const signIn = useStore((s) => s.signIn);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  return (
    <main className="flex min-h-full items-center justify-center px-6 py-16">
      <form
        className="w-full max-w-[360px]"
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          setError('');
          try {
            await signIn(email.trim(), password);
          } catch (err) {
            setError((err as Error).message || '로그인하지 못했습니다.');
          } finally {
            setBusy(false);
          }
        }}
      >
        <Logo className="mb-6" />
        <h1 className="text-[28px] font-extrabold tracking-tight">EntryDeck</h1>
        <p className="mb-8 mt-2 text-[14px] text-mute">공모전을 놓치지 않게 — 오늘 할 일부터 발표까지.</p>
        <div className="space-y-4">
          <Field label="이메일">
            <input className={inputCls} type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} data-autofocus />
          </Field>
          <Field label="비밀번호">
            <input className={inputCls} type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} />
          </Field>
          {error && (
            <p role="alert" className="text-[13px] text-coral">
              {error}
            </p>
          )}
          <Button variant="primary" type="submit" disabled={busy} className="h-11 w-full">
            {busy && <Loader2 size={16} className="animate-spin" />} 로그인
          </Button>
        </div>
      </form>
    </main>
  );
}

export function Logo({ className = '' }: { className?: string }) {
  return (
    <span className={`inline-flex h-10 w-10 items-center justify-center rounded-xl bg-lime text-on-lime ${className}`}>
      <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" aria-hidden>
        <path d="M5 6h14M5 12h10M5 18h6" />
      </svg>
    </span>
  );
}
