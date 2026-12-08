// 실행: TZ=Asia/Seoul node EntryDeck/radar/test/run.js
// V3.0 모양의 시트에서 시작해 V3.1 수집 · 체크 · 앱 가져오기 흐름을 가짜 환경으로 돌려 봄
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const assert = require('assert');
const { createEnv } = require('./fake-gas');

const SCRIPT = fs.readFileSync(path.join(__dirname, '..', 'ContestRadar.gs'), 'utf8');

const DAY = 86400000;
const today = new Date(); today.setHours(0, 0, 0, 0);
const ymd = offset => {
  const d = new Date(today.getTime() + offset * DAY);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

/* ---------- 상세 페이지 가짜 HTML (시트에 남은 실제 값 모양을 따라 만듦) ---------- */
function detailHtml(o) {
  const rows = (o.fields || []).map(([k, v]) => `<tr><th>${k}</th><td>${v}</td></tr>`).join('');
  return `<html><head><title>${o.title} | 올콘</title></head><body>
<header><nav>공모전 대외활동 교육 로그인 회원가입</nav></header>
<h2>${o.title}</h2>
<table class="info">${rows}</table>
${o.noDisclaimer ? '' : '<p class="notice">본 정보는 주최측에서 제공한 정보이며, 올콘은 그 내용에 대해 책임지지 않습니다.</p>'}
<div class="contents">${o.body}</div>
<div class="btns"><a href="/list/contest/1">목록으로</a></div>
<footer>공모전 배너 단가안내 서비스이용약관 책임의 한계와 법적 고지 개인정보처리방침 이메일주소 무단수집거부 회사명 : (주)예시신문사 대표 : 홍길동</footer>
</body></html>`;
}

const DETAILS = {
  '545061': detailHtml({
    title: '서울 로컬브랜드 AI 숏폼 공모전',
    fields: [['분야', '사진·영상'], ['응모대상', '일반인, 대학생'], ['주최', '명지전문대학'],
      ['접수기간', `2026-11-20 ~ ${ymd(10)}`], ['시상내역', '총 상금 200만원'],
      ['', '<ul class="contest_button_wrap clearfix"><li><a href="https://forms.gle/exampleForm1?utm_source=allcon&utm_medium=referral" target="_blank" title="접수처로 이동" class="cl_web"><button class=\'btn_orange homepage\'><span>접수처</span></button></a></li><li><a href="#" onclick="shareSNS(\'facebook\',\'x\',\'https://www.all-con.co.kr/view/contest/545061\')">f</a></li></ul>']],
    body: '○ 공모 개요 - 지역 로컬 브랜드를 알리는 숏폼 ○ 지원자격 - AI와 콘텐츠 제작·마케팅에 관심 있는 학생 및 일반인 누구나 (개인 또는 팀) ○ 접수방법 - 1. 제공된 제품 에셋과 생성형 AI를 활용해 15~60초 세로형 (9:16, 1080×1920px) 숏폼 영상(MP4) 제작 - 2. 본인 인스타그램(릴스) 또는 유튜브(쇼츠) 계정에 전체공개로 업로드 ※ 필수 해시태그: #서울로컬브랜드AI공모전 #예시학교 ○ 시상내역 * 총 200만원 - 대상(1) 100만원 ○ 혜택 - 1:1 멘토링 지원 ○ 유의사항 - 순수 창작물이어야 하며, 음원·폰트·초상권 등 제3자의 저작권을 침해하거나 허위·과장 표현 사용 시 심사에서 제외됩니다. - 출품 및 수상 콘텐츠는 주최기관 및 참여 로컬 브랜드의 홍보 목적으로 활용될 수 있습니다. ○ 문의 - ☏ 문의처: 운영사무국 (이메일: office@example.com / 전화: 010-0000-0000)'
  }),
  '545065': detailHtml({
    title: '건강보험을 RE:BOOM 하라! 공모전',
    fields: [['분야', '기획/아이디어'], ['응모대상', '제한없음'], ['주최', '국민건강보험공단'],
      ['시상내역', '총 상금 840만원(6개작)'], ['홈페이지', '<a href="https://www.example.or.kr/contest">https://www.example.or.kr/contest</a>']],
    body: '○ 제출 - PPT(PDF 변환 파일 포함) - 분량: 표지 포함 10매 이내(발표 시간 10분) - 형식: 자유형식 ※제출 PPT에 이미지·영상 등 포함 시 AI 활용 여부 표기 ※1인(팀)당 최대 2작품 출품 가능 ○ 심사방법 - 1차 서류 심사 → 2차 전문가 PT 발표 심사 ○ 시상내역 * 총 840만원(6개작) - 대상(1) 이사장 상장 및 상금 300만원'
  }),
  '600001': detailHtml({
    title: '상주시 홍보영상 공모전',
    fields: [['분야', '영상'], ['응모대상', '만 19세 이상 일반인 누구나'], ['주최', '상주시'], ['시상내역', '총 500만원']],
    body: '○ 주제 - 상주의 사계절 ○ 규격 - 60초 이내 가로 영상 ○ 저작권 - 수상작의 저작권은 주최측에 귀속되며 홍보 목적으로 편집·활용할 수 있습니다.'
  }),
  '600004': detailHtml({
    title: '대한민국 관광사진 공모전',
    fields: [['응모대상', '제한없음'], ['주최', '한국관광공사'], ['시상내역', '대상 300만원']],
    body: '○ 출품 규정 - 생성형 AI를 활용한 이미지는 출품할 수 없으며, 적발 시 수상을 취소합니다. ○ 저작권 - 수상작의 저작재산권은 한국관광공사에 귀속됩니다. - 응모작은 반환하지 않습니다.'
  }),
  default: id => detailHtml({
    title: `테스트 공모전 ${id}`,
    fields: [['응모대상', '일반인'], ['시상내역', '상금 50만원']],
    body: '○ 주제 - 자유 ○ 유의사항 - 타인의 저작물 도용 시 수상이 취소됩니다.'
  })
};

/* ---------- 목록 API 가짜 응답 ---------- */
function row(id, title, host, cate, target, endOffset, status) {
  return {
    cl_srl: id, cl_title: title, cl_host: host, cl_cate: cate, cl_target: target,
    cl_start_date: ymd(-20), cl_end_date: ymd(endOffset), cl_status: status || `접수중 D-${endOffset}`
  };
}

const SPECIAL = [
  row('545061', '서울 로컬브랜드 AI 숏폼 공모전', '명지전문대학', '아이디어·창업·마케팅·네이밍 사진·영상', '일반인 대학생', 10),
  row('545065', '건강보험을 RE:BOOM 하라! 공모전', '국민건강보험공단', '아이디어·창업·마케팅·네이밍', '제한없음', 3),
  row('600001', '상주시 홍보영상 공모전', '상주시', '사진·영상', '', 15),
  row('600002', '충청남도 숏폼 챌린지', '충청남도', '사진·영상', '일반인', 25),
  row('600003', '청년 정책 영상 공모전', '국민의힘 경기도당 청년위원회', '사진·영상', '일반인', 12),
  row('600004', '대한민국 관광사진 공모전', '한국관광공사', '사진·영상', '제한없음', 30),
  row('600010', '해운대 영상 공모전', '해운대구', '사진·영상', '일반인', 18),
  row('600011', '가구 디자인 공모전', '한샘가구', '디자인·그림·웹툰', '일반인', 18),
  row('600012', '구민 사진 공모전', '부산 해운대구', '사진·영상', '일반인', 19),
  row('600013', '다시 쓰는 광고 공모전', '(주)다시', '디자인·그림·웹툰', '일반인', 19),
  row('600014', '오늘 마감 영상 공모전', '한국예시협회', '사진·영상', '일반인', 0, '오늘마감')
];
const FILLER = [];
for (let i = 0; i < 52; i++) {
  const kinds = [['사진·영상', '영상'], ['디자인·그림·웹툰', '포스터 디자인'], ['문학·학술', '수기'], ['아이디어·창업·마케팅·네이밍', '아이디어']];
  const [cate, word] = kinds[i % 4];
  // 앞 3건만 D-Day 범위 안(새 항목 → 상세 대상), 나머지는 최대 D-Day(60) 밖이라 상세를 열지 않음
  const dday = i < 3 ? 35 + i : 61 + (i % 30);
  FILLER.push(row(String(700000 + i), `제${i + 1}회 예시 ${word} 공모전`, i % 3 ? '한국예시협회' : '(주)예시컴퍼니', cate, i % 5 ? '일반인' : '대학생', dday));
}
const ALL_T1 = SPECIAL.concat(FILLER);
const T3 = [FILLER[0], FILLER[1], row('800001', '청소년 영상 공모전', '예시교육청', '사진·영상', '청소년', 9)];

let apiRows = { '1': ALL_T1, '3': T3 };
const apiFetchOverride = { fn: null };
function fetchFake(url, opts) {
  if (apiFetchOverride.fn) { const o = apiFetchOverride.fn(url, opts); if (o) return o; }
  if (url.indexOf('ajax.contest_list.php') >= 0) {
    const t = opts.payload.t;
    const page = Number(opts.payload.page);
    const size = Number(opts.payload.dataRows);
    const rows = apiRows[t] || [];
    const totalPage = Math.max(1, Math.ceil(rows.length / size));
    return { body: JSON.stringify({ rows: rows.slice((page - 1) * size, page * size), totalPage, totalCount: rows.length }) };
  }
  const id = url.split('/').pop();
  return { body: DETAILS[id] || DETAILS.default(id) };
}

/* ---------- V3.0 모양의 시트 준비 ---------- */
const V30_LIST = ['D-Day', '진행상황', '활동분야', '제목', '주최', '주최등급', '응모대상', '접수마감', '원문', '상금·혜택', 'AI 조건', '주요키워드', '추천점수', '신규', '발견소스', '상세확인', '최초발견', '최종확인', '메모', '올콘ID'];
const V30_MASTER = ['D-Day', '분류결과', '진행상황', '활동분야', '제목', '주최', '주최등급', '응모대상', '접수마감', '상금·혜택', 'AI 조건', '저작권 주의', '제외·검토사유', '주요키워드', '추천점수', '신규', '발견소스', '상세확인', '최초발견', '최종확인', '원문링크', '원본카테고리', '원본상태', '주최판단근거', '상세요약', '메모', '데이터해시', '올콘ID'];

const USER_HOSTS = [
  ['S', 60, '대통령실|국회|대법원|헌법재판소|감사원|국무조정실|국가보훈부|기획재정부|교육부|과학기술정보통신부|외교부|통일부|법무부|국방부|행정안전부|문화체육관광부|농림축산식품부|산업통상자원부|보건복지부|환경부|고용노동부|여성가족부|국토교통부|해양수산부|중소벤처기업부|식품의약품안전처|질병관리청|경찰청|소방청|국가유산청|산림청|특허청|통계청|기상청|조달청|관세청|국세청|병무청', '중앙정부·국가기관·정부부처·청'],
  ['S', 58, '특별시|광역시|특별자치시|특별자치도|도청|시청|군청|구청|교육청|^경기도$|^경기도[ ·,(/]|^강원도$|^강원도[ ·,(/]|^충청북도$|^충청북도[ ·,(/]|^충청남도$|^충청남도[ ·,(/]|^전라북도$|^전라북도[ ·,(/]|^전라남도$|^전라남도[ ·,(/]|^경상북도$|^경상북도[ ·,(/]|^경상남도$|^경상남도[ ·,(/]', '광역·기초지자체 및 교육청'],
  ['A', 48, '한국관광공사|한국콘텐츠진흥원|국민건강보험공단|개발공사|관광공사', '주요 공공기관·공기업·공단'],
  ['A', 45, '진흥원|공사|공단|국립.*연구원|테크노파크|문화재단', '공공기관형 명칭 및 지역 출연기관'],
  ['A', 42, '삼성|LG|네이버|카카오', '주요 대기업·대형 플랫폼·금융그룹'],
  ['B', 32, '국립대학교|대학교|대학원|전문대학|산학협력단|한국.*협회|방송사|신문사', '대학·학회·전문협회·주요 언론'],
  ['B', 28, '재단법인|사단법인|협회|학회|연합회', '법인격이 확인되는 비영리·전문단체'],
  ['C', 16, '㈜|\\(주\\)|주식회사|유한회사|법인|협동조합|연구소|센터|위원회|협의회|재단|기업|컴퍼니|코리아|KOREA', '일반 법인·기업·민간조직']
];

function seed(env) {
  const ss = env.ss;
  // 설정 (사용자가 바꾼 값 포함)
  const settings = ss.insertSheet('설정');
  settings.getRange('A4:C4').setValues([['수집·안정성 설정', '값', '설명']]);
  const base = [
    ['소스별 최대 페이지', 35], ['페이지당 항목', 30], ['전체 HTTP 요청 상한', 95], ['최대 실행시간(초)', 260],
    ['목록 요청 간격(ms)', 350], ['상세 요청 간격(ms)', 650], ['실패 재시도 횟수', 2], ['재시도 기본지연(ms)', 1000],
    ['상세 보강 사용', true], ['실행당 상세 최대건수', 16], ['상세확인 D-Day 기준', 20], ['최소 건강 수집건수', 50],
    ['수집량 급감 경고비율', 0.65], ['최대 D-Day', 60], ['긴급 최대 D-Day', 5], ['접수중만', true],
    ['응모대상 허용어', '제한없음,일반인'], ['응모대상 미확인 검토', true], ['추천 허용 최저 주최등급', 'C'],
    ['검토 필요 사용', true], ['알림 이메일', ''], ['알림 최소 점수', 430], ['매일 실행 시각', 7], ['첫 실행 신규 알림', false]
  ];
  settings.getRange(5, 1, base.length, 3).setValues(base.map(r => [r[0], r[1], '설명']));
  settings.getRange('E5:G8').setValues([[1, '사진·영상', 400], [2, '아이디어·창업·마케팅·네이밍', 300], [3, '디자인·그림·웹툰', 200], [4, '문학·학술', 100]]);
  settings.getRange('I5:J7').setValues([['AI', 45], ['영상', 38], ['숏폼', 38]]);
  settings.getRange(5, 12, USER_HOSTS.length, 4).setValues(USER_HOSTS);

  // 전체 수집 (V3.0, 28열) — 실제 시트의 꼬리말 섞인 값
  const master = ss.insertSheet('전체 수집');
  master.insertColumnsAfter(26, 4);
  master.getRange(1, 1, 1, V30_MASTER.length).setValues([V30_MASTER]);
  const legacy = [
    { id: '545061', title: '서울 로컬브랜드 AI 숏폼 공모전', host: '명지전문대학', target: '일반인, 대학생', end: 10, benefit: '총 상금 200만원 접수처 본 정보는', ai: '내) ○ 지원자격 - AI와 콘텐츠 제작·마케팅에 관심 있는 학생 및 일반인 누구나 (개인 또는 팀) ○ 접수방법 …', summary: '일반인, 대학생 | 총 상금 200만원 접수처 본 정보는 | 내) ○ 지원자격 … 목록으로 공모전 배너 단가안내 서비스이용약관 책임의 한계와 법적 고지', checked: '확인', memo: '' },
    { id: '545065', title: '건강보험을 RE:BOOM 하라! 공모전', host: '국민건강보험공단', target: '제한없음', end: 3, benefit: '총 상금 840만원(6개작) 접수처 본 정보는', ai: '출(PDF 변환 파일 포함) … AI 활용 여부 표기 …', summary: '제한없음 | 총 상금 840만원(6개작) 접수처 본 정보는 | …', checked: '확인', memo: '' },
    { id: '700005', title: '제6회 예시 포스터 디자인 공모전', host: '한국예시협회', target: '일반인', end: 7, benefit: '상금 30만원 접수처 본 정보는', ai: '', summary: '일반인 | 상금 30만원 접수처 본 정보는', checked: '확인', memo: '전체 수집 메모' },
    { id: '600005', title: '목록에서 잠깐 빠진 영상 공모전', host: '한국예시협회', target: '일반인', end: 20, benefit: '상금 100만원', ai: '', summary: '', checked: '미확인', memo: '빠져도 남아야 함' },
    { id: '600006', title: '이미 끝난 공모전', host: '한국예시협회', target: '일반인', end: -2, benefit: '', ai: '', summary: '', checked: '미확인', memo: '' }
  ];
  legacy.forEach((l, i) => {
    const values = V30_MASTER.map(h => ({
      'D-Day': `D-${l.end}`, '분류결과': '추천', '진행상황': '접수중', '활동분야': '사진·영상', '제목': l.title, '주최': l.host,
      '주최등급': 'B', '응모대상': l.target, '접수마감': new Date(today.getTime() + l.end * DAY), '상금·혜택': l.benefit,
      'AI 조건': l.ai, '저작권 주의': '', '제외·검토사유': '', '주요키워드': '영상', '추천점수': 500, '신규': '', '발견소스': '대학생·일반인',
      '상세확인': l.checked, '최초발견': new Date(today.getTime() - 5 * DAY), '최종확인': new Date(today.getTime() - 1 * DAY),
      '원문링크': 'https://www.all-con.co.kr/view/contest/' + l.id, '원본카테고리': '', '원본상태': '', '주최판단근거': '',
      '상세요약': l.summary, '메모': l.memo, '데이터해시': 'legacyhash' + i, '올콘ID': l.id
    }[h]));
    master.getRange(2 + i, 1, 1, values.length).setValues([values]);
  });

  // 추천 탭 (V3.0, 20열 + U1에 남은 '올콘ID')
  const rec = ss.insertSheet('추천 공모전');
  rec.getRange(1, 1, 1, 21).setValues([V30_LIST.concat(['올콘ID'])]);
  [['545061', ''], ['545065', '작년 수상작 확인'], ['700005', '목록 탭 메모(무시돼야 함)']].forEach(([id, memo], i) => {
    const values = V30_LIST.map(h => (h === '올콘ID' ? id : h === '메모' ? memo : h === '제목' ? 'x' : ''));
    rec.getRange(2 + i, 1, 1, values.length).setValues([values]);
  });
  // 전체 수집 700005 메모는 '전체 수집 메모', 목록 탭은 다른 값 → 기준값이 없는 첫 실행에선 목록 탭 값이 반영되는 게 정상
  env.docProps.setProperty('CONTEST_RADAR_SCHEMA', '3.0');
}

/* ---------- 실행 ---------- */
const env = createEnv({ fetch: fetchFake });
seed(env);
const ctx = vm.createContext(Object.assign({}, env, { Date, Math, JSON, Map, Set, Object, Array, String, Number, RegExp, Error, isNaN }));
vm.runInContext(SCRIPT, ctx, { filename: 'ContestRadar.gs' });

const ss = env.ss;
const results = [];
function check(name, fn) {
  try { fn(); results.push(['PASS', name]); } catch (e) { results.push(['FAIL', name, e.message]); }
}
const master = () => ss.raw('전체 수집').rowsAsObjects();
const masterById = id => master().find(r => String(r['올콘ID']) === id);
const listRows = name => ss.raw(name).rowsAsObjects();

// 1회차 수집 (V3.0 → V3.1 첫 실행)
ctx.runContestRadarV3();
const log1 = ss.raw('실행 로그').rowsAsObjects().pop();
console.log('1회차 로그:', log1['결과'], '|', log1['메시지']);
console.log('토스트:', ss.toasts.slice(-1)[0]);

check('전체 수집 머리글 32열 · 메모 기준값 숨김', () => {
  const h = ss.raw('전체 수집');
  assert.strictEqual(h.get(1, 32), '메모 기준값');
  assert.strictEqual(h.get(1, 31), '앱으로');
  assert.ok(h.hidden.has(32));
});
check('설정 값 보존 (응모대상 허용어 · 키워드)', () => {
  const s = ss.raw('설정');
  const keys = s.rowsAsObjects();
  assert.strictEqual(s.get(21, 2), '제한없음,일반인');
  assert.strictEqual(s.get(7, 9), '숏폼');
  assert.ok(!keys.find(() => false));
});
check('새 설정 3개 아래에 추가', () => {
  const s = ss.raw('설정');
  assert.strictEqual(s.get(29, 1), '상세 재확인 간격(일)');
  assert.strictEqual(s.get(31, 1), '미수집 항목 보존(일)');
});
check('주최 패턴: 정당 맨 위, 새 행은 C 앞, 광역도 중복 추가 없음', () => {
  const s = ss.raw('설정');
  assert.strictEqual(s.get(5, 12), '검토');
  const rows = [];
  for (let r = 5; r < 20; r++) if (s.get(r, 14)) rows.push([s.get(r, 12), s.get(r, 15)]);
  const cAt = rows.findIndex(r => r[0] === 'C');
  assert.ok(rows.slice(0, cAt).some(r => /기초지자체/.test(r[1])));
  assert.ok(rows.slice(0, cAt).some(r => /언론/.test(r[1])));
  assert.strictEqual((s.get(7, 14).match(/충청남도\$/g) || []).length, 1);
});
check('주최등급: 상주시 S · 충청남도 S · 정당 검토 · 해운대구 S · 부산 해운대구 S · 한샘가구 비S · (주)다시 C', () => {
  const g = id => masterById(id)['주최등급'];
  assert.strictEqual(g('600001'), 'S');
  assert.strictEqual(g('600002'), 'S');
  assert.strictEqual(g('600003'), '검토');
  assert.strictEqual(g('600010'), 'S');
  assert.strictEqual(g('600012'), 'S');
  assert.notStrictEqual(g('600011'), 'S');
  assert.strictEqual(g('600013'), 'C');
});
check('상세 대상 확인 → 추천으로 다시 판정 (상주시, 목록 대상 비어 있음)', () => {
  const r = masterById('600001');
  assert.strictEqual(r['응모대상'], '일반인, 누구나');
  assert.strictEqual(r['분류결과'], '추천');
});
check('상세 파서: 상금 꼬리말 없음 · AI 필수 · 저작권 분류 · 하단 문구 없음 · 공식링크', () => {
  const r = masterById('545061');
  assert.strictEqual(r['상금·혜택'], '총 상금 200만원');
  assert.ok(/^\[필수\] /.test(r['AI 조건']), r['AI 조건']);
  assert.ok(/생성형 AI를 활용해/.test(r['AI 조건']));
  assert.strictEqual(r['저작권 주의'].split(']')[0], '[2차 활용·초상권·침해 책임');
  assert.ok(!/목록으로|서비스이용약관|본 정보는/.test(r['상세요약']), r['상세요약'].slice(-80));
  assert.ok(/^○ 공모 개요/.test(r['상세요약']));
  assert.strictEqual(r['공식링크'], 'https://forms.gle/exampleForm1');
});
check('AI 표기 조건 · AI 금지 · 주최 귀속', () => {
  assert.ok(/^\[허용·표기\] 제출 PPT/.test(masterById('545065')['AI 조건']), masterById('545065')['AI 조건']);
  assert.strictEqual(masterById('545065')['공식링크'], 'https://www.example.or.kr/contest');
  assert.ok(/^\[금지\]/.test(masterById('600004')['AI 조건']), masterById('600004')['AI 조건']);
  assert.ok(/주최 귀속/.test(masterById('600004')['저작권 주의']), masterById('600004')['저작권 주의']);
  assert.ok(/주최 귀속·2차 활용/.test(masterById('600001')['저작권 주의']), masterById('600001')['저작권 주의']);
});
check('상세 최대 16건 · 상세확인시각 기록', () => {
  const log = ss.raw('실행 로그').rowsAsObjects().pop();
  assert.ok(log['상세요청'] <= 16);
  assert.ok(masterById('545061')['상세확인시각'] instanceof Date);
});
check('목록에서 빠진 접수중 항목 보존 · 끝난 항목 삭제', () => {
  const kept = masterById('600005');
  assert.ok(kept);
  assert.strictEqual(kept['분류결과'], '미수집');
  assert.strictEqual(kept['메모'], '빠져도 남아야 함');
  assert.ok(!masterById('600006'));
});
check('목록 탭 메모 반영 (첫 실행: 기준값 없음 → 목록 값 채택)', () => {
  assert.strictEqual(masterById('545065')['메모'], '작년 수상작 확인');
  assert.strictEqual(masterById('545065')['메모 기준값'], '작년 수상작 확인');
  const inList = listRows('추천 공모전').find(r => String(r['올콘ID']) === '545065');
  assert.strictEqual(inList['메모'], '작년 수상작 확인');
});
check('추천 탭 U1 = 앱으로 · 데이터 행만 체크박스', () => {
  const s = ss.raw('추천 공모전');
  assert.strictEqual(s.get(1, 21), '앱으로');
  const last = s.getLastRow();
  assert.strictEqual(s.validation.get('2,21').kind, 'checkbox');
  assert.ok(!s.validation.has(`${last + 1},21`));
  assert.strictEqual(s.get(2, 21), false);
});
check('변경 감지: 옛 형식 값 때문에 생긴 기록 없음', () => {
  const changes = ss.raw('변경 감지') ? ss.raw('변경 감지').rowsAsObjects() : [];
  const noisy = changes.filter(c => ['상금·혜택', 'AI 조건'].includes(c['변경항목']));
  assert.strictEqual(noisy.length, 0, JSON.stringify(noisy.slice(0, 2)));
});

/* ---------- 체크 → 앱 전송 ---------- */
function rowOf(tab, id) { return listRows(tab).find(r => String(r['올콘ID']) === id); }
// 목록 탭은 추천 · 검토만 남음(12-08). 공모전이 어느 탭에 있든 찾음
const tabOf = id => tabsWith(id)[0];
function tabsWith(id) {
  return ss.sheets.filter(s => s.get(1, 21) === '앱으로' && rowOf(s.name, id)).map(s => s.name);
}
function tick(tab, id, value) {
  const s = ss.getSheetByName(tab);
  const r = rowOf(tab, id).__row;
  s.getRange(r, 21).setValue(value);
  return s.getRange(r, 21);
}
const queue = () => ss.raw('앱 전송').rowsAsObjects();
const qOf = id => queue().find(r => String(r['올콘ID']) === id);
const TOKEN = (() => { ctx.showAppToken(); return env.scriptProps.getProperty('APP_TOKEN'); })();
const get = params => JSON.parse(ctx.doGet({ parameter: Object.assign({ token: TOKEN }, params) }).getContent());
const post = body => JSON.parse(ctx.doPost({ parameter: {}, postData: { contents: JSON.stringify(Object.assign({ token: TOKEN }, body)) } }).getContent());

check('onEdit: 추천 탭 체크 → 앱 전송 대기 + 다른 탭 체크 맞춤', () => {
  const range = tick('추천 공모전', '545061', true);
  ctx.onEdit({ range, source: ss });
  assert.strictEqual(qOf('545061')['상태'], '대기');
  // 정리 전 예전 탭이 남아 있으면 거기에도 체크가 맞춰짐 (아래 '탭 정리' 테스트에서 확인)
  assert.strictEqual(rowOf('추천 공모전', '545061')['앱으로'], true);
});
check('onEdit: 수집 중(잠금 못 얻음) → 기록만 남김', () => {
  const tab = tabsWith('600001')[0];
  assert.ok(tab, '600001이 목록 탭에 있어야 함');
  env.lockState.busyForOthers = true;
  try {
    const range = tick(tab, '600001', true);
    ctx.onEdit({ range, source: ss });
  } finally {
    env.lockState.busyForOthers = false;
  }
  assert.ok(!qOf('600001'));
  assert.ok(env.scriptProps.getProperty('APPQ_600001'));
});
check('토큰 없으면 거절', () => {
  const res = JSON.parse(ctx.doGet({ parameter: { token: 'wrong', action: 'status' } }).getContent());
  assert.strictEqual(res.error, 'unauthorized');
});
check('status', () => {
  const res = get({ action: 'status' });
  assert.ok(res.ok);
  assert.strictEqual(res.version, '3.1');
  assert.strictEqual(res.pending, 1);
});
check('아이패드처럼 onEdit 없이 체크만 → pending 때 거둠', () => {
  tick(tabOf('600002'), '600002', true); // onEdit 호출 안 함
  const res = get({ action: 'pending' });
  assert.ok(res.ok && res.harvested);
  const ids = res.items.map(i => i.id).sort();
  assert.deepStrictEqual(ids, ['545061', '600001', '600002']);
  const a = res.items.find(i => i.id === '545061');
  assert.strictEqual(a.ai.label, '필수');
  assert.deepStrictEqual(a.copyright.labels, ['2차 활용', '초상권', '침해 책임']);
  assert.strictEqual(a.officialUrl, 'https://forms.gle/exampleForm1');
  assert.strictEqual(a.dday, 10);
  assert.ok(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\+09:00$/.test(a.app.checkedAt), a.app.checkedAt);
  assert.ok(!env.scriptProps.getProperty('APPQ_600001'));
});
check('ack(POST만) → 앱에 있음 · 체크 꺼짐 · 연두색', () => {
  assert.strictEqual(get({ action: 'ack', ids: '545061' }).error, 'use_post');
  const res = post({ action: 'ack', ids: ['545061'] });
  assert.ok(res.ok);
  assert.strictEqual(qOf('545061')['상태'], '앱에 있음');
  const r = rowOf('추천 공모전', '545061');
  assert.strictEqual(r['앱으로'], false);
  assert.strictEqual(ss.raw('추천 공모전').bg.get(`${r.__row},4`), '#D9EAD3');
  const again = get({ action: 'pending' });
  assert.deepStrictEqual(again.items.map(i => i.id).sort(), ['600001', '600002']);
});
check('체크 끄기(onEdit) → 취소', () => {
  const range = tick(tabsWith('600002')[0], '600002', false);
  ctx.onEdit({ range, source: ss });
  assert.strictEqual(qOf('600002')['상태'], '취소');
});
check('앱 전송 탭에서 상태를 손으로 대기로 → 목록 체크 켜짐', () => {
  const q = ss.raw('앱 전송');
  const r = qOf('600002').__row;
  q.set(r, 3, '대기');
  ctx.onEdit({ range: ss.getSheetByName('앱 전송').getRange(r, 3), source: ss });
  assert.strictEqual(rowOf(tabOf('600002'), '600002')['앱으로'], true);
});
check('search: 숏폼 · B등급 이상 · 앱에 없는 것', () => {
  const res = get({ action: 'search', q: '숏폼', minGrade: 'B', notInApp: '1' });
  assert.ok(res.ok);
  assert.ok(res.items.every(i => ['S', 'A', 'B'].includes(i.hostGrade)));
  assert.ok(res.items.every(i => i.id !== '545061'));
  assert.ok(res.items.some(i => i.id === '600002'));
  assert.ok(res.items.every(i => i.summary.length <= 300));
});
check('item', () => {
  const res = get({ action: 'item', id: '600004' });
  assert.ok(res.ok && res.item.ai.label === '금지');
});

/* ---------- 2회차: 빠른 수집 (상세 안 열기) ---------- */
// 목록 탭 메모 수정 + 전체 수집 메모 수정이 겹치면 전체 수집이 이김
(() => {
  const m = ss.raw('전체 수집');
  const r = masterById('600004').__row;
  m.set(r, 26, '전체 수집에서 고침');
  const rec = rowOf(tabOf('600004'), '600004');
  ss.raw(tabOf('600004')).set(rec.__row, 19, '목록에서 고침');
  const r2 = rowOf(tabOf('600010'), '600010');
  ss.raw(tabOf('600010')).set(r2.__row, 19, '해운대 메모');
})();
const fetchCountBefore = env.fetchLog.length;
const changesBefore2 = ss.raw('변경 감지') ? ss.raw('변경 감지').rowsAsObjects().length : 0;
ctx.runQuickCollection();
check('빠른 수집: 상세 요청 0 · 상세 값 유지', () => {
  const detailCalls = env.fetchLog.slice(fetchCountBefore).filter(u => u.indexOf('/view/contest/') >= 0);
  assert.strictEqual(detailCalls.length, 0);
  const r = masterById('545061');
  assert.strictEqual(r['상금·혜택'], '총 상금 200만원');
  assert.ok(/^\[필수\]/.test(r['AI 조건']));
  assert.strictEqual(r['공식링크'], 'https://forms.gle/exampleForm1');
  assert.strictEqual(masterById('600001')['응모대상'], '일반인, 누구나');
  assert.strictEqual(masterById('600001')['분류결과'], '추천');
});
check('빠른 수집: 옛 꼬리말 정리(상세 안 연 항목)', () => {
  const r = masterById('700005');
  assert.ok(!/접수처|본 정보는/.test(r['상금·혜택']), r['상금·혜택']);
});
check('2회차: 체크 · 연두색 다시 그림', () => {
  const s = ss.raw('추천 공모전');
  const a = rowOf('추천 공모전', '545061');
  assert.strictEqual(a['앱으로'], false);
  assert.strictEqual(s.bg.get(`${a.__row},4`), '#D9EAD3');
  const tabs = tabsWith('600001');
  assert.ok(tabs.length);
  tabs.forEach(t => assert.strictEqual(rowOf(t, '600001')['앱으로'], true, t));
});
check('2회차: 메모 — 전체 수집 수정이 우선, 목록 탭 수정도 반영', () => {
  assert.strictEqual(masterById('600004')['메모'], '전체 수집에서 고침');
  assert.strictEqual(masterById('600010')['메모'], '해운대 메모');
  assert.strictEqual(rowOf(tabOf('600004'), '600004')['메모'], '전체 수집에서 고침');
});
check('2회차: 변경 감지 잡음 없음', () => {
  const changes = ss.raw('변경 감지').rowsAsObjects().slice(changesBefore2);
  assert.strictEqual(changes.length, 0, JSON.stringify(changes.slice(0, 3)));
});

/* ---------- 3회차: 일반 수집 — 최근 확인한 항목은 상세 다시 안 엶 ---------- */
const before3 = env.fetchLog.length;
ctx.runContestRadarV3();
check('3회차: 최근 확인(긴급 제외) 항목은 상세 재요청 없음', () => {
  const detailIds = env.fetchLog.slice(before3).filter(u => u.indexOf('/view/contest/') >= 0).map(u => u.split('/').pop());
  assert.ok(!detailIds.includes('545061'), detailIds.join(','));
  assert.ok(!detailIds.includes('600004'), detailIds.join(','));
});
check('3회차: 오늘마감은 전체 수집에 있고, 정리한 탭은 다시 만들어지지 않음', () => {
  assert.strictEqual(masterById('600014')['분류결과'], '오늘마감');
  ['긴급 D1-5', '오늘 마감', '사진·영상', '아이디어·마케팅', '디자인·웹툰', '문학·학술', '내 관심', 'URL 직접검증'].forEach(n => assert.ok(!ss.raw(n), `${n} 탭이 다시 생김`));
  assert.ok(ss.raw('추천 공모전') && ss.raw('검토 필요'));
});

/* ---------- 탭 정리: 예전 탭의 체크 · 메모를 거둔 뒤에만 지움 ---------- */
const REC_HEADERS = () => Array.from({ length: 21 }, (_, i) => ss.raw('추천 공모전').get(1, i + 1));
function makeLegacyTab(name) {
  const s = ss.insertSheet(name);
  REC_HEADERS().forEach((h, i) => s.getRange(1, i + 1).setValue(h));
  return ss.raw(name);
}
check('탭 정리: 거두지 못한 메모 · 체크가 있으면 아무것도 지우지 않음 (verifyLegacyHarvested_)', () => {
  const legacy = makeLegacyTab('사진·영상');
  const row = 2;
  legacy.set(row, legacy.col('올콘ID'), '900901');
  legacy.set(row, legacy.col('메모'), '예전 탭에만 적은 메모');
  legacy.set(row, legacy.col('앱으로'), true);
  const problems = ctx.verifyLegacyHarvested_(ss, ['사진·영상']);
  assert.ok(problems.some(p => /체크/.test(p)), JSON.stringify(problems));
  ss.deleteSheet(ss.getSheetByName('사진·영상'));
});
check('탭 정리: 정리 후 예전 탭은 지워지고 상태 탭은 숨김, 앱 전송 · 전체 수집은 그대로', () => {
  const legacy = makeLegacyTab('사진·영상');
  makeLegacyTab('오늘 마감');
  // 예전 탭에만 적은 메모 · 체크가 정리 과정에서 전체 수집 · 앱 전송으로 옮겨져야 함
  legacy.set(2, legacy.col('올콘ID'), '600012');
  legacy.set(2, legacy.col('제목'), '구민 사진 공모전');
  legacy.set(2, legacy.col('메모'), '정리 전에 적은 메모');
  legacy.set(2, legacy.col('앱으로'), true);
  ss.insertSheet('내 관심');
  ss.insertSheet('URL 직접검증');
  const queueBefore = ss.raw('앱 전송').rowsAsObjects().length;
  ctx.retireLegacyTabs();
  ['사진·영상', '오늘 마감', '내 관심', 'URL 직접검증'].forEach(n => assert.ok(!ss.raw(n), `${n} 가 남아 있음`));
  ['수집 상태', '변경 감지', '실행 로그'].forEach(n => assert.strictEqual(ss.raw(n).isSheetHidden(), true, n));
  assert.ok(ss.raw('추천 공모전') && ss.raw('검토 필요') && ss.raw('전체 수집') && ss.raw('앱 전송') && ss.raw('설정') && ss.raw('대시보드'));
  assert.ok(ss.raw('앱 전송').rowsAsObjects().length >= queueBefore);
  assert.strictEqual(qOf('600012')['상태'], '대기', '예전 탭에서 체크한 것이 앱 전송으로 옮겨져야 함');
  assert.strictEqual(masterById('600012')['메모'], '정리 전에 적은 메모');
  // 정리 뒤 일반 수집이 숨긴 탭을 포함해 정상 동작하고 탭을 다시 만들지 않음
  ctx.runContestRadarV3();
  ['사진·영상', '오늘 마감', '내 관심', 'URL 직접검증'].forEach(n => assert.ok(!ss.raw(n), `${n} 가 다시 생김`));
  assert.ok(ss.raw('실행 로그').rowsAsObjects().pop()['결과']);
  assert.ok(ss.raw('수집 상태').isSheetHidden());
  assert.strictEqual(ctx.retireLegacyTabs(), undefined); // 두 번 실행해도 안전(이미 정리됨 안내만)
});

/* ---------- 순수 함수 ---------- */
check('되돌리기 준비: 버전 3.0 · 추가 열 비움', () => {
  ctx.prepareRollbackToV30();
  assert.strictEqual(env.docProps.getProperty('CONTEST_RADAR_SCHEMA'), '3.0');
  assert.strictEqual(ss.raw('추천 공모전').get(1, 21), '');
  assert.strictEqual(ss.raw('전체 수집').get(1, 29), '');
});
check('본 정보는 문구가 없는 페이지도 본문을 읽음', () => {
  const d = ctx.parseDetailHtml_(detailHtml({ noDisclaimer: true, title: 't', fields: [['응모대상', '누구나']], body: '○ 주제 - 자유 ○ AI 활용 가능, 사용 도구를 신청서에 기재' }));
  assert.ok(/^\[허용·표기\]/.test(d.aiInfo), d.aiInfo);
  assert.ok(!/서비스이용약관/.test(d.detailSummary));
});
check('해시태그 · 이메일 속 AI는 규정으로 안 봄', () => {
  assert.strictEqual(ctx.classifyAiRule_('○ 해시태그 #로컬AI공모전 ○ 문의 mail@gmail.com'), '');
  assert.strictEqual(ctx.classifyAiRule_('OPENAI 후원 EMAIL 문의'), '');
});
check('AI 주제 · 언급', () => {
  assert.ok(/^\[AI 주제\]/.test(ctx.classifyAiRule_('○ 주제 - AI 시대의 청년 일자리')));
  assert.ok(/^\[언급\]/.test(ctx.classifyAiRule_('○ 심사위원 - AI 전문가 3인')));
});
check('상세 상한: 새 항목이 많으면 상한만큼만 · 마감 가까운 순', () => {
  const items = [30, 2, 18, 9, 44, 5].map((d, i) => ({
    id: 'cap' + i, title: '영상 공모전', keywords: '', target: '일반인', endDate: new Date(), dday: d,
    hostGrade: 'B', _base: { fieldStatusOk: true }
  }));
  const config = {
    maxDetailRequestsPerRun: 3, maxRuntimeMs: 1e9, maxTotalRequests: 100, maxRetries: 0, retryBaseDelayMs: 0,
    detailRequestDelayMs: 0, urgentMaxDday: 5, recheckDays: 7, urgentRecheckDays: 1, detailDdayThreshold: 20
  };
  const runtime = { started: Date.now(), requestCount: 0, detailCount: 0, warnings: [] };
  ctx.enrichSelectedDetails_(items, new Map(), config, runtime);
  assert.strictEqual(runtime.detailCount, 3);
  assert.deepStrictEqual(items.filter(i => i.enrichedThisRun).map(i => i.dday).sort((a, b) => a - b), [2, 5, 9]);
});
check('실제 시트 문장: AI 분류', () => {
  const ai = t => (ctx.classifyAiRule_(t).match(/^\[([^\]]+)\]/) || [])[1];
  assert.strictEqual(ai('○ 유의사항 - AI 활용 작품은 사용한 AI 서비스명과 제작 증빙 자료를 추가 제출해야 합니다.'), '허용·표기');
  assert.strictEqual(ai('○ 공모개요 - AI를 활용한 작품부터 AI 없이 직접 제작한 디지털아트까지, 여러분만의 작품을 기다립니다.'), '허용');
  assert.strictEqual(ai('○ 공모개요 - 우리 주변의 불편함을 발견하고, AI를 활용해 새로운 제품과 서비스의 가능성을 제안하는 대회입니다.'), 'AI 주제');
  assert.strictEqual(ai('○ 공모 주제 - AI 부문 : KALIS 주요 사업에 AI를 접목한 업무 효율화 및 AX 방안 발굴'), 'AI 주제');
  assert.strictEqual(ai('○ 공모 주제 - 공모 주제 : 제공되는 IP와 IP별 미션을 바탕으로 AI를 활용한 영상 제작'), '필수');
  assert.strictEqual(ai('○ 공모분야 - 숏폼(60초 이내, AI 활용 가능)'), '허용');
  assert.strictEqual(ai('○ 공모분야 - 인공지능(AI) 부문: AI를 활용하여 제작한 작품. AI로 제작한 뒤 직접 수정하거나 다듬은 작품도 포함 - 일반 부문: AI 없이 제작한 작품'), '허용');
});
check('실제 시트 문장: 저작권 — 서비스 이용 안내는 2차 활용 아님', () => {
  assert.strictEqual(ctx.classifyCopyright_('○ 제출 - 작품 제출 후에도 12/31까지 빌더를 이용할 수 있습니다.'), '');
  assert.ok(/2차 활용/.test(ctx.classifyCopyright_('○ 유의사항 - 출품 및 수상 콘텐츠는 주최기관의 홍보 목적으로 활용될 수 있습니다.')));
});
check('진단: 상세 페이지 샘플 저장', () => {
  env.ui.promptText = '545061, 545065';
  ctx.saveDetailSamples();
  const d = ss.raw('진단').rowsAsObjects();
  assert.deepStrictEqual(d.map(r => String(r['올콘ID'])), ['545061', '545065']);
  assert.ok(/forms\.gle/.test(d[0]['현재 파서 결과']));
  assert.ok(!/<script/i.test(d[0]['HTML 1']));
});
check('주최 패턴 2차 보강: 이미 3.1을 적용한 설정에도 빠진 줄만 추가', () => {
  const rows = ctx.baseHostPatterns_();
  const first = ctx.migrateHostRows_(rows).rows.filter(r => r[3] !== '광역 자치경찰위원회' && r[3] !== '금융기관(은행 · 보증공사)');
  const second = ctx.migrateHostRows_(first);
  assert.ok(second.changed);
  const cAt = second.rows.findIndex(r => r[0] === 'C');
  const at = label => second.rows.findIndex(r => r[3] === label);
  assert.ok(at('광역 자치경찰위원회') >= 0 && at('광역 자치경찰위원회') < cAt);
  assert.ok(at('금융기관(은행 · 보증공사)') >= 0 && at('금융기관(은행 · 보증공사)') < cAt);
  assert.strictEqual(ctx.migrateHostRows_(second.rows).changed, false);
  const pats = second.rows.map(r => ({ grade: r[0], score: r[1], pattern: r[2], description: r[3] }));
  assert.strictEqual(ctx.classifyHostTrust_('충청남도자치경찰위원회', pats).grade, 'S');
  assert.strictEqual(ctx.classifyHostTrust_('KB국민은행 · HUG…', pats).grade, 'A');
  assert.strictEqual(ctx.classifyHostTrust_('종근당', pats).grade, '검토');
});
check('파서 차수가 바뀌면 그 전에 읽은 상세는 다시 읽음', () => {
  const old = new Map([['p1', { detailChecked: '확인', detailCheckedAt: new Date(Date.now() - 3600000) }]]);
  const item = { id: 'p1', title: '공모전', keywords: '', target: '일반인', endDate: new Date(), dday: 30, hostGrade: 'B', _base: { fieldStatusOk: true } };
  const base = { urgentMaxDday: 5, recheckDays: 7, urgentRecheckDays: 1, detailDdayThreshold: 20 };
  assert.strictEqual(ctx.shouldEnrichDetail_(item, old, Object.assign({ parserSince: 0 }, base)), false);
  assert.strictEqual(ctx.shouldEnrichDetail_(item, old, Object.assign({ parserSince: Date.now() - 60000 }, base)), true);
});
check('앱 전송: 1,500자를 넘는 공고도 원문 전체를 보냄 (시트에는 저장 안 함) · 6시간 캐시 · 실패하면 생략', () => {
  const longBody = '○ 공모개요 - ' + '서울 야간경제 설명 문장입니다. '.repeat(160) + '○ 접수방법 - 홈페이지에서 신청 ○ 심사기준 - 창의성 30점 ★끝표시★';
  DETAILS['545061'] = detailHtml({ title: '서울 로컬브랜드 AI 숏폼 공모전', fields: [['분야', '영상']], body: longBody });
  env.cacheStore.clear();
  const before = env.fetchLog.length;
  const res = get({ action: 'item', id: '545061' });
  assert.ok(res.ok);
  assert.ok(res.item.fullText.length > 1500, `전체 길이 ${res.item.fullText.length}`);
  assert.ok(res.item.fullText.indexOf('★끝표시★') >= 0, '뒤쪽 심사기준까지 들어 있어야 함');
  assert.ok(res.item.summary.length <= 1500 + 5, '시트 요약은 그대로 1,500자');
  assert.strictEqual(env.fetchLog.length - before, 1);
  get({ action: 'item', id: '545061' });
  assert.strictEqual(env.fetchLog.length - before, 1, '두 번째는 캐시에서');
  // 읽기 실패 → fullText 없이 정상 응답
  env.cacheStore.clear();
  const orig = DETAILS['545061'];
  DETAILS['545061'] = undefined;
  const prevFetch = apiFetchOverride.fn;
  apiFetchOverride.fn = url => (url.indexOf('/view/contest/545061') >= 0 ? { code: 500, body: 'err' } : null);
  try {
    const bad = get({ action: 'item', id: '545061' });
    assert.ok(bad.ok);
    assert.strictEqual(bad.item.fullText, undefined);
  } finally {
    apiFetchOverride.fn = prevFetch;
    DETAILS['545061'] = orig;
  }
});
check('원문 보충은 호출당 3건까지, pending은 캐시만 붙이고 새로 읽지 않음', () => {
  const items = Array.from({ length: 8 }, (_, i) => ({ id: String(910000 + i), officialUrl: '' }));
  env.cacheStore.clear();
  let before = env.fetchLog.length;
  ctx.attachFullText_(items);
  assert.strictEqual(env.fetchLog.length - before, 3);
  assert.strictEqual(items.filter(i => i.fullText).length, 3);
  // pending: 캐시에 있는 것만 붙이고 상세를 새로 요청하지 않음 (가져오기가 느려지면 안 됨)
  before = env.fetchLog.length;
  const res = get({ action: 'pending' });
  assert.ok(res.ok);
  assert.strictEqual(env.fetchLog.slice(before).filter(u => u.indexOf('/view/contest/') >= 0).length, 0);
});
check('진단: 새 소스 접근 확인 — 폼이 없는 페이지면 모두의공모는 1번만 요청하고 POST 하지 않음', () => {
  const before = env.fetchLog.length;
  const rep = ctx.probeSources();
  const probed = env.fetchLog.slice(before);
  assert.strictEqual(probed.length, 2);
  assert.ok(probed.some(u => u.indexOf('modu.go.kr') >= 0) && probed.some(u => u.indexOf('loud.kr') >= 0));
  assert.ok(/모두의공모 후기 게시판\(세션·CSRF 흐름\) → 1\) 목록 페이지 HTTP/.test(rep));
  assert.ok(/폼을 못 찾음/.test(rep));
});
check('진단 흐름: 쿠키 · CSRF · 폼 칸을 읽어 그대로 POST (브라우저와 같은 순서)', () => {
  const page = '<html><head><meta name="_csrf" content="TOK123"/><meta name="_csrf_header" content="X-CSRF-TOKEN"/></head><body>'
    + '<form id="bbsListFrm" method="post"><input type="hidden" name="menu_id" value="527"/><input type="hidden" name="pageIndex" value="1">'
    + '<input type="text" name="search_txt" value=""><input type="checkbox" name="off" value="y"><input type="checkbox" name="on" value="y" checked><input type="button" name="btn" value="x"></form></body></html>';
  const list = '<ul><li><a href="/front/epilogue/view.do?id=9">후기 아홉</a></li><li><a href="/front/epilogue/view.do?id=8">후기 여덟</a></li></ul> 총 23건';
  const calls = [];
  const original = ctx.UrlFetchApp.fetch;
  ctx.UrlFetchApp.fetch = (url, opts) => {
    calls.push({ url, opts });
    const isList = url.indexOf('epilogueNewList.do') >= 0 && opts.method === 'post';
    return {
      getResponseCode: () => 200,
      getContentText: () => (isList ? list : url.indexOf('loud.kr') >= 0 ? '<html></html>' : page),
      getHeaders: () => ({ 'Content-Type': 'text/html;charset=UTF-8' }),
      getAllHeaders: () => ({ 'Content-Type': 'text/html', 'Set-Cookie': ['JSESSIONID=abc123; Path=/; HttpOnly', 'WMONID=w1; Max-Age=3600'] })
    };
  };
  try {
    const rep = ctx.probeSources();
    const post = calls.find(c => c.opts.method === 'post');
    assert.ok(post, 'POST 가 나가야 함');
    assert.strictEqual(post.opts.headers.Cookie, 'JSESSIONID=abc123; WMONID=w1');
    assert.strictEqual(post.opts.headers['X-CSRF-TOKEN'], 'TOK123');
    assert.ok(post.opts.headers.Referer.indexOf('epilogueNewListPage.do') >= 0);
    assert.strictEqual(JSON.stringify(post.opts.payload), JSON.stringify({ menu_id: '527', pageIndex: '1', search_txt: '', on: 'y' }));
    assert.ok(/쿠키 이름: JSESSIONID,WMONID/.test(rep) && /CSRF 토큰 있음/.test(rep));
    assert.ok(!/TOK123/.test(rep) && !/abc123/.test(rep), '토큰 · 쿠키 값은 로그에 남기지 않음');
    assert.ok(/건수 표시 총 23건/.test(rep) && /li 2/.test(rep) && /view\.do\?id=9 \| 후기 아홉/.test(rep));
  } finally {
    ctx.UrlFetchApp.fetch = original;
  }
});
check('진단 도우미: 쿠키 · CSRF · 폼 칸 · 링크 · 스크립트 주소', () => {
  assert.strictEqual(JSON.stringify(ctx.cookiesFrom_({ 'Set-Cookie': 'A=1; Path=/' })), JSON.stringify(['A=1']));
  assert.strictEqual(ctx.probeFormFields_('<p>없음</p>', 'bbsListFrm'), null);
  assert.strictEqual(ctx.probeCsrf_('<meta name="x" content="y">').token, '');
  const a = ctx.probeAnchors_('<ul><li><a href="/front/epilogue/view.do?id=1"><span>첫 후기</span></a></li><li><a href="#"> </a></li></ul>');
  assert.strictEqual(a.length, 1);
  assert.ok(/view\.do\?id=1 \| 첫 후기/.test(a[0]));
  const nav = '<a href="/m1">메뉴1</a><a href="/m2">메뉴2</a><a href="/front/epilogue/view.do?seq=7">후기 7</a>';
  assert.strictEqual(JSON.stringify(ctx.probeAnchors_(nav, 2, 5).map(l => l.split('|')[1].trim())), JSON.stringify(['후기 7']));
  const ajax = ctx.probeAjax_('<script>$.ajax({url: "/front/epilogue/epilogueNewListAjax.do?menu_id=527", type:"post"}); var x="/a/b.do";</script><script src="/x.js"></script>');
  assert.ok(ajax.indexOf('/front/epilogue/epilogueNewListAjax.do?menu_id=527') >= 0, JSON.stringify(ajax));
  assert.ok(ajax.indexOf('/a/b.do') >= 0);
  assert.strictEqual(ajax.length, new Set(ajax).size);
  const e = ctx.probeEndpoints_('<script src="/js/app.js"></script><script>fetch("/api/contest/list?page=1")</script>');
  assert.ok(/\/js\/app\.js/.test(e[0]));
  assert.ok(/\/api\/contest\/list\?page=1/.test(e[1]));
});

