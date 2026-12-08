// 공고 분석 — 프롬프트 복사 → 내 Claude에서 실행 → 답 붙여넣기 → 칸 채우기 (결정 4 = B)
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { Check, ClipboardPaste, Copy, ExternalLink, Sparkles } from 'lucide-react';
import { aiAnalyze } from '../lib/aiApi';
import { buildAnalysisPrompt, CHANGE_FIELD, FIELD_LABEL, missingFields, parseAnalysisReply, proposeChanges, verifyQuotes, type Analysis, type Change, type QuoteCheck } from '../lib/analysis';
import { copyText } from '../lib/clipboard';
import { noticeOf } from '../lib/fromSheet';
import { desktopLink } from '../lib/kickoff';
import { sheetApi } from '../lib/sheetApi';
import { useStore } from '../store';
import { Button, Modal, textareaCls } from './ui';

export function AnalyzeDialog() {
  const id = useStore((s) => s.analyzeId);
  const c = useStore((s) => s.contests.find((x) => x.id === s.analyzeId));
  const close = () => useStore.getState().openAnalyze(null);
  if (!id || !c) return null;
  return (
    <Modal open onClose={close} title="공고 분석" width={720}>
      <AnalyzeBody key={c.id} contestId={c.id} onDone={close} />
    </Modal>
  );
}

function Step({ n, title, children, hint }: { n: number; title: string; hint?: string; children: ReactNode }) {
  return (
    <section className="relative pl-8">
      <span className="num absolute left-0 top-0 flex h-6 w-6 items-center justify-center rounded-full bg-lime/15 text-[12px] font-bold text-lime">{n}</span>
      <p className="text-[13.5px] font-bold">{title}</p>
      {hint && <p className="mt-0.5 text-[12px] leading-relaxed text-faint">{hint}</p>}
      <div className="mt-2">{children}</div>
    </section>
  );
}

