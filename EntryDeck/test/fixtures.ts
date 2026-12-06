import type { Contest, RadarItem } from '../src/types';

export function radarItem(over: Partial<RadarItem> = {}): RadarItem {
  return {
    id: '545061', title: '서울 로컬브랜드 AI 숏폼 공모전', host: '명지전문대학', hostGrade: 'B', field: '사진·영상',
    target: '일반인, 대학생', endDate: '2026-12-16', dday: 10, status: '접수중', classification: '추천', reason: '', score: 521,
    keywords: ['AI', '숏폼'], isNew: false, benefit: '총 상금 200만원',
    ai: { label: '필수', text: '생성형 AI를 활용해 …' }, copyright: { labels: ['2차 활용'], text: '…' },
    summary: '○ 공모 개요 - …', url: 'https://www.all-con.co.kr/view/contest/545061', officialUrl: 'https://forms.gle/x',
    memo: '', firstSeen: null, lastSeen: null, detailChecked: '확인', detailCheckedAt: null, missing: false,
    app: { status: '대기', tab: '추천 공모전', checkedAt: null, ackAt: null, memo: '' },
    ...over,
  };
}

export function contest(over: Partial<Contest> = {}): Contest {
  const at = '2026-12-01T00:00:00.000Z';
  return {
    id: 'c1', title: '테스트 공모전', host: '', alcon_id: null, source: 'manual', url: '', official_url: '', field: '',
    stage: 'inbox', outcome: null, deadline_at: null, deadline_time_known: false, announce_at: null, announce_method: '', announce_url: '', prize: '',
    next_action: '', next_due: null, progress: 0, memo: '', checklist: [], links: [], receipt: '', notice_text: '', analysis: null, sheet: null,
    status_changed_at: at, touched_at: at, created_at: at, updated_at: at, deleted_at: null,
    ...over,
  };
}
