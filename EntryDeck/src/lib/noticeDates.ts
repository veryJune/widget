// 공고 글에서 "마감 날짜 뒤에 붙은 시각"을 규칙으로 읽기 (분석 프롬프트 없이, 비용 0)
// 시트는 날짜만 주기 때문에 앱은 23:59로 가정해 왔다. 예) "12.9(수) 16시까지"는 8시간 늦게 보였다.
import { endOfDayKst } from './dates';

export interface DeadlineGuess {
  iso: string;
  /** 읽어 낸 원문 조각 — 사람이 확인할 때 보여 줌 */
  quote: string;
}

/**
 * endYmd(YYYY-MM-DD)와 같은 날짜 바로 뒤에 시각이 붙은 곳을 찾는다.
 * 후보가 하나로 모일 때만 돌려주고, 서로 다른 시각이 섞이면 추측하지 않는다.
 */
export function guessDeadlineTime(text: string, endYmd: string | null | undefined): DeadlineGuess | null {
  const m = String(endYmd || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m || !text) return null;
  const month = Number(m[2]);
  const day = Number(m[3]);
  const re = new RegExp(
    `(?<![\\d])0?${month}\\s*[.월/\\-]\\s*0?${day}(?!\\d)\\s*(?:일|\\.)?\\s*(?:\\(\\s*[^)]{1,4}\\s*\\))?\\s*[,·]?\\s*(오전|오후)?\\s*(\\d{1,2})\\s*(?::\\s*(\\d{2})|시(?:\\s*(\\d{1,2})\\s*분)?)(\\s*부터)?`,
    'g',
  );
  const found = new Map<string, string>();
  for (const x of text.matchAll(re)) {
    if (x[5]) continue; // "~ 부터" — 시작 시각
    let h = Number(x[2]);
    const min = Number(x[3] ?? x[4] ?? 0);
    if (x[1] === '오후' && h < 12) h += 12;
    if (x[1] === '오전' && h === 12) h = 0;
    if (h === 24 && min === 0) {
      found.set('23:59', x[0].trim());
      continue;
    }
    if (h > 23 || min > 59) continue;
    found.set(`${String(h).padStart(2, '0')}:${String(min).padStart(2, '0')}`, x[0].trim());
  }
  if (found.size !== 1) return null;
  const [[hhmm, quote]] = [...found.entries()];
  return { iso: new Date(Date.parse(`${m[1]}-${m[2]}-${m[3]}T${hhmm}:00+09:00`)).toISOString(), quote };
}

/** 시트 마감일 + 공고 글 → 마감 일시. 시각을 못 읽으면 그날 23:59 */
export function deadlineFrom(endYmd: string | null, text: string): { iso: string | null; guessed: boolean } {
  if (!endYmd) return { iso: null, guessed: false };
  const g = guessDeadlineTime(text, endYmd);
  return g ? { iso: g.iso, guessed: true } : { iso: endOfDayKst(endYmd), guessed: false };
}