/* ---------- 메뉴 정리 · 지금 보는 탭 정렬 ---------- */
check('메뉴: 최상위는 수집·정렬·앱 반영만, 나머지는 설정·도구로 묶음 · 업그레이드·첫 수집 없음', () => {
  ctx.onOpen();
  const menu = env.ui.menus[env.ui.menus.length - 1];
  const top = menu.items.map(i => i[0]);
  assert.deepStrictEqual(top, ['지금 수집', '빠른 수집만', '앱으로 체크 → 앱 전송 탭 반영']);
  assert.deepStrictEqual(menu.subs.map(s => s.title), ['지금 보는 탭 정렬', '설정·도구']);
  const all = menu.items.concat(...menu.subs.map(s => s.items));
  assert.ok(!all.some(i => /업그레이드/.test(i[0])));
  // 모든 메뉴 항목의 함수가 실제로 있어야 함
  all.forEach(([label, fn]) => assert.strictEqual(typeof ctx[fn], 'function', `${label} → ${fn}`));
});
const listTab = () => ss.raw('추천 공모전');
const tm_ = v => (v instanceof Date ? v.getTime() : (v ? Date.parse(String(v).slice(0, 10)) : Infinity));
const sortRows_ = () => listTab().rowsAsObjects().filter(r => r['올콘ID'] !== undefined && r['올콘ID'] !== '');
check('정렬: 마감 빠른 순 — 날짜 오름차순 · 행 내용 그대로 함께 이동 · 임시 열 제거', () => {
  const before = sortRows_();
  assert.ok(before.length >= 3, '추천 탭에 정렬해 볼 행이 있어야 함');
  const titleOf = new Map(before.map(r => [String(r['올콘ID']), r['제목']]));
  const cols = listTab().maxCols;
  ss.active = ss.getSheetByName('추천 공모전');
  ctx.sortByDeadlineNow();
  const after = sortRows_();
  assert.strictEqual(after.length, before.length);
  const times = after.map(r => tm_(r['접수마감']));
  for (let i = 1; i < times.length; i++) assert.ok(times[i - 1] <= times[i], `마감 순서 어긋남 ${i}`);
  after.forEach(r => assert.strictEqual(r['제목'], titleOf.get(String(r['올콘ID']))));
  assert.strictEqual(listTab().maxCols, cols, '정렬용 임시 열이 남음');
  assert.ok(/정렬/.test(ss.toasts.slice(-1)[0]));
});
check('정렬: 주최등급 S→A→B→C(없음 맨 뒤), 같은 등급 안에서는 마감 빠른 순', () => {
  ss.active = ss.getSheetByName('추천 공모전');
  ctx.sortByGradeNow();
  const rows = sortRows_();
  const rank = g => (['S', 'A', 'B', 'C'].indexOf(String(g).trim()) + 1) || 9;
  for (let i = 1; i < rows.length; i++) {
    const a = rows[i - 1], b = rows[i];
    assert.ok(rank(a['주최등급']) <= rank(b['주최등급']), `등급 순서 ${a['주최등급']}→${b['주최등급']}`);
    if (rank(a['주최등급']) === rank(b['주최등급'])) {
      const ta = tm_(a['접수마감']);
      const tb = tm_(b['접수마감']);
      assert.ok(ta <= tb, '같은 등급 안에서 마감 순서 어긋남');
    }
  }
});
check('정렬: 추천점수 높은 순 · 체크박스 검증은 데이터 행에만 남음', () => {
  ss.active = ss.getSheetByName('추천 공모전');
  const countValidations = () => [...listTab().validation.keys()].filter(k => k.endsWith(',21')).length;
  const checksBefore = countValidations();
  ctx.sortByScoreNow();
  const rows = sortRows_();
  for (let i = 1; i < rows.length; i++) assert.ok(Number(rows[i - 1]['추천점수']) >= Number(rows[i]['추천점수']));
  assert.strictEqual(countValidations(), checksBefore, '정렬 뒤 체크박스 검증 개수가 달라짐');
  assert.ok(!listTab().validation.has(`${listTab().getLastRow() + 1},21`));
});
check('정렬: 다른 탭에서는 안내만 하고 아무것도 바꾸지 않음', () => {
  ss.active = ss.getSheetByName('설정');
  const snapshot = JSON.stringify([...ss.raw('설정').cells]);
  const alerts = env.ui.alerts.length;
  ctx.sortByDeadlineNow();
  assert.strictEqual(env.ui.alerts.length, alerts + 1);
  assert.strictEqual(JSON.stringify([...ss.raw('설정').cells]), snapshot);
});
check('정렬 키: 마감일 없음은 맨 뒤 · 날짜 객체도 처리', () => {
  const k = (m, e, g, s) => ctx.sortKeyFor_(m, e, g, s);
  assert.ok(k('deadline', '2026-12-10') < k('deadline', '2026-12-11'));
  assert.ok(k('deadline', new Date('2026-12-10T00:00:00+09:00')) < k('deadline', ''));
  assert.ok(k('grade', '2026-12-20', 'S') < k('grade', '2026-12-01', 'A'));
  assert.ok(k('grade', '2026-12-20', 'C') < k('grade', '2026-12-01', '검토'));
  assert.ok(k('score', '2026-12-20', 'B', 90) < k('score', '2026-12-01', 'B', 80));
});

