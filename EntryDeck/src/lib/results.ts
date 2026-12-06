// 결과 보는 곳 (PLAN 3-7) — 직접 찾기 검색 링크. 버튼만 만들어 두므로 비용 없음
import type { Contest } from '../types';

/** 검색용 이름 — 앞의 연도 · 회차 · 말머리를 떼서 지난 회차도 걸리게 */
export function searchName(title: string): string {
  let t = title.trim();
  for (let i = 0; i < 4; i++) {
    const next = t
      .replace(/^[[(【〔][^\])】〕]{1,20}[\])】〕]\s*/, '')
      .replace(/^(?:\d{4}\s*(?:년도?)?|'?\d{2}년)\s*/, '')
      .replace(/^제\s*\d+\s*회\s*/, '')
      .trim();
    if (next === t) break;
    t = next;
  }
  return t || title.trim();
}

export interface SearchLink {
  id: string;
  label: string;
  hint: string;
  url: string;
}

const google = (q: string) => `https://www.google.com/search?q=${encodeURIComponent(q)}`;

export function directSearchLinks(c: Contest): SearchLink[] {
  const name = searchName(c.title);
  const links: SearchLink[] = [
    { id: 'google', label: '지난 수상작', hint: '구글', url: google(`"${name}" 수상작`) },
    { id: 'youtube', label: '수상작 영상', hint: '유튜브', url: `https://www.youtube.com/results?search_query=${encodeURIComponent(`${name} 수상작`)}` },
    { id: 'news', label: '시상 기사', hint: '네이버 뉴스', url: `https://search.naver.com/search.naver?where=news&query=${encodeURIComponent(`${name} 시상`)}` },
    { id: 'briefing', label: '보도자료', hint: '정책브리핑', url: google(`${name} 시상 site:korea.kr`) },
  ];
  if (c.host) links.push({ id: 'host', label: '주최 결과 공지', hint: '구글', url: google(`${c.host} ${name} 결과 발표`) });
  return links;
}

export const ANNOUNCE_METHODS = ['홈페이지 공지', '개별 연락', 'SNS', '시상식 현장', '기타'];
