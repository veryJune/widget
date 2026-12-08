// 상세 — 공고 분석 결과 (값 + 근거 원문). 없으면 분석 시작 안내
import { useState, type ReactNode } from 'react';
import { FileSearch, RefreshCw } from 'lucide-react';
import type { Contest } from '../types';
import { FIELD_LABEL, missingFields, type AField, type ScalarKey } from '../lib/analysis';
import { relative } from '../lib/dates';
import { useStore } from '../store';
import { Badge, Button } from './ui';

const SHOW: ScalarKey[] = ['organizer', 'theme', 'eligibility', 'apply_start', 'submit_method', 'filename_rule', 'ai_rule'];

function Quote({ text }: { text: string }) {
  if (!text) return null;
  return <span className="mt-0.5 block border-l-2 border-line pl-2 text-[11.5px] leading-relaxed text-faint">“{text}”</span>;
}

function Value({ f }: { f: AField }) {
  if (f.status === 'not_in_notice') return <span className="text-faint">공고에 없음</span>;
  if (f.status === 'unreadable') return <span className="text-amber">읽기 실패 — 원문 확인</span>;
  return <>{f.value}</>;
}

export function AnalysisView({ c }: { c: Contest }) {
  const openAnalyze = useStore((s) => s.openAnalyze);
  const [quotes, setQuotes] = useState(false);
  const a = c.analysis;

  if (!a)
    return (
      <section className="flex flex-wrap items-center gap-3 rounded-xl border border-dashed border-line px-3 py-3">
        <FileSearch size={18} className="text-lime" />
        <div className="min-w-0 flex-1">
          <p className="text-[13px] font-bold">공고 분석 전</p>
          <p className="text-[12px] text-faint">규격 · 심사 기준 · 서류 · 확인할 조항을 공고 원문 근거와 함께 채워요 (내 Claude에서 실행, 비용 없음)</p>
        </div>
        <Button size="sm" variant="primary" onClick={() => openAnalyze(c.id)}>
          공고 분석
        </Button>
      </section>
    );

  const miss = missingFields(a);
  return (
    <section className="rounded-xl border border-line bg-panel">
      <header className="flex items-center gap-2 px-3 pt-3">
        <FileSearch size={14} className="text-lime" />
        <h3 className="text-[12px] font-bold text-mute">공고 분석</h3>
        <span className="text-[11px] text-faint">
          {relative(a.analyzed_at)}
          {a.by?.startsWith('gemini') && ' · Gemini 자동 분석 — 중요한 칸은 원문과 대조하세요'}
        </span>
        <span className="flex-1" />
        <button type="button" onClick={() => setQuotes(!quotes)} className={`text-[11.5px] font-semibold ${quotes ? 'text-lime' : 'text-faint hover:text-ink'}`}>
          근거 원문 {quotes ? '숨기기' : '보기'}
        </button>
        <button type="button" onClick={() => openAnalyze(c.id)} aria-label="다시 분석" title="다시 분석" className="text-faint hover:text-ink">
          <RefreshCw size={13} />
        </button>
      </header>

      {a.summary && <p className="whitespace-pre-line px-3 pt-2 text-[13px] leading-relaxed text-ink/90">{a.summary}</p>}

      <dl className="grid grid-cols-[96px_1fr] gap-x-3 gap-y-2 px-3 py-3 text-[13px]">
        {SHOW.filter((k) => a[k].status !== 'not_in_notice' || k === 'eligibility' || k === 'ai_rule').map((k) => (
          <div key={k} className="contents">
            <dt className="text-faint">{FIELD_LABEL[k]}</dt>
            <dd className="min-w-0 break-words">
              <Value f={a[k]} />
              {quotes && <Quote text={a[k].quote} />}
            </dd>
          </div>
        ))}
      </dl>

      {a.specs.length > 0 && (
        <Block title={`규격 ${a.specs.length}`}>
          <ul className="space-y-1">
            {a.specs.map((x, i) => (
              <li key={i} className="flex items-start gap-2 text-[13px]">
                <Badge tone={x.required ? 'amber' : 'mute'}>{x.required ? '필수' : '권장'}</Badge>
                <span className="min-w-0 flex-1">
                  <span className="text-mute">{x.item}</span> {x.value}
                  {quotes && <Quote text={x.quote} />}
                </span>
              </li>
            ))}
          </ul>
        </Block>
      )}

      {a.documents.length > 0 && (
        <Block title="제출 서류">
          <div className="flex flex-wrap gap-1.5">
            {a.documents.map((x, i) => (
              <span key={i} className="rounded-md bg-raise px-2 py-1 text-[12.5px]">
                {x.item}
              </span>
            ))}
          </div>
        </Block>
      )}

      {a.judging.length > 0 && (
        <Block title="심사 기준">
          <ul className="space-y-1">
            {a.judging.map((x, i) => (
              <li key={i} className="flex items-baseline gap-2 text-[13px]">
                <span className="min-w-0 flex-1">
                  {x.item}
                  {quotes && <Quote text={x.quote} />}
                </span>
                {x.points && <span className="num text-mute">{x.points}</span>}
              </li>
            ))}
          </ul>
        </Block>
      )}

      {a.clauses.length > 0 && (
        <Block title="확인할 조항 — 원문 그대로">
          <ul className="space-y-2">
            {a.clauses.map((x, i) => (
              <li key={i} className="text-[12.5px] leading-relaxed">
                <Badge tone={/저작|2차/.test(x.topic) ? 'amber' : 'mute'}>{x.topic}</Badge>
                <span className="mt-1 block text-ink/90">“{x.quote}”</span>
              </li>
            ))}
          </ul>
        </Block>
      )}

      {(a.questions.length > 0 || miss.unreadable.length > 0 || miss.notInNotice.length > 0) && (
        <Block title="남은 확인">
          {miss.unreadable.length > 0 && <p className="text-[12.5px] text-amber">읽기 실패: {miss.unreadable.join(', ')}</p>}
          {miss.notInNotice.length > 0 && <p className="text-[12.5px] text-faint">공고에 없음: {miss.notInNotice.join(', ')}</p>}
          {a.questions.length > 0 && (
            <ul className="mt-1 space-y-0.5 text-[12.5px] text-mute">
              {a.questions.map((q, i) => (
                <li key={i}>· {q}</li>
              ))}
            </ul>
          )}
        </Block>
      )}
    </section>
  );
}

function Block({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="border-t border-line px-3 py-3">
      <p className="mb-2 text-[11.5px] font-bold text-faint">{title}</p>
      {children}
    </div>
  );
}
