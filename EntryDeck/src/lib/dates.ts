// 날짜 계산은 모두 한국 시간(KST, UTC+9 고정 — 서머타임 없음) 기준

const KST_OFFSET_MS = 9 * 3600_000;
const DAY = 86_400_000;

/** 그 순간의 KST 날짜 YYYY-MM-DD */
export function kstDate(at: Date | string | number = Date.now()): string {
  const t = new Date(at).getTime() + KST_OFFSET_MS;
  return new Date(t).toISOString().slice(0, 10);
}

/** YYYY-MM-DD 의 KST 자정 → epoch ms */
function dayStart(ymd: string): number {
  return Date.parse(`${ymd}T00:00:00+09:00`);
}

/** 오늘(KST)부터 그 날까지 남은 날 — 오늘 마감이면 0, 지났으면 음수 */
export function ddayOf(target: string | null | undefined, now: Date | number = Date.now()): number | null {
  if (!target) return null;
  const ymd = /^\d{4}-\d{2}-\d{2}$/.test(target) ? target : kstDate(target);
  return Math.round((dayStart(ymd) - dayStart(kstDate(now))) / DAY);
}

export function ddayLabel(d: number | null): string {
  if (d === null) return '마감 미정';
  if (d === 0) return 'D-DAY';
  return d > 0 ? `D-${d}` : `D+${-d}`;
}

/** 시트의 마감 날짜 → 그날 23:59 KST (시각은 공고에서 확인 필요) */
export function endOfDayKst(ymd: string): string {
  return new Date(dayStart(ymd) + DAY - 60_000).toISOString();
}

/** datetime-local 입력값(KST로 해석) ↔ ISO */
export function fromLocalInput(value: string): string | null {
  if (!value) return null;
  const t = Date.parse(`${value}:00+09:00`);
  return Number.isNaN(t) ? null : new Date(t).toISOString();
}
export function toLocalInput(iso: string | null): string {
  if (!iso) return '';
  return new Date(Date.parse(iso) + KST_OFFSET_MS).toISOString().slice(0, 16);
}

const WEEK = ['일', '월', '화', '수', '목', '금', '토'];

/** 12.16 (화) 18:00 */
export function formatKst(iso: string | null, withTime = true): string {
  if (!iso) return '—';
  const d = new Date(Date.parse(iso) + KST_OFFSET_MS);
  const md = `${d.getUTCMonth() + 1}.${String(d.getUTCDate()).padStart(2, '0')} (${WEEK[d.getUTCDay()]})`;
  if (!withTime) return md;
  return `${md} ${String(d.getUTCHours()).padStart(2, '0')}:${String(d.getUTCMinutes()).padStart(2, '0')}`;
}

export function formatYmd(ymd: string | null): string {
  if (!ymd) return '—';
  return formatKst(`${ymd}T12:00:00+09:00`, false);
}

/** 그 날이 속한 주의 월요일 (KST) */
export function weekStart(ymd: string): string {
  const t = dayStart(ymd);
  const dow = new Date(t + KST_OFFSET_MS).getUTCDay(); // 0=일
  const back = (dow + 6) % 7;
  return kstDate(t - back * DAY);
}

export function addDays(ymd: string, n: number): string {
  return kstDate(dayStart(ymd) + n * DAY);
}

export function daysSince(iso: string, now: Date | number = Date.now()): number {
  return Math.floor((new Date(now).getTime() - Date.parse(iso)) / DAY);
}

export function relative(iso: string | null, now: Date | number = Date.now()): string {
  if (!iso) return '—';
  const min = Math.round((new Date(now).getTime() - Date.parse(iso)) / 60_000);
  if (min < 1) return '방금';
  if (min < 60) return `${min}분 전`;
  const h = Math.round(min / 60);
  if (h < 24) return `${h}시간 전`;
  return `${Math.round(h / 24)}일 전`;
}