/* ---------- 모두의광장 후보 수집 ---------- */
const moduLi = (id, status, start, end, org, title, dept, share) =>
  `<li><a href="/front/epilogue/epilogueNewViewPage.do?menu_id=527&amp;bbs_id=${id}" class="tit"><span class="state">${status}</span><span class="date">${start} ~ ${end}</span><strong>【${org}】&nbsp;${title}</strong></a><p class="dept">${dept}</p><span class="share">공유 ${share}</span></li>`;
const moduPage = lis => `<ul class="list">${lis.join('')}</ul>`;
check('모두의광장 파서: 링크 밖 담당부서를 분리 · 상태/기간/기관/제목 · 주소 &amp; 풀기', () => {
  const items = ctx.parseModuList_(moduPage([
    moduLi('aaa111', '진행 중', '2026-10-21', '2027-01-06', '방송미디어통신위원회', '제12회 한국문화AI영상대전', '방송미디어통신위원회 사무처 방송정책국', 4),
    moduLi('bbb222', '종료', '2026-11-23', '2026-12-03', '한국세라믹기술원', '시험 모집', '한국세라믹기술원', 0)
  ]));
  assert.strictEqual(items.length, 2);
  const a = items[0];
  assert.strictEqual(a.id, 'aaa111');
  assert.strictEqual(a.status, '진행 중');
  assert.strictEqual(a.start, '2026-10-21');
  assert.strictEqual(a.end, '2027-01-06');
  assert.strictEqual(a.org, '방송미디어통신위원회');
  assert.strictEqual(a.title, '제12회 한국문화AI영상대전');
  assert.strictEqual(a.dept, '방송미디어통신위원회 사무처 방송정책국');
  assert.strictEqual(a.url, 'https://modu.go.kr/front/epilogue/epilogueNewViewPage.do?menu_id=527&bbs_id=aaa111');
  assert.strictEqual(items[1].status, '종료');
});
check('모두의광장 파서: 링크 안에 담당부서·공유 수까지 들어 있어도 제목에서 떼어 냄', () => {
  const html = '<ul><li><a href="/front/epilogue/epilogueNewViewPage.do?menu_id=527&bbs_id=ccc333"><span>진행 중</span> 2026-09-07 ~ 2027-01-15 【상주시】&nbsp;대표축제 대국민 아이디어 공모전 개최 공고 경상북도 상주시 공유 26</a></li></ul>';
  const [item] = ctx.parseModuList_(html);
  assert.strictEqual(item.title, '대표축제 대국민 아이디어 공모전 개최 공고');
  assert.strictEqual(item.org, '상주시');
  assert.strictEqual(item.end, '2027-01-15');
});
check('모두의광장 파서: 담당부서는 링크 안, 공유 수만 링크 밖 — 제목에서 부서를 떼어 냄(가장 가능성 높은 모양)', () => {
  const html = '<ul><li><a href="/front/epilogue/epilogueNewViewPage.do?menu_id=527&bbs_id=eee555"><span>진행 중</span><span>2026-12-03 ~ 2026-12-17</span> 【기후에너지환경부】&nbsp;2027년 ASF 대응 서식밀도 외부조사원 모집 기후에너지환경부 국립생물자원관 생물다양성연구부 기후환경생물연구과</a><span>공유 0</span></li></ul>';
  const [item] = ctx.parseModuList_(html);
  assert.strictEqual(item.title, '2027년 ASF 대응 서식밀도 외부조사원 모집');
  assert.strictEqual(item.dept, '기후에너지환경부 국립생물자원관 생물다양성연구부 기후환경생물연구과');
});
check('모두의광장 파서: <li> 모양이 아니어도 링크만으로 읽고, 중복 id · 빈 응답은 걸러냄', () => {
  const html = '<div><a href="/x?bbs_id=ddd444">진행 중 2026-12-01 ~ 2026-12-31 【조달청】 국민평가단 모집</a><a href="/x?bbs_id=ddd444">진행 중 2026-12-01 ~ 2026-12-31 【조달청】 국민평가단 모집</a></div>';
  assert.strictEqual(ctx.parseModuList_(html).length, 1);
  assert.strictEqual(ctx.parseModuList_('').length, 0);
  assert.strictEqual(ctx.parseModuList_('<ul><li>링크 없음</li></ul>').length, 0);
});
check('모두의광장 분류: 공모/모집 구분과 내 분야(영상·카피·디자인·아이디어) 표시', () => {
  const c = t => ctx.classifyModu_(t);
  assert.strictEqual(c('제12회 한국문화AI영상대전').kind, '공모');
  assert.ok(c('제12회 한국문화AI영상대전').mine);
  assert.deepStrictEqual(Array.from(c('제12회 한국문화AI영상대전').tags), ['영상', 'AI']);
  assert.ok(c('국민추천제 홍보 문구 공모').mine && c('국민추천제 홍보 문구 공모').tags.indexOf('카피·네이밍') >= 0);
  assert.ok(c('신규 로고 · 포스터 디자인 공모전').mine);
  assert.ok(c('대표축제 대국민 아이디어 공모전 개최 공고').mine);
  assert.strictEqual(c('2027 서울국제정원박람회 작가정원 작품공모').mine, false);
  assert.strictEqual(c('혁신제품 스카우터 데모데이 국민평가단(대면) 모집').kind, '모집');
  assert.strictEqual(c('혁신제품 영상 평가단 모집').mine, false, '모집 공고는 내 분야로 치지 않음');
  assert.strictEqual(c('국민추천제 개편 누리집 탐정단 모집').kind, '모집');
  assert.strictEqual(c('2026 대전 0시축제 서포터즈 모집').kind, '모집', '지명 대전은 대회 낱말이 아님');
  assert.strictEqual(c('제12회 한국문화AI영상대전').kind, '공모');
  assert.ok(c('2026 경기도한의사회 한의약 컨텐츠 공모전').mine && c('낚시문화 콘텐츠 공모전').mine, '콘텐츠 공모는 내 분야');
  assert.ok(c('전 국민 AI 공모전').mine, 'AI 공모는 내 분야');
  assert.strictEqual(c('AI 서비스 이용 안내').mine, false, '공모가 아니면 내 분야 아님')
});
check('모두의광장 올콘 중복: 기관명 붙은 제목 · 끝의 개최 공고 · 짧은 제목 오탐 방지', () => {
  const keys = ['상주시대표축제대국민아이디어공모전', '2027서울국제정원박람회작가정원작품공모', '상주시홍보영상공모전', '영상공모전'].map(k => ctx.moduTitleKey_(k)).filter(k => k.length >= 6);
  const o = (t, org) => ctx.moduOverlap_(t, org, keys);
  assert.strictEqual(o('대표축제 대국민 아이디어 공모전 개최 공고', '상주시'), '겹침');
  assert.strictEqual(o('2027 서울국제정원박람회 작가정원 작품공모', '서울특별시'), '겹침');
  assert.strictEqual(o('홍보영상 공모전', '상주시'), '겹침');
  assert.strictEqual(o('제12회 한국문화AI영상대전', '방송미디어통신위원회'), '새 공고');
  assert.strictEqual(o('영상 공모전', '어딘가'), '새 공고', '짧은 제목은 포함 관계만으로 겹침 처리하지 않음');
});