function AnalyzeBody({ contestId, onDone }: { contestId: string; onDone: () => void }) {
  const c = useStore((s) => s.contests.find((x) => x.id === contestId))!;
  const update = useStore((s) => s.update);
  const toast = useStore((s) => s.toast);
  const [notice, setNotice] = useState(c.notice_text);
  const [reply, setReply] = useState('');
  const [copied, setCopied] = useState(false);
  const [result, setResult] = useState<{ analysis: Analysis; changes: Change[]; check?: QuoteCheck } | null>(null);
  const [error, setError] = useState('');
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [loading, setLoading] = useState(false);
  const [aiBusy, setAiBusy] = useState(false);

  // 원문은 잠깐 멈췄을 때 저장
  useEffect(() => {
    if (notice === c.notice_text) return;
    const t = setTimeout(() => update(c.id, { notice_text: notice }), 800);
    return () => clearTimeout(t);
  }, [notice]); // eslint-disable-line react-hooks/exhaustive-deps

  // 시트(올콘 상세)에서 공고 원문을 직접 가져옴 — 붙여넣기 한 단계를 줄임
  const loadFromSheet = async () => {
    if (!c.alcon_id) return;
    setLoading(true);
    try {
      const { item } = await sheetApi.item(c.alcon_id);
      const text = noticeOf(item);
      if (!text) toast('시트에서 공고 원문을 읽지 못했어요 — 직접 붙여 넣거나 PDF를 첨부하세요', 'error');
      else {
        setNotice(text);
        toast(`공고 원문 ${text.length.toLocaleString()}자를 가져왔어요`);
      }
    } catch (e) {
      toast((e as Error).message, 'error');
    } finally {
      setLoading(false);
    }
  };

  const prompt = useMemo(() => buildAnalysisPrompt(c, notice), [c, notice]);
  const link = desktopLink(prompt);

  const copy = async () => {
    if (!(await copyText(prompt))) return toast('복사하지 못했어요', 'error');
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };
  const read = (text = reply, by?: string) => {
    const r = parseAnalysisReply(text);
    if (!r.ok) {
      setError(r.error);
      setResult(null);
      return;
    }
    setError('');
    const analysis = by ? { ...r.analysis, by } : r.analysis;
    const changes = proposeChanges(c, analysis);
    // 자동 분석은 모델이 적은 근거 문장이 공고에 실제로 있는지 확인 — 못 찾은 칸은 기본으로 체크하지 않음
    const check = by ? verifyQuotes(analysis, notice) : undefined;
    const doubtful = new Set(check?.unverified ?? []);
    setResult({ analysis, changes, check });
    setPicked(new Set(changes.filter((x) => x.suggested && !doubtful.has(CHANGE_FIELD[x.key])).map((x) => x.key)));
  };
  // 자동 분석(Gemini 무료): 한 번 누르면 한 번만 부름 — 진행 중에는 다시 못 누르게 막음
  const runAi = async () => {
    if (aiBusy || !notice.trim()) return;
    setAiBusy(true);
    setError('');
    try {
      const r = await aiAnalyze(buildAnalysisPrompt(c, notice, 'api'));
      setReply(r.text);
      read(r.text, `gemini:${r.model}`);
      toast(`자동 분석 완료 · 오늘 ${r.used}/${r.cap}회 사용`);
    } catch (e) {
      setResult(null);
      setError((e as Error).message);
    } finally {
      setAiBusy(false);
    }
  };
  const pasteFromClipboard = async () => {
    try {
      const t = await navigator.clipboard.readText();
      setReply(t);
      read(t);
    } catch {
      toast('클립보드를 읽을 수 없어요 — 아래 칸에 직접 붙여 넣어 주세요', 'error');
    }
  };
  const apply = () => {
    if (!result) return;
    const patch = Object.assign({}, ...result.changes.filter((x) => picked.has(x.key)).map((x) => x.patch));
    update(c.id, { ...patch, analysis: result.analysis, notice_text: notice }, `공고 분석 반영${picked.size ? ` · ${result.changes.filter((x) => picked.has(x.key)).map((x) => x.label).join(', ')}` : ''}`);
    toast('공고 분석을 반영했어요');
    onDone();
  };

  const miss = result ? missingFields(result.analysis) : null;

  return (
    <div className="space-y-6">
      <Step n={1} title="공고 원문 (선택)" hint="PDF · 포스터는 Claude 대화에 파일로 첨부하는 게 더 정확해요. 그럴 땐 이 칸을 비워 두세요. 카톡 · 메일로 받은 글은 여기에 붙여 넣기.">
        <textarea className={`${textareaCls} h-[110px] text-[13px]`} value={notice} onChange={(e) => setNotice(e.target.value)} placeholder="공고문 텍스트 붙여넣기" />
        {c.alcon_id && !notice.trim() && (
          <div className="mt-2">
            <Button size="sm" variant="ghost" onClick={() => void loadFromSheet()} disabled={loading}>
              {loading ? '가져오는 중…' : '시트에서 공고 원문 가져오기'}
            </Button>
          </div>
        )}
      </Step>

      <Step n={2} title="분석하기" hint="자동 분석은 위 원문 글만 읽어요(PDF · 포스터 · 링크는 못 읽음). 그런 공고는 아래 Claude 방법을 쓰세요.">
        <div className="space-y-3">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <Button variant="primary" onClick={() => void runAi()} disabled={aiBusy || !notice.trim()}>
                <Sparkles size={15} /> {aiBusy ? '분석 중… (최대 50초)' : '자동 분석 (Gemini 무료)'}
              </Button>
              {!notice.trim() && <span className="text-[12px] text-faint">공고 원문이 있어야 해요 — 위에서 가져오거나 붙여 넣기</span>}
            </div>
            <p className="mt-1 text-[12px] leading-relaxed text-faint">하루 한도가 있어요. 무료 티어에 보낸 글은 구글이 서비스 개선에 쓸 수 있어요 — 메모 · 내부 정보는 보내지 않고 공고 글만 보내요.</p>
          </div>
          <div>
            <p className="mb-1 text-[12px] font-bold text-mute">또는 Claude에서 직접 — 새 대화에 붙여 넣고, 공고 PDF · 포스터가 있으면 같이 첨부 (원문이 없으면 웹 검색을 켜 두면 공식 링크를 열어 읽어요)</p>
            <div className="flex flex-wrap items-center gap-2">
              <Button variant={notice.trim() ? 'quiet' : 'primary'} onClick={() => void copy()}>
                {copied ? <Check size={15} /> : <Copy size={15} />} {copied ? '복사됨' : '분석 프롬프트 복사'}
              </Button>
              {link && (
                <a href={link} className="hidden h-10 items-center gap-1.5 rounded-lg bg-raise px-4 text-[14px] font-semibold text-ink hover:bg-line md:inline-flex">
                  <ExternalLink size={15} /> Claude 데스크톱 앱에서 열기
                </a>
              )}
              <span className="num text-[12px] text-faint">{prompt.length.toLocaleString()}자</span>
            </div>
          </div>
        </div>
      </Step>

      <Step n={3} title="Claude의 답을 붙여 넣기 (자동 분석을 썼으면 건너뛰기)" hint="```json 코드 블록이 들어 있는 답 전체를 그대로 붙여 넣으면 돼요.">
        <div className="space-y-2">
          <textarea
            className={`${textareaCls} h-[110px] font-mono text-[12px]`}
            value={reply}
            onChange={(e) => setReply(e.target.value)}
            onPaste={(e) => {
              const t = e.clipboardData.getData('text');
              if (t) setTimeout(() => read(t), 0);
            }}
            placeholder='```json { "title": … } ```'
          />
          <div className="flex gap-2">
            <Button size="sm" onClick={() => read()} disabled={!reply.trim()}>
              읽기
            </Button>
            <Button size="sm" variant="ghost" onClick={() => void pasteFromClipboard()}>
              <ClipboardPaste size={14} /> 클립보드에서
            </Button>
          </div>
          {error && <p className="rounded-lg border border-coral/30 bg-coral/10 px-3 py-2 text-[13px] text-coral">{error}</p>}
        </div>
      </Step>

      {result && miss && (
        <section className="rise space-y-3 rounded-xl border border-lime/30 bg-lime/5 p-4">
          <p className="text-[13.5px] font-bold text-lime">읽었어요</p>
          <p className="text-[12.5px] leading-relaxed text-mute">
            규격 <b className="num text-ink">{result.analysis.specs.length}</b> · 심사 기준 <b className="num text-ink">{result.analysis.judging.length}</b> · 제출 서류 <b className="num text-ink">{result.analysis.documents.length}</b> · 확인할 조항{' '}
            <b className="num text-ink">{result.analysis.clauses.length}</b>
            {miss.notInNotice.length > 0 && <span className="block text-faint">공고에 없음: {miss.notInNotice.join(', ')}</span>}
            {miss.unreadable.length > 0 && <span className="block text-amber">읽기 실패: {miss.unreadable.join(', ')} — 원문을 다시 확인하세요</span>}
          </p>
          {result.check && (result.check.unverified.length > 0 || result.check.badItems > 0) && (
            <p className="rounded-lg border border-amber/30 bg-amber/10 px-3 py-2 text-[12.5px] leading-relaxed text-amber">
              {result.check.unverified.length > 0 && <span className="block">근거를 공고 원문에서 못 찾은 칸(체크 해제됨 — 원문과 대조 후 직접 체크): {result.check.unverified.map((k) => FIELD_LABEL[k]).join(', ')}</span>}
              {result.check.badItems > 0 && (
                <span className="block">
                  규격 · 심사 · 서류 · 조항 인용 {result.check.checkedItems}건 중 {result.check.badItems}건이 원문에 없어요 — 저장 후 해당 항목을 원문과 대조하세요
                </span>
              )}
            </p>
          )}
          {result.check && result.check.unverified.length === 0 && result.check.badItems === 0 && <p className="text-[12px] text-faint">모델이 적은 근거 문장이 모두 공고 원문에서 확인됐어요.</p>}
          {result.changes.length > 0 ? (
            <div>
              <p className="mb-1.5 text-[12px] font-bold text-mute">공모전 칸에 넣을 값</p>
              <ul className="space-y-1">
                {result.changes.map((ch) => {
                  const on = picked.has(ch.key);
                  return (
                    <li key={ch.key}>
                      <label className="flex cursor-pointer items-start gap-2 rounded-md px-1 py-1 text-[13px] hover:bg-raise/50">
                        <input
                          type="checkbox"
                          className="mt-0.5 h-4 w-4 accent-[var(--lime)]"
                          checked={on}
                          onChange={() => {
                            const next = new Set(picked);
                            if (on) next.delete(ch.key);
                            else next.add(ch.key);
                            setPicked(next);
                          }}
                        />
                        <span className="w-[112px] shrink-0 text-mute">{ch.label}</span>
                        <span className="min-w-0 flex-1 break-words">
                          {ch.from && <span className="text-faint line-through">{ch.from}</span>}
                          {ch.from && <span className="text-faint"> → </span>}
                          <span className="text-ink">{ch.to}</span>
                          {result.check?.unverified.includes(CHANGE_FIELD[ch.key]) && <span className="ml-1.5 text-[11px] text-amber">근거 확인 필요</span>}
                        </span>
                      </label>
                    </li>
                  );
                })}
              </ul>
            </div>
          ) : (
            <p className="text-[12.5px] text-faint">공모전 칸은 이미 같은 값이에요. 분석 내용만 저장해요.</p>
          )}
          <div className="flex justify-end">
            <Button variant="primary" onClick={apply}>
              <Check size={15} /> 반영하기
            </Button>
          </div>
        </section>
      )}
    </div>
  );
}
