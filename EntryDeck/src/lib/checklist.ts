// 제출 체크리스트 (PLAN 3-1 작업 중 · 아이디어 10) — 공모전 정보로 기본 항목을 만들어 줌
import type { CheckItem, Contest } from '../types';
import { uid } from './util';

export function checklistCount(c: Contest): { done: number; total: number; left: number } {
  const total = c.checklist.length;
  const done = c.checklist.filter((x) => x.done).length;
  return { done, total, left: total - done };
}

const VIDEO = /영상|숏폼|쇼츠|릴스|유튜브|광고|UCC|뮤직비디오|애니메이션|필름|사진·영상/i;

/** 기본 항목 — 공고를 읽고 지우거나 고쳐 쓰는 출발점 */
export function defaultChecklist(c: Contest): CheckItem[] {
  const s = c.sheet;
  const isVideo = VIDEO.test(`${c.title} ${c.field} ${s?.field || ''} ${s?.keywords.join(' ') || ''}`);
  const items: string[] = [];
  items.push(c.deadline_time_known ? '마감 일시 · 제출 방법 다시 확인' : '마감 시각 · 제출 방법 공고에서 확인 (지금은 23:59로 가정)');
  const a = c.analysis;
  if (a?.specs.length) for (const x of a.specs.slice(0, 8)) items.push(`규격 · ${x.item}: ${x.value}${x.required ? '' : ' (권장)'}`);
  else items.push(isVideo ? '규격 확인 — 길이 · 해상도 · 비율 · 파일 형식 · 용량' : '규격 확인 — 분량 · 형식 · 용량');
  items.push(a?.filename_rule.status === 'found' && a.filename_rule.value ? `파일명: ${a.filename_rule.value}` : '파일명 규칙대로 저장');
  if (a?.documents.length) for (const x of a.documents.slice(0, 6)) items.push(`서류 · ${x.item}`);
  else items.push('신청서 · 서약서 · 개인정보 동의서 작성');
  const ai = (a?.ai_rule.status === 'found' && a.ai_rule.value !== '언급 없음' ? a.ai_rule.value : '') || s?.ai.label || '';
  if (ai === '금지') items.push('생성형 AI 쓰지 않았는지 최종 점검 (금지 조항)');
  else if (ai) items.push(`AI 사용 표기 — ${ai}${s?.ai.text ? ` (${s.ai.text.slice(0, 40)}${s.ai.text.length > 40 ? '…' : ''})` : ''}`);
  if (isVideo) {
    items.push('음원 · 폰트 · 소스 라이선스 확인 (상업적 이용)');
    items.push('출연자 초상권 · 촬영 장소 동의');
    items.push('업로드 링크 공개 범위 · 해시태그 확인');
  }
  if (s?.copyright.labels.includes('주최 귀속') || a?.clauses.some((x) => /저작/.test(x.topic))) items.push('저작권 귀속 조항 읽고 출품 결정');
  items.push('제출 완료 화면 캡처 · 접수 확인 메일 보관');
  return items.map((text) => ({ id: uid(), text, done: false }));
}