function moduFetchFake(pages, calls) {
  return (url, opts) => {
    calls.push({ url, opts });
    const ok = body => ({
      getResponseCode: () => 200, getContentText: () => body,
      getHeaders: () => ({ 'Content-Type': 'text/html' }),
      getAllHeaders: () => ({ 'Set-Cookie': ['JSESSIONID=sess9; Path=/'] })
    });
    if (opts.method === 'post') {
      const n = Number(opts.payload.miv_pageNo);
      return ok(pages[n - 1] || '<ul></ul>');
    }
    return ok('<meta name="_csrf" content="TK9"/><form id="bbsListFrm"><input type="hidden" name="miv_pageNo" value=""/><input name="pagetype" value="bbs"/></form>');
  };
}
check('모두의광장 수집: 쿠키·CSRF로 쪽을 넘겨 읽고 탭에 쓰기 · 진행 중 없는 쪽에서 멈춤 · 올콘 중복 표시', () => {
  const pages = [
    moduPage([
      moduLi('p1a', '진행 중', '2026-10-21', ymd(30), '방송미디어통신위원회', '제12회 한국문화AI영상대전', '사무처', 4),
      moduLi('p1b', '진행 중', '2026-11-10', ymd(5), '상주시', '홍보영상 공모전', '상주시', 7),
      moduLi('p1c', '진행 중', '2026-11-30', ymd(40), '조달청', '국민평가단 모집', '구매사업국', 1)
    ]),
    moduPage([
      moduLi('p2a', '진행 중', '2026-11-01', ymd(12), '인사혁신처', '국민추천제 홍보 문구 공모', '인재정보기획관', 2),
      moduLi('p2b', '종료', '2026-10-01', ymd(-3), '산림청', '숲 포스터 공모전', '산림청', 0)
    ]),
    moduPage([moduLi('p3a', '종료', '2026-09-01', ymd(-40), '해양수산부', '오래된 로고 공모전', '해수부', 0)])
  ];
  const calls = [];
  const original = ctx.UrlFetchApp.fetch;
  ctx.UrlFetchApp.fetch = moduFetchFake(pages, calls);
  try {
    const s = ctx.collectModu_({});
    const posts = calls.filter(c => c.opts.method === 'post');
    assert.strictEqual(posts.length, 3, '1~3쪽까지만 요청(3쪽에 진행 중이 없어 멈춤)');
    assert.deepStrictEqual(posts.map(p => p.opts.payload.miv_pageNo), ['1', '2', '3']);
    posts.forEach(p => {
      assert.strictEqual(p.opts.headers.Cookie, 'JSESSIONID=sess9');
      assert.strictEqual(p.opts.headers['X-CSRF-TOKEN'], 'TK9');
      assert.strictEqual(p.opts.payload.pagetype, 'bbs');
    });
    assert.strictEqual(s.fetched, 6);
    assert.strictEqual(s.added, 6);
    const rows = ss.raw('모두의광장').rowsAsObjects();
    assert.strictEqual(rows.length, 6);
    // 진행 중 + 내 분야가 위, 모집은 진행 중 안에서도 아래, 종료는 맨 아래
    assert.deepStrictEqual(rows.map(r => r['모두ID']), ['p1b', 'p2a', 'p1a', 'p1c', 'p2b', 'p3a']);
    const by = id => rows.find(r => r['모두ID'] === id);
    assert.strictEqual(by('p1b')['올콘 중복'], '겹침', '올콘 전체 수집에 같은 제목이 있음');
    assert.strictEqual(by('p1a')['올콘 중복'], '새 공고');
    assert.strictEqual(by('p1a')['내 분야'], '영상, AI');
    assert.strictEqual(by('p1c')['구분'], '모집');
    assert.strictEqual(by('p1b')['D-Day'], 'D-5');
    assert.strictEqual(by('p2b')['D-Day'], '마감');
    assert.strictEqual(by('p2b')['상태'], '종료');
    assert.strictEqual(by('p1a')['담당부서'], '사무처');
    assert.ok(/epilogueNewViewPage\.do\?menu_id=527&bbs_id=p1a/.test(by('p1a')['링크']));
    assert.strictEqual(s.openMine, 3);
    assert.strictEqual(s.openMineNew, 2);
    assert.strictEqual(ss.raw('모두의광장').get(1, 1), 'D-Day');
  } finally {
    ctx.UrlFetchApp.fetch = original;
  }
});
check('모두의광장 수집: 다시 돌려도 메모 · 최초발견 보존 · 목록에서 빠진 행은 마감 뒤 14일까지만 남김', () => {
  const sh = ss.raw('모두의광장');
  const memoCol = sh.col('메모');
  const idCol = sh.col('모두ID');
  const firstCol = sh.col('최초발견');
  let rowOf = id => { for (let r = 2; r <= sh.getLastRow(); r++) if (sh.get(r, idCol) === id) return r; return -1; };
  const first = sh.get(rowOf('p1a'), firstCol);
  sh.set(rowOf('p1a'), memoCol, '영상 AI로 가능 — 주제 확인');
  // 이번엔 1쪽만 있고 p1c · p2a 는 빠짐 + 마감 40일 전 p3a 는 보존 기간(14일) 밖
  const pages = [moduPage([
    moduLi('p1a', '진행 중', '2026-10-21', ymd(30), '방송미디어통신위원회', '제12회 한국문화AI영상대전', '사무처', 9),
    moduLi('p9z', '진행 중', '2026-12-01', ymd(20), '문화체육관광부', '새 포스터 공모전', '문체부', 0)
  ])];
  const calls = [];
  const original = ctx.UrlFetchApp.fetch;
  ctx.UrlFetchApp.fetch = moduFetchFake(pages, calls);
  try {
    const s = ctx.collectModu_({});
    assert.strictEqual(s.added, 1);
    assert.strictEqual(calls.filter(c => c.opts.method === 'post').length, 2, '진행 중이 있으니 2쪽을 요청하고, 빈 쪽에서 멈춤');
    const ids = ss.raw('모두의광장').rowsAsObjects().map(r => r['모두ID']);
    assert.ok(ids.indexOf('p3a') < 0, '마감 40일 지난 행은 정리');
    assert.ok(ids.indexOf('p2a') >= 0 && ids.indexOf('p1c') >= 0 && ids.indexOf('p2b') >= 0, '빠졌어도 진행 중이거나 마감 직후면 남김');
    const after = ss.raw('모두의광장');
    rowOf = id => { for (let r = 2; r <= after.getLastRow(); r++) if (after.get(r, idCol) === id) return r; return -1; };
    assert.strictEqual(after.get(rowOf('p1a'), memoCol), '영상 AI로 가능 — 주제 확인');
    assert.strictEqual(String(after.get(rowOf('p1a'), firstCol)), String(first));
  } finally {
    ctx.UrlFetchApp.fetch = original;
  }
});
check('모두의광장 수집: 구조가 바뀌어 읽지 못하면 예외 · 탭은 건드리지 않음 · 메뉴는 알림만', () => {
  const sh = ss.raw('모두의광장');
  const before = JSON.stringify([...sh.cells]);
  const original = ctx.UrlFetchApp.fetch;
  ctx.UrlFetchApp.fetch = (url, opts) => ({ getResponseCode: () => 200, getContentText: () => '<html>폼 없음</html>', getHeaders: () => ({}) });
  try {
    assert.throws(() => ctx.collectModu_({}), /bbsListFrm/);
    const alerts = env.ui.alerts.length;
    ctx.collectModuNow();
    assert.strictEqual(env.ui.alerts.length, alerts + 1);
    assert.strictEqual(JSON.stringify([...sh.cells]), before);
  } finally {
    ctx.UrlFetchApp.fetch = original;
  }
});
check('모두의광장 수집: 올콘 수집 실행 끝에 같이 돌고, 실패해도 올콘 결과는 정상 · 빠른 수집은 건너뜀 · 설정으로 끌 수 있음', () => {
  const log = () => ss.raw('실행 로그').rowsAsObjects().pop();
  // 기본 가짜 응답은 목록 폼이 없는 페이지 → 실패가 메모에만 남음
  ctx.runContestRadarV3();
  assert.ok(/모두의광장 수집 실패/.test(log()['메시지']), log()['메시지']);
  assert.ok(log()['결과'] !== 'ERROR');
  // 빠른 수집: 모두의광장 요청 없음
  let before = env.fetchLog.length;
  ctx.runQuickCollection();
  assert.ok(!env.fetchLog.slice(before).some(u => u.indexOf('modu.go.kr') >= 0));
  // 설정에서 끔
  const st = ss.raw('설정');
  let row = -1;
  for (let r = 5; r < 90; r++) if (st.get(r, 1) === '모두의광장 수집') row = r;
  assert.ok(row > 0, '설정 탭에 켜고 끄는 줄이 추가돼야 함');
  assert.strictEqual(st.get(row, 2), true);
  st.set(row, 2, false);
  before = env.fetchLog.length;
  ctx.runContestRadarV3();
  assert.ok(!env.fetchLog.slice(before).some(u => u.indexOf('modu.go.kr') >= 0));
  st.set(row, 2, true);
});
check('탭 순서에 모두의광장 포함 · 메뉴에서 수집 항목 연결', () => {
  ctx.onOpen();
  const menu = env.ui.menus[env.ui.menus.length - 1];
  const tools = menu.subs.find(s => s.title === '설정·도구').items.map(i => i[1]);
  assert.ok(tools.indexOf('collectModuNow') >= 0);
});

check('cleanBenefit_', () => {
  assert.strictEqual(ctx.cleanBenefit_('총 상금 200만원 접수처 본 정보는'), '총 상금 200만원');
  assert.strictEqual(ctx.cleanBenefit_('상금 100만원 및 홈페이지 게시'), '상금 100만원 및 홈페이지 게시');
});

const failed = results.filter(r => r[0] === 'FAIL');
results.forEach(r => console.log(r[0] === 'PASS' ? '  ✓' : '  ✗', r[1], r[2] ? '— ' + r[2] : ''));
console.log(`\n${results.length - failed.length}/${results.length} 통과`);
process.exit(failed.length ? 1 : 0);
