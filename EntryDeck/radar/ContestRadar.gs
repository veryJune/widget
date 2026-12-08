/**
 * @OnlyCurrentDoc
 */

/**
 * ALL-CON CONTEST RADAR V3.1
 *
 * 안정성 설계 (V3 그대로)
 * 1) t=1 대학생·일반인 + t=3 청소년 목록을 함께 수집
 * 2) 올콘 ID 기준 중복 제거
 * 3) 소스별 최대 페이지·전체 요청 수·실행시간 예산 제한
 * 4) 요청 사이 지연 및 오류 시 지수형 재시도
 * 5) 상세 페이지는 신규·긴급·정보부족 항목만 제한적으로 보강
 * 6) 스크립트 잠금으로 중복 실행 차단
 * 7) 응답 구조·수집량 급감·부분 수집을 건강도 경고로 기록
 * 8) 과거 데이터와 변경 이력 보존
 *
 * V3.1에서 바뀐 것
 * A) 상세 정보 이어받기: 이번 실행에서 상세를 열지 않은 항목도 상금·AI 조건·저작권·상세요약을 유지 (빠른 수집 포함)
 * B) 상세 파서: 위쪽 정보표 · 본문 · 사이트 하단 문구를 나눠 읽음. AI 조건 · 저작권 주의는 "[분류] 원문" 형태
 * C) 상세에서 응모대상을 확인하면 추천 · 검토 판정과 점수를 다시 계산
 * D) 설정 탭을 버전이 바뀔 때 초기화하지 않음. 빠진 설정만 추가하고 주최 패턴은 한 번만 보강
 * E) 앱 연동: 목록 탭 '앱으로' 체크 열, '앱 전송' 탭, 웹 앱 창구(doGet · doPost)
 * F) 목록 탭에서 고친 메모 보존, 점수 열 숫자 서식, 목록에서 잠깐 빠진 접수중 항목 보존
 */

const RADAR3 = {
  VERSION: '3.1',
  // 주최 패턴 보강 차수 — 올리면 다음 수집 때 설정 탭에 빠진 줄만 추가
  HOST_PATTERN_REV: '3.1-2',
  // 상세 파서 차수 — 올리면 그 전에 읽은 상세는 재확인 간격과 관계없이 차례로 다시 읽음
  PARSER_REV: '3.1-2',
  API_URL: 'https://www.all-con.co.kr/page/ajax.contest_list.php',
  VIEW_URL: 'https://www.all-con.co.kr/view/contest/',
  TZ: 'Asia/Seoul',

  SOURCES: [
    { t: '1', label: '대학생·일반인' },
    { t: '3', label: '청소년' }
  ],

  SHEETS: {
    DASHBOARD: '대시보드',
    URGENT: '긴급 D1-5',
    RECOMMENDED: '추천 공모전',
    PHOTO_VIDEO: '사진·영상',
    IDEA: '아이디어·마케팅',
    DESIGN: '디자인·웹툰',
    LITERATURE: '문학·학술',
    TODAY: '오늘 마감',
    REVIEW: '검토 필요',
    WATCHLIST: '내 관심',
    QUEUE: '앱 전송',
    MASTER: '전체 수집',
    HEALTH: '수집 상태',
    CHANGES: '변경 감지',
    MANUAL: 'URL 직접검증',
    MODU: '모두의광장',
    SETTINGS: '설정',
    LOGS: '실행 로그'
  },

  LIST_HEADERS: [
    'D-Day', '진행상황', '활동분야', '제목', '주최', '주최등급', '응모대상',
    '접수마감', '원문', '상금·혜택', 'AI 조건', '주요키워드', '추천점수',
    '신규', '발견소스', '상세확인', '최초발견', '최종확인', '메모', '올콘ID',
    '앱으로'
  ],

  MASTER_HEADERS: [
    'D-Day', '분류결과', '진행상황', '활동분야', '제목', '주최', '주최등급',
    '응모대상', '접수마감', '상금·혜택', 'AI 조건', '저작권 주의',
    '제외·검토사유', '주요키워드', '추천점수', '신규', '발견소스',
    '상세확인', '최초발견', '최종확인', '원문링크', '원본카테고리',
    '원본상태', '주최판단근거', '상세요약', '메모', '데이터해시', '올콘ID',
    '상세확인시각', '공식링크', '앱으로', '메모 기준값'
  ],

  QUEUE_HEADERS: [
    '올콘ID', '제목', '상태', '체크한 탭', '체크시각', '앱 반영시각', '메모'
  ],

  APP: {
    WAITING: '대기',
    IN_APP: '앱에 있음',
    CANCELED: '취소',
    EVENT_PREFIX: 'APPQ_',
    IN_APP_COLOR: '#D9EAD3'
  }
};

const LIST_COL = {
  TITLE: RADAR3.LIST_HEADERS.indexOf('제목') + 1,
  MEMO: RADAR3.LIST_HEADERS.indexOf('메모') + 1,
  ID: RADAR3.LIST_HEADERS.indexOf('올콘ID') + 1,
  APP: RADAR3.LIST_HEADERS.indexOf('앱으로') + 1
};

const MASTER_COL = {
  TITLE: RADAR3.MASTER_HEADERS.indexOf('제목') + 1,
  MEMO: RADAR3.MASTER_HEADERS.indexOf('메모') + 1,
  ID: RADAR3.MASTER_HEADERS.indexOf('올콘ID') + 1,
  APP: RADAR3.MASTER_HEADERS.indexOf('앱으로') + 1,
  MEMO_BASE: RADAR3.MASTER_HEADERS.indexOf('메모 기준값') + 1
};

// 전체 수집 머리글 → 레코드 키 (열 순서가 바뀌어도 이름으로 읽음)
const MASTER_KEYS = {
  'D-Day': 'ddayText', '분류결과': 'classification', '진행상황': 'status',
  '활동분야': 'field', '제목': 'title', '주최': 'host', '주최등급': 'hostGrade',
  '응모대상': 'target', '접수마감': 'endDate', '상금·혜택': 'benefit',
  'AI 조건': 'aiInfo', '저작권 주의': 'copyrightInfo', '제외·검토사유': 'reason',
  '주요키워드': 'keywords', '추천점수': 'score', '신규': 'isNew',
  '발견소스': 'sourceLabels', '상세확인': 'detailChecked',
  '최초발견': 'firstSeen', '최초 발견': 'firstSeen', '최종확인': 'lastSeen',
  '원문링크': 'url', '원본카테고리': 'rawCategory', '원본상태': 'rawStatus',
  '주최판단근거': 'hostReason', '상세요약': 'detailSummary', '메모': 'memo',
  '데이터해시': 'dataHash', '상세확인시각': 'detailCheckedAt',
  '공식링크': 'officialUrl', '앱으로': 'appCheck', '메모 기준값': 'memoBase'
};

/* =========================================================
 * 메뉴
 * ======================================================= */

// 12-08 메뉴 정리: 자주 쓰는 것만 맨 위, 나머지는 '설정·도구'로 묶음
//   ('업그레이드·첫 수집'은 '지금 수집'과 같은 동작이라 뺌)
function onOpen() {
  const ui = SpreadsheetApp.getUi();
  ui.createMenu('공모전 레이더')
    .addItem('지금 수집', 'runContestRadarV3')
    .addItem('빠른 수집만', 'runQuickCollection')
    .addSeparator()
    .addSubMenu(ui.createMenu('지금 보는 탭 정렬')
      .addItem('마감 빠른 순 (D-Day)', 'sortByDeadlineNow')
      .addItem('주최등급 높은 순 (S→C, 같으면 마감순)', 'sortByGradeNow')
      .addItem('추천점수 높은 순', 'sortByScoreNow'))
    .addItem('앱으로 체크 → 앱 전송 탭 반영', 'syncAppChecksNow')
    .addSeparator()
    .addSubMenu(ui.createMenu('설정·도구')
      .addItem('앱 연동: 토큰 보기·만들기', 'showAppToken')
      .addItem('앱 연동: 토큰 새로 만들기', 'resetAppToken')
      .addSeparator()
      .addItem('매일 자동 실행 설정', 'installDailyTrigger')
      .addItem('자동 실행 해제', 'removeContestRadarTriggers')
      .addItem('테스트 이메일', 'sendTestEmail')
      .addSeparator()
      .addItem('기술 열 모두 접기', 'collapseTechnicalColumns')
      .addItem('기술 열 모두 펼치기', 'expandTechnicalColumns')
      .addSeparator()
      .addItem('탭 정리 (한 번만 · 붙여 넣은 뒤)', 'retireLegacyTabs')
      .addItem('모두의광장 수집 (후보 탭)', 'collectModuNow')
      .addItem('진단: 새 소스 접근 확인', 'probeSources')
      .addItem('진단: 상세 페이지 샘플 저장', 'saveDetailSamples'))
    .addToUi();
}

/* =========================================================
 * 지금 보는 탭 정렬 (추천 공모전 · 검토 필요 · 전체 수집)
 *  - 행 서식(색 · 체크박스 · 링크)이 같이 움직이도록 시트 정렬 기능을 씀
 *  - 정렬 기준 값은 임시 열에 계산해 두었다가 정렬 뒤 바로 지움
 *  - 다음 수집 때는 기본 순서(추천순)로 다시 써짐
 *  - D-Day 열은 'D-5' 같은 글자라 그대로는 정렬이 틀어져서, 접수마감 날짜로 정렬함
 * ======================================================= */

const GRADE_RANK_ = { S: 0, A: 1, B: 2, C: 3 };

function sortByDeadlineNow() { sortActiveList_('deadline'); }
function sortByGradeNow() { sortActiveList_('grade'); }
function sortByScoreNow() { sortActiveList_('score'); }

function sortKeyFor_(mode, endValue, gradeValue, scoreValue) {
  let days = 99999; // 마감일 없음 → 맨 뒤
  const time = endValue instanceof Date
    ? endValue.getTime()
    : Date.parse(String(endValue || '').trim().slice(0, 10));
  if (isFinite(time)) days = Math.floor(time / 86400000);
  if (mode === 'deadline') return days;
  if (mode === 'grade') {
    const rank = GRADE_RANK_[String(gradeValue || '').trim().toUpperCase()];
    return (rank === undefined ? 4 : rank) * 1000000 + days;
  }
  const score = Number(scoreValue) || 0;
  return (10000000 - Math.round(score * 100)) * 1000000 + days;
}

function sortActiveList_(mode) {
  const ss = ss_();
  const sheet = ss.getActiveSheet();
  const names = [RADAR3.SHEETS.RECOMMENDED, RADAR3.SHEETS.REVIEW, RADAR3.SHEETS.MASTER];
  if (!sheet || names.indexOf(sheet.getName()) < 0) {
    SpreadsheetApp.getUi().alert(
      '정렬은 "추천 공모전" · "검토 필요" · "전체 수집" 탭에서 실행해 주세요.'
    );
    return;
  }

  const lastRow = sheet.getLastRow();
  if (lastRow < 3) {
    ss.toast('정렬할 행이 없습니다.', '공모전 레이더', 5);
    return;
  }

  const rowCount = lastRow - 1;
  const maxColumns = sheet.getMaxColumns();
  const headers = sheet.getRange(1, 1, 1, maxColumns).getValues()[0].map(v => String(v).trim());
  const endCol = headers.indexOf('접수마감') + 1;
  const gradeCol = headers.indexOf('주최등급') + 1;
  const scoreCol = headers.indexOf('추천점수') + 1;
  if (!endCol || (mode === 'grade' && !gradeCol) || (mode === 'score' && !scoreCol)) {
    SpreadsheetApp.getUi().alert('이 탭에서 정렬에 쓸 열(접수마감·주최등급·추천점수)을 찾지 못했습니다.');
    return;
  }

  const pick = col => col
    ? sheet.getRange(2, col, rowCount, 1).getValues().map(line => line[0])
    : [];
  const ends = pick(endCol);
  const grades = pick(gradeCol);
  const scores = pick(scoreCol);
  const keys = ends.map((end, i) => [sortKeyFor_(mode, end, grades[i], scores[i])]);

  const helperCol = maxColumns + 1;
  sheet.insertColumnAfter(maxColumns);
  try {
    sheet.getRange(2, helperCol, rowCount, 1).setValues(keys);
    sheet.getRange(2, 1, rowCount, helperCol)
      .sort({ column: helperCol, ascending: true });
  } finally {
    sheet.deleteColumn(helperCol);
  }

  const label = { deadline: '마감 빠른 순', grade: '주최등급 높은 순', score: '추천점수 높은 순' }[mode];
  ss.toast(`"${sheet.getName()}" 탭을 ${label}으로 정렬했습니다. 다음 수집 때 기본 순서로 돌아갑니다.`, '공모전 레이더', 6);
}

function runQuickCollection() {
  runContestRadarV3({ quickMode: true });
}

/* =========================================================
 * 메인 실행
 * ======================================================= */

function runContestRadarV3(options) {
  options = options || {};
  const ss = ss_();
  const lock = LockService.getScriptLock();

  if (!lock.tryLock(5000)) {
    ss.toast(
      '다른 수집 작업이 실행 중이어서 이번 실행을 건너뜁니다.',
      '공모전 레이더',
      8
    );
    return;
  }

  const started = Date.now();
  const runtime = {
    started,
    requestCount: 0,
    detailCount: 0,
    warnings: [],
    sourceStats: [],
    quickMode: Boolean(options.quickMode)
  };

  let result = {
    fetched: 0, urgent: 0, recommended: 0, today: 0,
    review: 0, newRecommended: 0, changes: 0
  };

  try {
    rememberSpreadsheetId_(ss);
    const existing = readExistingMaster_(ss);
    const isFirstRun = existing.size === 0;

    ensureV3Structure_();
    const config = readConfig_();
    runtime.config = config;
    checkTimeZone_(runtime);

    // 목록 탭에서 사람이 바꾼 것(메모 · 앱으로 체크)을 덮어쓰기 전에 거둠
    const tabScan = scanAppTabs_(ss);
    const memoCount = harvestMemos_(existing, tabScan);
    const queueResult = harvestAppQueue_(ss, tabScan, { reconcile: false });

    const fetchResult = fetchAllSources_(config, runtime);
    let normalized = fetchResult.rows
      .map(row => normalizeContest_(row, config, new Date()))
      .filter(Boolean);

    if (!runtime.quickMode && config.detailEnrichmentEnabled) {
      normalized = enrichSelectedDetails_(
        normalized, existing, config, runtime
      );
    }
    carryOverDetails_(normalized, existing);

    const now = new Date();
    const collections = buildCollections_(
      normalized, existing, now, isFirstRun, config
    );

    const changes = detectChanges_(collections.all, existing);
    const unseen = collectUnseen_(
      existing, new Set(collections.all.map(item => item.id)), config, now
    );
    const masterItems = collections.all.concat(unseen).sort(masterSort_);

    const appState = readAppState_(ss);
    writeMaster_(masterItems, appState);
    // 12-08 탭 정리: 긴급 · 오늘 마감 · 분야 탭은 더 쓰지 않음(추천 탭의 D-Day 정렬 · 색이 대신함)
    writeListSheet_(RADAR3.SHEETS.RECOMMENDED, collections.recommended, appState);
    writeListSheet_(RADAR3.SHEETS.REVIEW, collections.review, appState);
    appendChanges_(changes);
    writeHealth_(runtime, fetchResult, normalized.length, changes.length);
    refreshDashboard_(collections, runtime, changes.length, appState);

    result = {
      fetched: normalized.length,
      urgent: collections.urgent.length,
      recommended: collections.recommended.length,
      today: collections.today.length,
      review: collections.review.length,
      newRecommended: collections.recommended.filter(x => x.isNew === 'NEW').length,
      changes: changes.length
    };

    const newMailItems = collections.recommended.filter(
      x => x.isNew === 'NEW' && x.score >= config.alertMinScore
    );
    if (config.email && newMailItems.length) {
      sendDigest_(newMailItems, config, runtime.warnings);
    }

    const notes = [];
    // 모두의광장 후보 탭: 실패해도 올콘 수집 결과에는 영향 없음(실행 로그 메모에만 남김)
    if (!runtime.quickMode && config.moduEnabled && Date.now() - started < config.maxRuntimeMs - 90000) {
      try {
        const modu = collectModu_({ deadline: started + config.maxRuntimeMs - 30000 });
        notes.push(`모두의광장 ${modu.fetched}건(새로 ${modu.added}, 내 분야 접수중 ${modu.openMine})`);
      } catch (error) {
        notes.push('모두의광장 수집 실패: ' + (error && error.message ? error.message : error));
      }
    }
    if (memoCount) notes.push(`목록 탭 메모 ${memoCount}건 반영`);
    if (queueResult.added) notes.push(`앱 전송 +${queueResult.added}`);
    if (unseen.length) notes.push(`목록에서 빠진 접수중 ${unseen.length}건 보존`);

    const status = runtime.warnings.length ? 'WARNING' : 'SUCCESS';
    logRun_(
      status,
      result,
      runtime,
      (runtime.warnings.length ? runtime.warnings.join(' | ') : '정상 완료') +
        (notes.length ? ' · ' + notes.join(' · ') : '')
    );

    ss.toast(
      `수집 ${result.fetched} · 긴급 ${result.urgent} · 추천 ${result.recommended} · 상세 ${runtime.detailCount} · 앱 전송 대기 ${appState.checked.size}`,
      runtime.warnings.length ? '완료, 경고 있음' : '정상 완료',
      10
    );
  } catch (error) {
    runtime.warnings.push(error && error.message ? error.message : String(error));
    writeHealth_(runtime, { rows: [], totalRaw: 0 }, 0, 0);
    logRun_(
      'ERROR',
      result,
      runtime,
      error && error.stack ? error.stack : String(error)
    );
    throw error;
  } finally {
    if (lock.hasLock()) lock.releaseLock();
  }
}

/* =========================================================
 * 다중 소스 수집
 * ======================================================= */

function fetchAllSources_(config, runtime) {
  const contestsById = new Map();
  let totalRaw = 0;

  for (const source of RADAR3.SOURCES) {
    if (!withinRuntimeBudget_(runtime, config)) {
      runtime.warnings.push('실행시간 예산 도달로 다음 소스 수집을 중단했습니다.');
      break;
    }

    const sourceStat = {
      source: source.label,
      t: source.t,
      totalPage: 0,
      totalCount: 0,
      requestedPages: 0,
      receivedRows: 0,
      uniqueAdded: 0,
      status: '완료',
      message: ''
    };

    let page = 1;
    let sourceUniqueBefore = contestsById.size;

    while (page <= config.maxPagesPerSource) {
      if (!withinRuntimeBudget_(runtime, config)) {
        sourceStat.status = '부분수집';
        sourceStat.message = '실행시간 예산 도달';
        runtime.warnings.push(`${source.label}: 실행시간 예산으로 부분 수집`);
        break;
      }

      if (runtime.requestCount >= config.maxTotalRequests) {
        sourceStat.status = '부분수집';
        sourceStat.message = '전체 요청 상한 도달';
        runtime.warnings.push(`${source.label}: 전체 요청 상한 도달`);
        break;
      }

      const data = requestAllConPageWithRetry_(
        source.t, page, config.pageSize, config, runtime
      );

      validateApiResponse_(data, source, page);

      const rows = Array.isArray(data.rows) ? data.rows : [];
      sourceStat.totalPage = Number(data.totalPage || sourceStat.totalPage || 0);
      sourceStat.totalCount = Number(data.totalCount || sourceStat.totalCount || 0);
      sourceStat.requestedPages++;
      sourceStat.receivedRows += rows.length;
      totalRaw += rows.length;

      rows.forEach(row => {
        const id = String(row.cl_srl || '').trim();
        if (!id) return;

        if (contestsById.has(id)) {
          const existing = contestsById.get(id);
          existing._sourceTypes = unique_((existing._sourceTypes || []).concat(source.t));
          existing._sourceLabels = unique_((existing._sourceLabels || []).concat(source.label));
          existing._sourcePages = unique_((existing._sourcePages || []).concat(page));
          mergeMissingRawFields_(existing, row);
        } else {
          contestsById.set(id, Object.assign({}, row, {
            _sourceTypes: [source.t],
            _sourceLabels: [source.label],
            _sourcePages: [page]
          }));
        }
      });

      if (!rows.length) break;
      if (sourceStat.totalPage && page >= sourceStat.totalPage) break;

      page++;
      safeSleep_(config.listRequestDelayMs);
    }

    sourceStat.uniqueAdded = contestsById.size - sourceUniqueBefore;

    if (
      sourceStat.totalPage &&
      sourceStat.requestedPages < sourceStat.totalPage
    ) {
      sourceStat.status = '부분수집';
      sourceStat.message = sourceStat.message ||
        `전체 ${sourceStat.totalPage}페이지 중 ${sourceStat.requestedPages}페이지`;
      runtime.warnings.push(
        `${source.label}: 전체 ${sourceStat.totalPage}페이지 중 ${sourceStat.requestedPages}페이지만 수집`
      );
    }

    runtime.sourceStats.push(sourceStat);
  }

  const rows = Array.from(contestsById.values());
  healthCheckCollectionVolume_(rows.length, runtime, config);

  return { rows, totalRaw };
}

function requestAllConPageWithRetry_(type, page, pageSize, config, runtime) {
  let lastError = null;

  for (let attempt = 1; attempt <= config.maxRetries + 1; attempt++) {
    try {
      runtime.requestCount++;
      return requestAllConPage_(type, page, pageSize);
    } catch (error) {
      lastError = error;
      if (attempt > config.maxRetries) break;
      safeSleep_(config.retryBaseDelayMs * Math.pow(2, attempt - 1));
    }
  }

  throw new Error(
    `올콘 목록 요청 실패 t=${type}, page=${page}: ` +
    (lastError && lastError.message ? lastError.message : String(lastError))
  );
}

function requestAllConPage_(type, page, pageSize) {
  const payload = {
    t: String(type),
    page: String(page),
    sortname: 'cl_order',
    sortorder: 'asc',
    dataRows: String(pageSize)
  };

  const headers = {
    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/120 Safari/537.36',
    'Accept': 'application/json, text/javascript, */*; q=0.01',
    'X-Requested-With': 'XMLHttpRequest',
    'Referer': `https://www.all-con.co.kr/list/contest/${type}/1?sortname=cl_order&sortorder=asc`
  };

  const response = UrlFetchApp.fetch(RADAR3.API_URL, {
    method: 'post',
    payload,
    headers,
    followRedirects: true,
    muteHttpExceptions: true
  });

  const code = response.getResponseCode();
  const text = response.getContentText('UTF-8')
    .replace(/^﻿/, '')
    .trim();

  if (code < 200 || code >= 300) {
    throw new Error(`HTTP ${code}: ${text.slice(0, 180)}`);
  }

  try {
    return JSON.parse(text);
  } catch (error) {
    throw new Error(`JSON 파싱 실패: ${text.slice(0, 180)}`);
  }
}

function validateApiResponse_(data, source, page) {
  if (!data || !Array.isArray(data.rows)) {
    throw new Error(`${source.label} ${page}페이지 응답에 rows 배열이 없습니다.`);
  }

  if (data.rows.length) {
    const sample = data.rows[0];
    const required = ['cl_srl', 'cl_title'];
    const missing = required.filter(key => !(key in sample));
    if (missing.length) {
      throw new Error(
        `${source.label} API 구조 변경 가능성: ${missing.join(', ')} 필드 없음`
      );
    }
  }
}

function mergeMissingRawFields_(target, source) {
  [
    'cl_title', 'cl_host', 'cl_cate', 'cl_target', 'cl_start_date',
    'cl_end_date', 'cl_date', 'cl_status'
  ].forEach(key => {
    if (!target[key] && source[key]) target[key] = source[key];
  });
}

/* =========================================================
 * 선택적 상세 페이지 보강
 * ======================================================= */

function enrichSelectedDetails_(items, existing, config, runtime) {
  const candidates = items
    .filter(item => shouldEnrichDetail_(item, existing, config))
    .sort((a, b) =>
      detailPriority_(a, existing) - detailPriority_(b, existing) ||
      nullLast_(a.dday) - nullLast_(b.dday)
    )
    .slice(0, config.maxDetailRequestsPerRun);

  for (const item of candidates) {
    if (!withinRuntimeBudget_(runtime, config)) {
      runtime.warnings.push('상세 보강 중 실행시간 예산에 도달했습니다.');
      break;
    }
    if (runtime.requestCount >= config.maxTotalRequests) {
      runtime.warnings.push('상세 보강 중 전체 요청 상한에 도달했습니다.');
      break;
    }

    try {
      runtime.requestCount++;
      const detail = fetchContestDetailWithRetry_(
        item.id, config, runtime
      );
      Object.assign(item, detail, {
        detailChecked: '확인',
        detailCheckedAt: new Date(),
        enrichedThisRun: true
      });

      // 상세 대상이 더 정확하면 갱신 (판정은 buildCollections_에서 다시 계산)
      if (detail.detailTarget) item.target = detail.detailTarget;

      runtime.detailCount++;
      safeSleep_(config.detailRequestDelayMs);
    } catch (error) {
      item.detailChecked = '실패';
      item.detailError = error.message || String(error);
      runtime.warnings.push(`상세 ${item.id} 확인 실패`);
    }
  }

  return items;
}

function shouldEnrichDetail_(item, existing, config) {
  const old = existing.get(item.id);
  const urgent = item.dday !== null && item.dday >= 0 &&
    item.dday <= config.urgentMaxDday;

  // 최근에 확인한 항목은 다시 열지 않음 (긴급은 더 자주)
  const checkedAt = old ? toDate_(old.detailCheckedAt) : null;
  // 파서가 바뀌기 전에 읽은 상세는 다시 읽어야 함
  const staleParser = Boolean(checkedAt) && checkedAt.getTime() < (config.parserSince || 0);
  if (old && old.detailChecked === '확인' && checkedAt && !staleParser) {
    const ageDays = (Date.now() - checkedAt.getTime()) / 86400000;
    const limit = urgent ? config.urgentRecheckDays : config.recheckDays;
    if (ageDays < limit) return false;
  }

  // 분야·접수상태·D-Day 범위 밖이면 상세를 열어도 쓸 데가 없음
  if (item._base && !item._base.fieldStatusOk) return false;

  const isNew = !old;
  const nearDeadline = item.dday !== null && item.dday >= 0 &&
    item.dday <= config.detailDdayThreshold;
  const missingInfo = !item.target || item.target === '미확인' ||
    !item.endDate || item.hostGrade === '검토';
  const keywordHit = /(ai|인공지능|생성형|영상|사진|디자인|숏폼)/i.test(
    `${item.title} ${item.keywords}`
  );
  const neverParsedV31 = Boolean(old) && (!checkedAt || staleParser);

  return isNew || nearDeadline || missingInfo || keywordHit || neverParsedV31;
}

function detailPriority_(item, existing) {
  if (!existing.has(item.id)) return 0;
  if (item.dday !== null && item.dday <= 5) return 1;
  if (!item.target || item.target === '미확인') return 2;
  if (item.hostGrade === '검토') return 3;
  return 4;
}

function fetchContestDetailWithRetry_(id, config, runtime) {
  let lastError = null;

  for (let attempt = 1; attempt <= config.maxRetries + 1; attempt++) {
    try {
      const response = UrlFetchApp.fetch(RADAR3.VIEW_URL + id, {
        method: 'get',
        headers: {
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/120 Safari/537.36',
          'Accept-Language': 'ko-KR,ko;q=0.9'
        },
        followRedirects: true,
        muteHttpExceptions: true
      });

      const code = response.getResponseCode();
      if (code < 200 || code >= 300) {
        throw new Error(`상세 HTTP ${code}`);
      }

      return parseDetailHtml_(response.getContentText('UTF-8'));
    } catch (error) {
      lastError = error;
      if (attempt > config.maxRetries) break;
      safeSleep_(config.retryBaseDelayMs * Math.pow(2, attempt - 1));
    }
  }

  throw lastError || new Error('상세 페이지 요청 실패');
}

/* =========================================================
 * 앱 전송용 공고 원문 전체
 *  - 상세요약은 시트 부하 때문에 1,500자에서 자름 → 접수방법 · 심사기준이 뒤쪽이면 잘려 나감
 *  - 앱으로 넘길 때만 상세를 다시 읽어 최대 8,000자를 보냄. 시트에는 저장하지 않음
 *  - 6시간 캐시(같은 공고를 반복해서 열지 않음). 읽기에 실패하면 없는 채로(앱은 요약만 씀)
 * ======================================================= */

const FULLTEXT_MAX = 8000;
const FULLTEXT_CACHE_SECONDS = 6 * 60 * 60;
const FULLTEXT_FETCHES_PER_CALL = 3;
const FULLTEXT_BUDGET_MS = 8000;

function parseFullNotice_(html) {
  const compact = cleanText_(html).replace(/\s+/g, ' ').trim();
  const regions = splitDetailRegions_(compact);
  return {
    text: shorten_(regions.body, FULLTEXT_MAX),
    officialUrl: extractOfficialUrl_(html, regions.head)
  };
}

function readFullNoticeCache_(id) {
  try {
    const raw = CacheService.getScriptCache().get('FULL_' + id);
    return raw ? JSON.parse(raw) : null;
  } catch (error) {
    return null;
  }
}

function writeFullNoticeCache_(id, value) {
  try {
    CacheService.getScriptCache().put('FULL_' + id, JSON.stringify(value), FULLTEXT_CACHE_SECONDS);
  } catch (error) {
    // 캐시는 있으면 좋은 것 — 실패해도 진행
  }
}

// items 의 각 항목에 fullText(없으면 생략)를 붙임. 마감 가까운 순으로 이미 정렬돼 있다고 보고 앞에서부터 읽음
function attachFullText_(items, maxFetches) {
  const started = Date.now();
  const limit = maxFetches === undefined ? FULLTEXT_FETCHES_PER_CALL : maxFetches;
  let fetched = 0;

  items.forEach(item => {
    const cached = readFullNoticeCache_(item.id);
    if (cached) {
      item.fullText = cached.text;
      if (!item.officialUrl && cached.officialUrl) item.officialUrl = cached.officialUrl;
      return;
    }
    if (fetched >= limit || Date.now() - started > FULLTEXT_BUDGET_MS) return;

    if (fetched > 0) safeSleep_(650);
    fetched++;
    try {
      const response = UrlFetchApp.fetch(RADAR3.VIEW_URL + item.id, {
        method: 'get',
        headers: {
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/120 Safari/537.36',
          'Accept-Language': 'ko-KR,ko;q=0.9'
        },
        followRedirects: true,
        muteHttpExceptions: true
      });
      const code = response.getResponseCode();
      if (code < 200 || code >= 300) return;
      const parsed = parseFullNotice_(response.getContentText('UTF-8'));
      if (!parsed.text) return;
      writeFullNoticeCache_(item.id, parsed);
      item.fullText = parsed.text;
      if (!item.officialUrl && parsed.officialUrl) item.officialUrl = parsed.officialUrl;
    } catch (error) {
      // 이 항목만 건너뜀 — 앱은 요약으로 계속
    }
  });
  return items;
}

/* =========================================================
 * 상세 파서
 *  - 위쪽 정보표(head): '본 정보는 …' 안내 문구 앞
 *  - 본문(body): 안내 문구 뒤 첫 글머리표(○ 등)부터 '목록으로 공모전 배너' 앞까지
 *  - 사이트 하단 문구(약관 · 회사 정보)는 버림
 * ======================================================= */

const DETAIL_HEAD_LABELS = [
  '분야', '응모대상', '참가대상', '주최', '주관', '후원', '협찬',
  '접수기간', '접수일정', '심사일정', '발표', '시상내역', '시상규모',
  '1등 시상금', '접수처', '홈페이지', '첨부파일', '참가비'
];

const DETAIL_BULLETS = '○■□●◆◇▶▷◎◈▣';

function parseDetailHtml_(html) {
  const text = cleanText_(html);
  const compact = text.replace(/\s+/g, ' ').trim();
  const regions = splitDetailRegions_(compact);
  const head = regions.head;
  const body = regions.body;

  let detailTarget = extractLabelValue_(
    head, ['응모대상', '참가대상'], DETAIL_HEAD_LABELS, 200
  );
  if (!detailTarget) {
    detailTarget = extractSection_(body, [
      '지원자격', '응모자격', '참가자격', '참가대상', '응모대상', '공모대상'
    ], 200);
  }

  let benefit = cleanBenefit_(extractLabelValue_(
    head, ['시상내역', '시상규모', '1등 시상금'], DETAIL_HEAD_LABELS, 200
  ));
  if (!benefit) {
    benefit = cleanBenefit_(extractSection_(body, [
      '시상내역', '시상 내역', '시상규모', '시상', '상금', '혜택'
    ], 220));
  }

  return {
    detailTarget: detailTarget ? normalizeTargetText_(detailTarget) : '',
    benefit: shorten_(benefit, 220),
    aiInfo: classifyAiRule_(body),
    copyrightInfo: classifyCopyright_(body),
    detailSummary: shorten_(body, 1500),
    officialUrl: extractOfficialUrl_(html, head)
  };
}

function splitDetailRegions_(compact) {
  const text = String(compact || '');
  const disclaimer = text.indexOf('본 정보는');
  const from = disclaimer >= 0 ? disclaimer : 0;

  let end = text.length;
  [
    '목록으로 공모전 배너', '공모전 배너 단가안내',
    '서비스이용약관 책임의 한계', '목록으로'
  ].some(marker => {
    const index = text.indexOf(marker, from);
    if (index >= 0) {
      end = index;
      return true;
    }
    return false;
  });

  if (disclaimer < 0) {
    return { head: '', body: text.slice(0, end).trim(), found: false };
  }

  const head = text.slice(0, disclaimer).trim();
  const after = text.slice(disclaimer, end);
  const window = after.slice(0, 400);
  let start = window.search(new RegExp(`[${DETAIL_BULLETS}]`));
  if (start < 0) {
    const sentence = window.match(/^.*?(?:니다|바랍니다)\.\s*/);
    start = sentence ? sentence[0].length : 0;
  }

  let body = after.slice(start).trim();
  // 구조가 예상과 다르면(본문이 거의 없음) 위쪽까지 본문으로 사용
  if (body.length < 80 && head.length > body.length) body = head;

  return { head, body, found: true };
}

function extractLabelValue_(text, labels, stopLabels, maxLength) {
  const source = String(text || '');
  const limit = maxLength || 500;

  for (const label of labels) {
    let from = 0;
    for (let guard = 0; guard < 6; guard++) {
      const start = source.indexOf(label, from);
      if (start < 0) break;
      from = start + label.length;

      const after = source.slice(start + label.length);
      let end = Math.min(after.length, limit);

      stopLabels.forEach(stop => {
        if (stop === label) return;
        const index = after.indexOf(stop);
        if (index >= 0 && index < end) end = index;
      });

      const value = after.slice(0, end)
        .replace(/^[:：\s]+/, '')
        .trim();

      if (value) return value;
    }
  }
  return '';
}

function extractSection_(body, labels, maxLength) {
  const source = String(body || '');
  for (const label of labels) {
    const pattern = new RegExp(
      `(?:^|[${DETAIL_BULLETS}\\[(<]|\\d[.)]\\s*)\\s*` +
      escapeRegex_(label) +
      '\\s*[\\])>]?\\s*[:：-]?\\s*'
    );
    const match = pattern.exec(source);
    if (!match) continue;

    const rest = source.slice(match.index + match[0].length);
    const stop = rest.search(new RegExp(`[${DETAIL_BULLETS}]`));
    const value = (stop >= 0 ? rest.slice(0, stop) : rest)
      .slice(0, maxLength)
      .trim();
    if (value) return value;
  }
  return '';
}

// "총 상금 200만원 접수처 본 정보는" 같은 꼬리 제거
function cleanBenefit_(text) {
  let value = String(text == null ? '' : text);
  const cut = value.search(/\s*접수처(?:\s|$)|\s*본 정보는/);
  if (cut >= 0) value = value.slice(0, cut);
  return value.replace(/[\s,·|/-]+$/, '').trim();
}

// 이전 버전이 남긴 사이트 하단 문구 · 안내 문구 제거
function cleanDetailTail_(text) {
  let value = String(text == null ? '' : text);
  [
    '목록으로 공모전 배너', '공모전 배너 단가안내', '서비스이용약관 책임의 한계'
  ].forEach(marker => {
    const index = value.indexOf(marker);
    if (index >= 0) value = value.slice(0, index);
  });
  return value
    .replace(/\s*접수처\s*본 정보는\S*/g, '')
    .replace(/\s*\|\s*$/, '')
    .trim();
}

function findAiMentions_(text) {
  const source = String(text || '');
  const pattern = /생성형\s*AI|생성\s*AI|인공지능|챗\s*GPT|ChatGPT|미드저니|Midjourney|GPT|A\.?I/g;
  const found = [];
  let match;

  while ((match = pattern.exec(source))) {
    const start = match.index;
    const end = start + match[0].length;

    // 영문 단어 일부(EMAIL, OPENAI, AIoT …)는 제외
    if (/^(?:A\.?I|GPT)$/.test(match[0]) &&
      (/[A-Za-z]/.test(source.charAt(start - 1)) || /[A-Za-z]/.test(source.charAt(end)))) {
      continue;
    }

    // 해시태그 · 이메일 · 주소 안의 글자는 규정이 아님
    const tokenStart = source.lastIndexOf(' ', start) + 1;
    const tokenEndRaw = source.indexOf(' ', end);
    const token = source.slice(tokenStart, tokenEndRaw < 0 ? source.length : tokenEndRaw);
    if (/#|@|https?:|www\./i.test(token)) continue;

    found.push(start);
  }
  return found;
}

// 글머리표 · 문장 끝 · " - " 항목 경계로 한 조항을 잘라냄
function clauseAround_(text, index, maxSide) {
  const source = String(text || '');
  const side = maxSide || 140;
  const boundary = `[${DETAIL_BULLETS}※★☆]|\\s-\\s|\\s\\*\\s|(?:니다|함|음|요|다)\\.(?=\\s|$)|\\s\\d\\)\\s`;

  const lo = Math.max(0, index - side);
  const before = source.slice(lo, index);
  const startPattern = new RegExp(boundary, 'g');
  let start = lo;
  let match;
  while ((match = startPattern.exec(before))) {
    start = lo + match.index + match[0].length;
  }

  const hi = Math.min(source.length, index + side);
  const after = source.slice(index + 1, hi);
  const endMatch = new RegExp(boundary).exec(after);
  let end = hi;
  if (endMatch) {
    end = index + 1 + endMatch.index;
    if (/\.$/.test(endMatch[0])) end += endMatch[0].length;
  }

  return source.slice(start, end).trim();
}

function classifyAiRule_(text) {
  const source = String(text || '');
  const mentions = findAiMentions_(source);
  if (!mentions.length) return '';

  const clauses = unique_(
    mentions.map(index => clauseAround_(source, index, 140))
  ).filter(Boolean);
  if (!clauses.length) return '';

  const FORBID = /금지|불가|불허|사용할\s*수\s*없|활용할\s*수\s*없|(?:응모|출품|접수|제출)할\s*수\s*없|허용하지\s*않|허용되지\s*않|인정하지\s*않|인정되지\s*않|제한(?!\s*(?:없|이\s*없))|배제|(?:사용|활용|이용|제작)\s*(?:시|한\s*경우|할\s*경우)\s*(?:심사\s*(?:에서\s*)?)?(?:제외|실격|탈락|불이익|수상\s*취소|무효)/;
  const REQUIRE = /(?:활용|사용|이용)\s*필수|필수\s*(?:활용|사용)|반드시\s*(?:활용|사용)|(?:AI|인공지능)[^.]{0,20}(?:을|를)?\s*(?:활용|사용|이용)(?:하여|해서|해|한)[^.]{0,70}(?:제작|창작|만든|만들|생성)/;
  const DISCLOSE = /표기|명시|기재|밝혀|밝힐|고지|출처|워터마크|사용\s*여부|활용\s*여부|증빙|서비스명|(?:툴|도구|프로그램)\s*명|사용\s*(?:내역|도구)/;
  // 'AI 활용 작품은 … 제출', 'AI를 활용한 작품부터 AI 없이 …' 처럼 쓸 경우를 말하는 문장은 필수가 아님
  const OPTIONAL = /(?:활용|사용|이용)(?:한|하는|된|할)?\s*(?:작품|경우|때|시)(?:은|는|에는|의|부터|도)?(?=[\s,])|(?:AI|인공지능)\s*없이|(?:AI|인공지능)[^.]{0,30}(?:도|모두)\s*(?:가능|OK|무방|허용)|있다면|선택\s*(?:사항|가능)|부문\s*[:：]/;
  const ALLOW = /허용|가능(?!성)|무관|관계\s*없|상관\s*없|제한\s*(?:없|이\s*없)|자유|OK|무방/;
  const TOPIC = /주제|부문|시대|트렌드|윤리|교육|정책|산업|기술|아이디어|활용\s*방안|서비스|에이전트|접목|창업|제품/;

  const pick = pattern => clauses.find(clause => pattern.test(clause));

  let label;
  let clause = pick(FORBID);
  if (clause) {
    label = '금지';
  } else {
    const required = clauses.find(item => REQUIRE.test(item) && !OPTIONAL.test(item));
    const disclose = pick(DISCLOSE);
    const allowed = pick(ALLOW);
    const topic = pick(TOPIC);
    const optional = pick(OPTIONAL);
    const optionalMaking = clauses.find(item => OPTIONAL.test(item) && /제작|작품|창작|출품/.test(item));
    if (required) {
      label = disclose ? '필수·표기' : '필수';
      clause = required;
    } else if (disclose) {
      label = '허용·표기';
      clause = disclose;
    } else if (allowed) {
      label = '허용';
      clause = allowed;
    } else if (optionalMaking) {
      label = '허용';
      clause = optionalMaking;
    } else if (topic) {
      label = 'AI 주제';
      clause = topic;
    } else if (optional) {
      label = '허용';
      clause = optional;
    } else {
      label = '언급';
      clause = clauses[0];
    }
  }

  return `[${label}] ${shorten_(clause, 170)}`;
}

function classifyCopyright_(text) {
  const source = String(text || '');
  const pattern = /저작권|저작재산권|저작인격권|2차\s*적?\s*(?:저작물|활용|이용|사용|가공)|이차적|초상권|사용권|소유권|귀속|(?:작품|응모작|출품작|수상작|저작물|콘텐츠|결과물)(?:은|는|이|가|을|를)\s[^.○※]{0,50}(?:활용|이용|사용)(?:될|할|하는)|홍보\s*(?:목적|용도|자료)/g;
  const positions = [];
  let match;
  while ((match = pattern.exec(source))) positions.push(match.index);
  if (!positions.length) return '';

  const clauses = unique_(
    positions.map(index => clauseAround_(source, index, 160))
  ).filter(Boolean);
  if (!clauses.length) return '';

  const tests = [
    ['주최 귀속', /(?:주최|주관|기관|공사|공단|재단|위원회|센터|사무국)[^.○※]{0,20}(?:에|에게|으로)?\s*(?:귀속|양도|이전)|(?:저작권|저작재산권|소유권|권리|권한)[^.○※]{0,40}(?:주최|주관)[^.○※]{0,20}(?:귀속|양도|이전|있)/],
    ['응모자 귀속', /(?:저작권|저작재산권|저작인격권)[^.○※]{0,25}(?:응모자|출품자|참가자|창작자|제작자|작가|수상자)[^.○※]{0,15}(?:귀속|있|보유)/],
    ['2차 활용', /2차|이차적|(?:홍보|편집|수정|가공|게시|배포|전시|방송)[^.○※]{0,25}(?:활용|이용|사용)|(?:작품|응모작|출품작|수상작|저작물|콘텐츠|결과물)(?:은|는|이|가|을|를)\s[^.○※]{0,50}(?:활용|이용|사용)(?:될|할)\s*수\s*있/],
    ['초상권', /초상권/],
    ['침해 책임', /(?:침해|위반|도용|표절)[^.○※]{0,40}(?:책임|제외|취소|실격|무효|환수)/]
  ];

  const labels = [];
  const picked = [];
  tests.forEach(([label, test]) => {
    const clause = clauses.find(item => test.test(item));
    if (!clause) return;
    labels.push(label);
    if (picked.indexOf(clause) < 0) picked.push(clause);
  });

  if (!labels.length) {
    labels.push('언급');
    picked.push(clauses[0]);
  }

  return `[${labels.join('·')}] ${shorten_(picked.slice(0, 2).join(' / '), 220)}`;
}

// 정보표의 '접수처' · '홈페이지' 칸 링크 (추정)
function extractOfficialUrl_(html, headText) {
  const raw = String(html || '');
  const disclaimer = raw.indexOf('본 정보는');

  // 올콘 상세: 정보표 아래 [접수처] 버튼 = <a href="…" title="접수처로 이동" class="cl_web">
  const anchorPattern = /<a\b[^>]*>/gi;
  let anchor;
  while ((anchor = anchorPattern.exec(raw))) {
    const tag = anchor[0];
    if (!/class\s*=\s*["'][^"']*\bcl_web\b|title\s*=\s*["'][^"']*(?:접수처|홈페이지)/i.test(tag)) continue;
    const href = tag.match(/href\s*=\s*["']([^"']+)["']/i);
    if (!href) continue;
    const url = cleanOfficialUrl_(decodeEntities_(href[1]).trim());
    if (isOfficialUrlCandidate_(url)) return url;
  }

  for (const label of ['접수처', '홈페이지', '접수 페이지']) {
    let from = 0;
    for (let guard = 0; guard < 5; guard++) {
      const at = raw.indexOf(label, from);
      if (at < 0) break;
      from = at + label.length;
      if (disclaimer >= 0 && at > disclaimer) break;

      const limit = disclaimer > at
        ? Math.min(disclaimer, at + 3000)
        : at + 1500;
      const windowHtml = raw.slice(at, limit);
      const hrefPattern = /href\s*=\s*["']([^"']+)["']/gi;
      let match;
      while ((match = hrefPattern.exec(windowHtml))) {
        const url = decodeEntities_(match[1]).trim();
        if (isOfficialUrlCandidate_(url)) return url;
      }
    }
  }

  const inText = String(headText || '').match(/https?:\/\/[^\s"'<>]+/);
  return inText && isOfficialUrlCandidate_(inText[0]) ? inText[0] : '';
}

// 올콘이 붙인 추적용 utm_ 값만 뺌
function cleanOfficialUrl_(url) {
  const parts = String(url || '').split('#');
  const q = parts[0].indexOf('?');
  if (q < 0) return String(url || '');
  const base = parts[0].slice(0, q);
  const kept = parts[0].slice(q + 1).split('&').filter(pair => pair && !/^utm_/i.test(pair));
  return base + (kept.length ? '?' + kept.join('&') : '') + (parts.length > 1 ? '#' + parts.slice(1).join('#') : '');
}

function isOfficialUrlCandidate_(url) {
  return /^https?:\/\//i.test(url) &&
    !/all-con\.co\.kr|sharer|twitter\.com\/intent|x\.com\/intent|story\.kakao|kakaolink|band\.us\/plugin|javascript:/i.test(url);
}

/* =========================================================
 * 정규화
 * ======================================================= */

function normalizeContest_(row, config, now) {
  const id = String(row.cl_srl || '').trim();
  if (!id) return null;

  const title = extractTitle_(row.cl_title || '');
  if (!title) return null;

  const host = cleanText_(row.cl_host || '') || '미확인';
  const rawCategory = cleanText_(row.cl_cate || '');
  const rawTarget = cleanText_(row.cl_target || '');
  const rawStatus = cleanText_(row.cl_status || '');

  const field = classifyField_(rawCategory + ' ' + title, config.fields);
  const target = extractTarget_(rawTarget, rawCategory);

  const dates = extractDates_(row);
  let dday = dates.end
    ? dateDiffDays_(dateOnly_(now), dates.end)
    : parseDdayFromStatus_(rawStatus);

  if (!dates.end && dday !== null) {
    dates.end = addDays_(dateOnly_(now), dday);
  }

  const statusResult = evaluateStatus_(rawStatus, dday, config);
  const deadline = scoreDeadline_(dday, config);
  const hostTrust = classifyHostTrust_(host, config.hostPatterns);
  const keywordMatches = matchKeywords_(
    title + ' ' + rawCategory,
    config.keywords
  );

  const reasons = [];
  let fieldStatusOk = true;

  if (!field) {
    fieldStatusOk = false;
    reasons.push('우선 활동분야 아님');
  }
  if (!statusResult.allowed) {
    fieldStatusOk = false;
    reasons.push(statusResult.reason);
  }
  if (dday !== null && dday < 0) {
    fieldStatusOk = false;
    reasons.push('마감');
  }
  if (dday !== null && dday > config.maxDday) {
    fieldStatusOk = false;
    reasons.push(`최대 D-Day ${config.maxDday}일 초과`);
  }

  const item = {
    id,
    title,
    host,
    hostGrade: hostTrust.grade,
    hostReason: hostTrust.reason,
    hostScore: hostTrust.score,
    target: target || '미확인',
    startDate: dates.start,
    endDate: dates.end,
    dday,
    status: statusResult.display,
    field: field ? field.name : '기타',
    fieldRank: field ? field.rank : 99,
    keywords: keywordMatches.map(match => match.word).join(', '),
    band: deadline.band,
    url: RADAR3.VIEW_URL + id,
    rawCategory,
    rawStatus,
    sourceLabels: unique_(row._sourceLabels || []).join(', '),
    sourceTypes: unique_(row._sourceTypes || []).join(','),
    sourcePages: unique_(row._sourcePages || []).join(','),
    benefit: '',
    aiInfo: '',
    copyrightInfo: '',
    detailSummary: '',
    officialUrl: '',
    detailChecked: '미확인',
    detailCheckedAt: '',
    enrichedThisRun: false,
    _base: {
      fieldScore: field ? field.score : 0,
      keywordScore: keywordMatches.reduce((sum, match) => sum + match.score, 0),
      deadlineScore: deadline.score,
      fieldStatusOk,
      reasons
    }
  };

  applyEligibility_(item, config);
  return item;
}

// 응모대상이 바뀌면(상세 확인 등) 점수 · 추천 · 검토 판정을 다시 계산
function applyEligibility_(item, config) {
  const base = item._base;
  if (!base) return item;

  const targetText = item.target === '미확인' ? '' : item.target;
  const targetResult = evaluateTarget_(targetText, config);
  const inRange = item.dday !== null && item.dday >= 1 &&
    item.dday <= config.maxDday;

  item.targetAllowed = targetResult.allowed;
  item.targetReview = targetResult.review;
  item.score =
    base.fieldScore + base.keywordScore + base.deadlineScore +
    (Number(item.hostScore) || 0) + (targetResult.allowed ? 25 : 0);
  item.today = base.fieldStatusOk && targetResult.allowed && item.dday === 0;
  item.baseEligible = base.fieldStatusOk && targetResult.allowed && inRange;
  item.reviewCandidate = base.fieldStatusOk && inRange && (
    (targetResult.review && config.reviewUnknownTarget) ||
    item.hostGrade === '검토'
  );

  const reasons = base.reasons.slice();
  if (!targetResult.allowed) reasons.push(targetResult.reason);
  if (item.hostGrade === '검토') reasons.push('주최 신뢰도 확인 필요');
  item.reason = reasons.join(' / ');
  return item;
}

// 이번 실행에서 상세를 열지 않은 항목은 이전 상세 값을 이어받음
function carryOverDetails_(items, existing) {
  items.forEach(item => {
    const old = existing.get(item.id);
    if (!old) return;

    if (!item.officialUrl && old.officialUrl) {
      item.officialUrl = String(old.officialUrl);
    }
    if (item.enrichedThisRun) return;

    item.benefit = cleanBenefit_(old.benefit);
    item.aiInfo = cleanDetailTail_(old.aiInfo);
    item.copyrightInfo = cleanDetailTail_(old.copyrightInfo);
    item.detailSummary = cleanDetailTail_(old.detailSummary);

    const oldChecked = String(old.detailChecked || '');
    if (oldChecked && !(item.detailChecked === '실패' && oldChecked !== '확인')) {
      item.detailChecked = oldChecked;
    }
    item.detailCheckedAt = toDate_(old.detailCheckedAt) || '';

    const oldTarget = String(old.target || '').trim();
    if (oldChecked === '확인' && oldTarget && oldTarget !== '미확인') {
      item.target = oldTarget;
    }
  });
}

// 이번 목록에 없지만 아직 접수중일 수 있는 항목은 일정 기간 전체 수집에 남김
function collectUnseen_(existing, seenIds, config, now) {
  if (!config.keepUnseenDays) return [];

  const today = dateOnly_(now);
  const limitMs = config.keepUnseenDays * 86400000;
  const result = [];

  existing.forEach((old, id) => {
    if (seenIds.has(id)) return;

    const end = toDate_(old.endDate);
    if (end && dateOnly_(end) < today) return;

    const last = toDate_(old.lastSeen);
    if (!last || now.getTime() - last.getTime() > limitMs) return;

    const field = config.fields.find(item => item.name === old.field) || {};
    result.push(Object.assign({}, old, {
      id,
      dday: end ? dateDiffDays_(today, end) : null,
      endDate: end || '',
      classification: '미수집',
      isNew: '',
      fieldRank: field.rank || 99,
      score: Number(old.score) || 0,
      reason: `수집 목록에 없음 (마지막 확인 ${Utilities.formatDate(last, RADAR3.TZ, 'MM-dd')})`,
      firstSeen: toDate_(old.firstSeen) || old.firstSeen || '',
      lastSeen: last,
      detailCheckedAt: toDate_(old.detailCheckedAt) || '',
      unseen: true
    }));
  });

  return result;
}

/* =========================================================
 * 분류 및 변경감지
 * ======================================================= */

function buildCollections_(normalized, existing, now, isFirstRun, config) {
  const all = [];
  const urgent = [];
  const recommended = [];
  const today = [];
  const review = [];
  const byField = {
    '사진·영상': [],
    '아이디어·창업·마케팅·네이밍': [],
    '디자인·그림·웹툰': [],
    '문학·학술': []
  };

  normalized.forEach(item => {
    const old = existing.get(item.id);
    const record = Object.assign({}, item, {
      firstSeen: old && old.firstSeen ? old.firstSeen : now,
      lastSeen: now,
      memo: old ? old.memo : '',
      isNew: old ? '' : ((!isFirstRun || config.notifyFirstRun) ? 'NEW' : '')
    });

    // 상세 대상 반영 · 이어받기 뒤 최종 판정 재계산
    applyEligibility_(record, config);

    if (record.today && record.targetAllowed) {
      record.classification = '오늘마감';
      today.push(record);
    } else if (
      record.baseEligible &&
      record.targetAllowed
    ) {
      if (record.dday >= 1 && record.dday <= config.urgentMaxDday) {
        urgent.push(record);
      }

      if (hostGradeAllowed_(record.hostGrade, config.minimumHostGrade)) {
        record.classification = '추천';
        recommended.push(record);
      } else {
        record.classification = '검토';
      }

      if (byField[record.field]) byField[record.field].push(record);
    } else if (
      record.reviewCandidate &&
      config.includeReview
    ) {
      record.classification = '검토';
      review.push(record);
    } else {
      record.classification = '제외';
    }

    if (
      record.baseEligible &&
      record.targetAllowed &&
      record.hostGrade === '검토' &&
      config.includeReview &&
      !review.some(x => x.id === record.id)
    ) {
      review.push(record);
    }

    record.dataHash = makeDataHash_(record);
    all.push(record);
  });

  urgent.sort(sortByDeadline_);
  today.sort(sortByFieldThenScore_);
  review.sort(sortByDeadline_);
  recommended.sort(sortRecommended_);
  Object.values(byField).forEach(items => items.sort(sortByDeadline_));
  all.sort(masterSort_);

  return { all, urgent, recommended, today, review, byField };
}

function masterSort_(a, b) {
  return (
    nullLast_(a.dday) - nullLast_(b.dday) ||
    (a.fieldRank || 99) - (b.fieldRank || 99) ||
    (Number(b.score) || 0) - (Number(a.score) || 0)
  );
}

function detectChanges_(items, existing) {
  const changes = [];
  const now = new Date();
  const naturalStatus = ['접수중', '마감임박', '오늘마감'];

  items.forEach(item => {
    const old = existing.get(item.id);
    if (!old || !old.dataHash || old.dataHash === item.dataHash) return;

    const pairs = [
      ['제목', old.title, item.title],
      ['주최', old.host, item.host],
      ['응모대상', old.target, item.target],
      ['접수마감', formatDateForCompare_(old.endDate), formatDateForCompare_(item.endDate)],
      ['진행상황', old.status, item.status]
    ];

    // 상세 값은 이번에 실제로 다시 읽은 경우만 비교 (형식이 바뀐 옛 값은 건너뜀)
    if (item.enrichedThisRun) {
      const oldBenefit = cleanBenefit_(old.benefit);
      if (oldBenefit) pairs.push(['상금·혜택', oldBenefit, item.benefit]);
      if (/^\[/.test(String(old.aiInfo || ''))) {
        pairs.push(['AI 조건', old.aiInfo, item.aiInfo]);
      }
    }

    pairs.forEach(([field, before, after]) => {
      const beforeText = String(before == null ? '' : before).trim();
      const afterText = String(after == null ? '' : after).trim();
      if (beforeText === afterText) return;
      if (
        field === '진행상황' &&
        naturalStatus.indexOf(beforeText) >= 0 &&
        naturalStatus.indexOf(afterText) >= 0
      ) return;
      if (field === '응모대상' && (!beforeText || beforeText === '미확인')) return;

      changes.push({
        detectedAt: now,
        id: item.id,
        title: item.title,
        field,
        before: beforeText,
        after: afterText,
        url: item.url
      });
    });
  });

  return changes;
}

function makeDataHash_(item) {
  const raw = [
    item.title, item.host, item.target,
    formatDateForCompare_(item.endDate), item.status,
    item.benefit, item.aiInfo, item.copyrightInfo
  ].join('||');

  const digest = Utilities.computeDigest(
    Utilities.DigestAlgorithm.SHA_256,
    raw,
    Utilities.Charset.UTF_8
  );

  return digest.map(byte => {
    const value = byte < 0 ? byte + 256 : byte;
    return ('0' + value.toString(16)).slice(-2);
  }).join('');
}

/* =========================================================
 * 건강도 및 과부하 제어
 * ======================================================= */

function withinRuntimeBudget_(runtime, config) {
  return Date.now() - runtime.started < config.maxRuntimeMs;
}

function healthCheckCollectionVolume_(currentCount, runtime, config) {
  const props = PropertiesService.getDocumentProperties();
  const previous = Number(props.getProperty('LAST_COLLECTION_COUNT') || 0);

  if (
    previous >= config.minimumHealthyCollectionCount &&
    currentCount < previous * config.volumeDropWarningRatio
  ) {
    runtime.warnings.push(
      `수집량 급감: 이전 ${previous}건 → 현재 ${currentCount}건`
    );
  }

  if (currentCount < config.minimumHealthyCollectionCount) {
    runtime.warnings.push(
      `수집 건수가 최소 건강 기준 ${config.minimumHealthyCollectionCount}건보다 적습니다.`
    );
  }

  props.setProperty('LAST_COLLECTION_COUNT', String(currentCount));
}

function safeSleep_(milliseconds) {
  if (milliseconds > 0) Utilities.sleep(milliseconds);
}

function checkTimeZone_(runtime) {
  try {
    const zone = Session.getScriptTimeZone();
    if (zone !== RADAR3.TZ) {
      runtime.warnings.push(
        `스크립트 시간대가 ${zone}입니다. 프로젝트 설정에서 ${RADAR3.TZ}로 바꿔 주세요(D-Day 계산 기준).`
      );
    }
  } catch (error) {}
}

/* =========================================================
 * 출력
 * ======================================================= */

function writeListSheet_(sheetName, items, appState) {
  const sheet = ss_().getSheetByName(sheetName);
  const width = RADAR3.LIST_HEADERS.length;
  clearDataRows_(sheet, width);
  sheet.getRange(2, LIST_COL.APP, sheet.getMaxRows() - 1, 1).clearDataValidations();
  if (!items.length) return;

  const rows = items.map(item => [
    formatDday_(item.dday),
    item.status,
    item.field,
    item.title,
    item.host,
    item.hostGrade,
    item.target,
    item.endDate || '',
    '',
    item.benefit || '',
    item.aiInfo || '',
    item.keywords,
    item.score,
    item.isNew,
    item.sourceLabels,
    item.detailChecked,
    item.firstSeen,
    item.lastSeen,
    item.memo || '',
    item.id,
    appState.checked.has(item.id)
  ]);

  sheet.getRange(2, 1, rows.length, width).setValues(rows);

  const formulas = items.map(item => [
    `=HYPERLINK("${escapeFormulaString_(item.url)}","열기")`
  ]);
  sheet.getRange(2, 9, formulas.length, 1).setFormulas(formulas);

  sheet.getRange(2, LIST_COL.APP, rows.length, 1)
    .setDataValidation(checkboxRule_());

  applyListFormatting_(sheet, items, appState);
}

function writeMaster_(items, appState) {
  const sheet = ss_().getSheetByName(RADAR3.SHEETS.MASTER);
  const width = RADAR3.MASTER_HEADERS.length;
  clearDataRows_(sheet, width);
  sheet.getRange(2, MASTER_COL.APP, sheet.getMaxRows() - 1, 1).clearDataValidations();
  if (!items.length) return;

  const rows = items.map(item => masterRow_(item, appState));
  sheet.getRange(2, 1, rows.length, width).setValues(rows);

  const appRange = sheet.getRange(2, MASTER_COL.APP, rows.length, 1);
  appRange.setDataValidation(checkboxRule_());
  appRange.setBackgrounds(items.map(item => [
    appState.inApp.has(item.id) ? RADAR3.APP.IN_APP_COLOR : '#FFFFFF'
  ]));
}

function masterRow_(item, appState) {
  const values = {
    'D-Day': formatDday_(item.dday),
    '분류결과': item.classification || '제외',
    '진행상황': item.status,
    '활동분야': item.field,
    '제목': item.title,
    '주최': item.host,
    '주최등급': item.hostGrade,
    '응모대상': item.target,
    '접수마감': item.endDate || '',
    '상금·혜택': item.benefit || '',
    'AI 조건': item.aiInfo || '',
    '저작권 주의': item.copyrightInfo || '',
    '제외·검토사유': item.reason || '',
    '주요키워드': item.keywords || '',
    '추천점수': Number(item.score) || 0,
    '신규': item.isNew || '',
    '발견소스': item.sourceLabels || '',
    '상세확인': item.detailChecked || '',
    '최초발견': item.firstSeen || '',
    '최종확인': item.lastSeen || '',
    '원문링크': item.url || (RADAR3.VIEW_URL + item.id),
    '원본카테고리': item.rawCategory || '',
    '원본상태': item.rawStatus || '',
    '주최판단근거': item.hostReason || '',
    '상세요약': item.detailSummary || '',
    '메모': item.memo || '',
    '데이터해시': item.dataHash || '',
    '올콘ID': item.id,
    '상세확인시각': item.detailCheckedAt || '',
    '공식링크': item.officialUrl || '',
    '앱으로': appState.checked.has(item.id),
    '메모 기준값': item.memo || ''
  };
  return RADAR3.MASTER_HEADERS.map(header =>
    values[header] === undefined || values[header] === null ? '' : values[header]
  );
}

function writeHealth_(runtime, fetchResult, normalizedCount, changeCount) {
  const sheet = ss_().getSheetByName(RADAR3.SHEETS.HEALTH);
  if (!sheet) return;
  const now = new Date();

  sheet.getRange('B2').setValue(now);
  sheet.getRange('B3').setValue(runtime.requestCount || 0);
  sheet.getRange('B4').setValue(runtime.detailCount || 0);
  sheet.getRange('B5').setValue(normalizedCount || 0);
  sheet.getRange('B6').setValue(changeCount || 0);
  sheet.getRange('B7').setValue(
    Number(((Date.now() - runtime.started) / 1000).toFixed(2))
  );
  sheet.getRange('B8').setValue(
    runtime.warnings.length ? '경고' : '정상'
  );
  sheet.getRange('B9').setValue(runtime.warnings.join(' | '));

  sheet.getRange('A12:H100').clearContent();

  const sourceRows = (runtime.sourceStats || []).map(stat => [
    stat.source,
    stat.t,
    stat.totalPage,
    stat.requestedPages,
    stat.totalCount,
    stat.receivedRows,
    stat.status,
    stat.message
  ]);

  if (sourceRows.length) {
    sheet.getRange(12, 1, sourceRows.length, 8).setValues(sourceRows);
  }
}

function appendChanges_(changes) {
  if (!changes.length) return;

  const sheet = ss_().getSheetByName(RADAR3.SHEETS.CHANGES);
  const rows = changes.map(change => [
    change.detectedAt,
    change.id,
    change.title,
    change.field,
    change.before,
    change.after,
    change.url
  ]);

  sheet.getRange(
    sheet.getLastRow() + 1,
    1,
    rows.length,
    rows[0].length
  ).setValues(rows);
}

function refreshDashboard_(collections, runtime, changeCount, appState) {
  const sheet = ss_().getSheetByName(RADAR3.SHEETS.DASHBOARD);

  sheet.getRange('A6').setValue(collections.urgent.length);
  sheet.getRange('D6').setValue(collections.recommended.length);
  sheet.getRange('G6').setValue(collections.today.length);
  sheet.getRange('J6').setValue(collections.review.length);
  sheet.getRange('M6').setValue(
    collections.recommended.filter(item => item.isNew === 'NEW').length
  );

  sheet.getRange('A11:C20').clearContent();
  const fieldRows = [
    ['사진·영상',
      collections.recommended.filter(x => x.field === '사진·영상').length,
      (collections.byField['사진·영상'] || []).length],
    ['아이디어·창업·마케팅·네이밍',
      collections.recommended.filter(x => x.field === '아이디어·창업·마케팅·네이밍').length,
      (collections.byField['아이디어·창업·마케팅·네이밍'] || []).length],
    ['디자인·그림·웹툰',
      collections.recommended.filter(x => x.field === '디자인·그림·웹툰').length,
      (collections.byField['디자인·그림·웹툰'] || []).length],
    ['문학·학술',
      collections.recommended.filter(x => x.field === '문학·학술').length,
      (collections.byField['문학·학술'] || []).length]
  ];
  sheet.getRange(11, 1, fieldRows.length, 3).setValues(fieldRows);

  sheet.getRange('E11:F20').clearContent();
  const sourceRows = (runtime.sourceStats || []).map(stat => [
    stat.source,
    `${stat.requestedPages}/${stat.totalPage || '?'} 페이지`
  ]);
  if (sourceRows.length) {
    sheet.getRange(11, 5, sourceRows.length, 2).setValues(sourceRows);
  }

  sheet.getRange('H11:P20').breakApart();
  sheet.getRange('H11:P20').clearContent();

  const preview = collections.urgent.slice(0, 9);
  if (preview.length) {
    const values = preview.map(item => [
      formatDday_(item.dday),
      item.field,
      item.title, '', '', item.host, '',
      item.endDate || '',
      ''
    ]);
    sheet.getRange(11, 8, values.length, 9).setValues(values);

    for (let i = 0; i < values.length; i++) {
      sheet.getRange(11 + i, 10, 1, 4).merge();
      sheet.getRange(11 + i, 14, 1, 2).merge();
      sheet.getRange(11 + i, 16).setFormula(
        `=HYPERLINK("${escapeFormulaString_(preview[i].url)}","열기")`
      );
    }
  } else {
    sheet.getRange('H11').setValue('조건에 맞는 D-1~D-5 공모전이 없습니다.');
  }

  sheet.getRange('A23').setValue(
    Utilities.formatDate(new Date(), RADAR3.TZ, 'yyyy-MM-dd HH:mm:ss') +
    ` | 요청 ${runtime.requestCount}회 · 상세 ${runtime.detailCount}회 · 변경 ${changeCount}건` +
    ` · 앱 전송 대기 ${appState ? appState.checked.size : 0}건` +
    (runtime.warnings.length ? ` · 경고 ${runtime.warnings.length}건` : '')
  );
}

/* =========================================================
 * 시트 구조
 * ======================================================= */

function ensureV3Structure_() {
  const ss = ss_();
  ss.setSpreadsheetTimeZone(RADAR3.TZ);

  ensureSettingsSheet_();
  setupDashboard_(getOrCreateSheet_(RADAR3.SHEETS.DASHBOARD));

  [
    [RADAR3.SHEETS.RECOMMENDED, '#2F5D8A'],
    [RADAR3.SHEETS.REVIEW, '#7A6B4E']
  ].forEach(([name, color]) => {
    setupListSheet_(getOrCreateSheet_(name), color);
  });

  // 아직 정리 전인 예전 목록 탭은 있는 그대로 둠(새로 만들지 않음). '탭 정리' 메뉴가 지움
  setupQueueSheet_(getOrCreateSheet_(RADAR3.SHEETS.QUEUE));
  setupMasterSheet_(getOrCreateSheet_(RADAR3.SHEETS.MASTER));
  setupHealthSheet_(getOrCreateSheet_(RADAR3.SHEETS.HEALTH));
  setupChangesSheet_(getOrCreateSheet_(RADAR3.SHEETS.CHANGES));
  setupLogSheet_(getOrCreateSheet_(RADAR3.SHEETS.LOGS));
  orderSheets_();

  PropertiesService.getDocumentProperties()
    .setProperty('CONTEST_RADAR_SCHEMA', RADAR3.VERSION);
}

function getOrCreateSheet_(name, spreadsheet) {
  const ss = spreadsheet || ss_();
  return ss.getSheetByName(name) || ss.insertSheet(name);
}

function setupListSheet_(sheet, tabColor) {
  const width = RADAR3.LIST_HEADERS.length;
  ensureGridSize_(sheet, 2500, width);

  sheet.getRange(1, 1, 1, width)
    .setValues([RADAR3.LIST_HEADERS])
    .setBackground('#2F5D8A')
    .setFontColor('#FFFFFF')
    .setFontWeight('bold')
    .setHorizontalAlignment('center')
    .setVerticalAlignment('middle')
    .setWrap(true);
  clearStaleHeaders_(sheet, width, RADAR3.LIST_HEADERS);

  sheet.setFrozenRows(1);
  sheet.setTabColor(tabColor);
  sheet.setRowHeight(1, 34);

  const widths = [
    72, 100, 190, 420, 220, 95, 185, 105, 65, 190,
    190, 180, 80, 70, 120, 90, 125, 125, 220, 90, 64
  ];
  widths.forEach((columnWidth, index) => sheet.setColumnWidth(index + 1, columnWidth));

  sheet.getRange('H2:H2500').setNumberFormat('yyyy-mm-dd');
  sheet.getRange('M2:M2500').setNumberFormat('0');
  sheet.getRange('Q2:R2500').setNumberFormat('yyyy-mm-dd hh:mm');
  sheet.getRange(2, 1, 2499, width).setWrap(true).setVerticalAlignment('middle');
  sheet.getRange(2, LIST_COL.APP, 2499, 1).setHorizontalAlignment('center');

  sheet.setColumnGroupControlPosition(
    SpreadsheetApp.GroupControlTogglePosition.AFTER
  );
  sheet.getRange(1, 1, sheet.getMaxRows(), sheet.getMaxColumns())
    .shiftColumnGroupDepth(-8);

  // J:T는 상세·기술 정보. U(앱으로)는 접어도 보이도록 묶음 밖에 둠
  sheet.getRange(1, 10, sheet.getMaxRows(), 11)
    .shiftColumnGroupDepth(1);

  try {
    const group = sheet.getColumnGroup(10, 1);
    if (group) group.collapse();
  } catch (error) {}
}

// 이전 버전이 남긴 같은 이름의 머리글(예: 추천 탭 U1 '올콘ID')만 지움
function clearStaleHeaders_(sheet, width, headers) {
  const maxColumns = sheet.getMaxColumns();
  if (maxColumns <= width) return;
  const extra = sheet.getRange(1, width + 1, 1, maxColumns - width);
  const values = extra.getValues()[0];
  values.forEach((value, index) => {
    if (headers.indexOf(String(value).trim()) >= 0) {
      sheet.getRange(1, width + 1 + index).clearContent();
    }
  });
}

function setupMasterSheet_(sheet) {
  const width = RADAR3.MASTER_HEADERS.length;
  ensureGridSize_(sheet, 5000, width);

  sheet.getRange(1, 1, 1, width)
    .setValues([RADAR3.MASTER_HEADERS])
    .setBackground('#34495E')
    .setFontColor('#FFFFFF')
    .setFontWeight('bold')
    .setHorizontalAlignment('center')
    .setWrap(true);
  clearStaleHeaders_(sheet, width, RADAR3.MASTER_HEADERS);

  sheet.setFrozenRows(1);
  sheet.setTabColor('#566573');
  sheet.getRange('I2:I5000').setNumberFormat('yyyy-mm-dd');
  sheet.getRange('O2:O5000').setNumberFormat('0');
  sheet.getRange('S2:T5000').setNumberFormat('yyyy-mm-dd hh:mm');
  sheet.getRange('AC2:AC5000').setNumberFormat('yyyy-mm-dd hh:mm');
  sheet.getRange(2, 1, 4999, width).setWrap(true).setVerticalAlignment('middle');
  sheet.hideColumns(MASTER_COL.MEMO_BASE);
}

function setupDashboard_(sheet) {
  ensureGridSize_(sheet, 50, 16);
  sheet.getRange('A1:P50').breakApart();
  sheet.clear();

  sheet.getRange('A1:P2').merge()
    .setValue(`ALL-CON CONTEST RADAR V${RADAR3.VERSION}`)
    .setBackground('#172A3A')
    .setFontColor('#FFFFFF')
    .setFontWeight('bold')
    .setFontSize(16);

  sheet.getRange('A3:P3').merge()
    .setValue('다중 소스 수집, 누락 감시, 상세정보 제한 조회, 과부하 방지, 앱 연동(앱으로 체크)이 적용된 개인용 공모전 레이더입니다.')
    .setWrap(true);

  [
    ['A5:C5', 'A6:C7', '긴급 D-1~D-5'],
    ['D5:F5', 'D6:F7', '추천 공모전'],
    ['G5:I5', 'G6:I7', '오늘 마감'],
    ['J5:L5', 'J6:L7', '검토 필요'],
    ['M5:P5', 'M6:P7', '신규 추천']
  ].forEach(([labelRange, valueRange, label]) => {
    sheet.getRange(labelRange).merge()
      .setValue(label)
      .setBackground('#E7EEF5')
      .setFontWeight('bold')
      .setHorizontalAlignment('center');

    sheet.getRange(valueRange).merge()
      .setValue(0)
      .setFontSize(19)
      .setFontWeight('bold')
      .setHorizontalAlignment('center')
      .setVerticalAlignment('middle')
      .setBorder(true, true, true, true, false, false);
  });

  sheet.getRange('A9:F9').merge()
    .setValue('분야별 현황')
    .setBackground('#DCE7F3')
    .setFontWeight('bold');

  sheet.getRange('H9:P9').merge()
    .setValue('긴급 공모전 미리보기')
    .setBackground('#DCE7F3')
    .setFontWeight('bold');

  sheet.getRange('A10:C10')
    .setValues([['활동분야', '추천', '전체 후보']])
    .setBackground('#2F5D8A')
    .setFontColor('#FFFFFF')
    .setFontWeight('bold');

  sheet.getRange('E10:F10')
    .setValues([['수집 소스', '진행']])
    .setBackground('#2F5D8A')
    .setFontColor('#FFFFFF')
    .setFontWeight('bold');

  sheet.getRange('H10:P10')
    .setValues([['D-Day', '분야', '제목', '', '', '주최', '', '마감', '원문']])
    .setBackground('#2F5D8A')
    .setFontColor('#FFFFFF')
    .setFontWeight('bold');

  sheet.getRange('J10:M10').merge();
  sheet.getRange('N10:O10').merge();

  sheet.getRange('A22:P22').merge()
    .setValue('마지막 실행')
    .setBackground('#E7EEF5')
    .setFontWeight('bold');

  sheet.getRange('A23:P23').merge()
    .setValue('아직 실행 기록이 없습니다.');

  sheet.setFrozenRows(3);
  sheet.setTabColor('#172A3A');
}

function setupHealthSheet_(sheet) {
  ensureGridSize_(sheet, 300, 8);

  sheet.getRange('A1:H1').merge()
    .setValue('수집 건강도 및 과부하 제어')
    .setBackground('#172A3A')
    .setFontColor('#FFFFFF')
    .setFontWeight('bold')
    .setFontSize(15);

  sheet.getRange('A2:B9').setValues([
    ['마지막 실행', ''],
    ['전체 HTTP 요청 수', ''],
    ['상세 페이지 요청 수', ''],
    ['정규화 수집 건수', ''],
    ['변경 감지 건수', ''],
    ['실행시간(초)', ''],
    ['건강 상태', ''],
    ['경고 메시지', '']
  ]);

  sheet.getRange('A11:H11').setValues([[
    '소스', 't', '전체페이지', '수집페이지', '전체건수',
    '응답행', '상태', '메시지'
  ]])
    .setBackground('#2F5D8A')
    .setFontColor('#FFFFFF')
    .setFontWeight('bold');

  sheet.getRange('B2').setNumberFormat('yyyy-mm-dd hh:mm:ss');
  sheet.setFrozenRows(11);
  sheet.setTabColor('#9A7D0A');
}

function setupChangesSheet_(sheet) {
  ensureGridSize_(sheet, 3000, 7);

  sheet.getRange('A1:G1').setValues([[
    '감지시각', '올콘ID', '공모전', '변경항목',
    '이전값', '현재값', '원문'
  ]])
    .setBackground('#7D3C98')
    .setFontColor('#FFFFFF')
    .setFontWeight('bold');

  sheet.getRange('A2:A3000').setNumberFormat('yyyy-mm-dd hh:mm:ss');
  sheet.setFrozenRows(1);
  sheet.setTabColor('#7D3C98');
}

function setupQueueSheet_(sheet) {
  const headers = RADAR3.QUEUE_HEADERS;
  ensureGridSize_(sheet, 1000, headers.length);

  sheet.getRange(1, 1, 1, headers.length)
    .setValues([headers])
    .setBackground('#3F6B35')
    .setFontColor('#FFFFFF')
    .setFontWeight('bold');

  sheet.getRange('A2:A1000').setNumberFormat('@');
  sheet.getRange('C2:C1000').setDataValidation(
    SpreadsheetApp.newDataValidation()
      .requireValueInList([
        RADAR3.APP.WAITING, RADAR3.APP.IN_APP, RADAR3.APP.CANCELED
      ], true)
      .build()
  );
  sheet.getRange('E2:F1000').setNumberFormat('yyyy-mm-dd hh:mm');

  [90, 320, 90, 120, 130, 130, 260]
    .forEach((columnWidth, index) => sheet.setColumnWidth(index + 1, columnWidth));
  sheet.setFrozenRows(1);
  sheet.setTabColor('#3F6B35');
  return sheet;
}

function setupLogSheet_(sheet) {
  const headers = [
    '실행시각', '결과', '수집건수', '긴급 D1-5', '추천건수',
    '오늘마감', '검토건수', '신규추천', '변경감지',
    'HTTP요청', '상세요청', '소요시간(초)', '메시지'
  ];

  ensureGridSize_(sheet, 1500, headers.length);
  sheet.getRange(1, 1, 1, headers.length)
    .setValues([headers])
    .setBackground('#566573')
    .setFontColor('#FFFFFF')
    .setFontWeight('bold');

  sheet.getRange('A2:A1500').setNumberFormat('yyyy-mm-dd hh:mm:ss');
  sheet.setFrozenRows(1);
  sheet.setTabColor('#7B7D7D');
}

/* =========================================================
 * 설정 탭
 *  - 처음 한 번만 새로 만들고, 그 뒤에는 사용자가 고친 값을 지우지 않음
 *  - 새 버전에서 생긴 설정 항목은 아래에 덧붙임
 *  - 주최 패턴은 V3.1 보강을 한 번만 적용
 * ======================================================= */

function ensureSettingsSheet_() {
  const sheet = getOrCreateSheet_(RADAR3.SHEETS.SETTINGS);
  const props = PropertiesService.getDocumentProperties();

  if (sheet.getRange('A4').getValue() !== '수집·안정성 설정') {
    buildSettingsSheet_(sheet);
    props.setProperty('HOST_PATTERN_MIGRATION', RADAR3.HOST_PATTERN_REV);
    return;
  }

  appendMissingSettings_(sheet);

  if (props.getProperty('HOST_PATTERN_MIGRATION') !== RADAR3.HOST_PATTERN_REV) {
    migrateHostPatternsInSheet_(sheet);
    props.setProperty('HOST_PATTERN_MIGRATION', RADAR3.HOST_PATTERN_REV);
  }
}

function settingsDefaults_() {
  return [
    ['소스별 최대 페이지', 35, 't=1과 t=3 각각의 안전 상한'],
    ['페이지당 항목', 30, 'API 요청당 목록 건수'],
    ['전체 HTTP 요청 상한', 95, '목록+상세 포함, 한 번 실행의 절대 상한'],
    ['최대 실행시간(초)', 260, 'Apps Script 제한 전 자발적으로 중단'],
    ['목록 요청 간격(ms)', 350, '사이트 부하와 차단 위험을 줄이는 지연'],
    ['상세 요청 간격(ms)', 650, '상세 페이지 간 지연'],
    ['실패 재시도 횟수', 2, '최초 요청 외 추가 재시도'],
    ['재시도 기본지연(ms)', 1000, '1초→2초 지수형 재시도'],
    ['상세 보강 사용', true, '신규·긴급·정보부족 후보만 상세 확인'],
    ['실행당 상세 최대건수', 16, '과부하 방지를 위한 상세 요청 상한'],
    ['상세확인 D-Day 기준', 20, '이 날짜 이내 후보 상세 확인'],
    ['최소 건강 수집건수', 50, '이보다 적으면 경고'],
    ['수집량 급감 경고비율', 0.65, '이전 실행의 65% 미만이면 경고'],
    ['최대 D-Day', 60, '추천 후보 범위'],
    ['긴급 최대 D-Day', 5, '주최와 무관한 긴급 탭 범위'],
    ['접수중만', true, '접수중·마감임박·오늘마감만 유지'],
    ['응모대상 허용어', '제한없음,일반인,누구나,전국민,전 국민', '쉼표 구분'],
    ['응모대상 미확인 검토', true, '미확인 대상은 검토 필요'],
    ['추천 허용 최저 주최등급', 'C', 'S>A>B>C, 검토 제외'],
    ['검토 필요 사용', true, '주최·대상 미확인 후보 표시'],
    ['알림 이메일', '', '비워두면 발송 안 함'],
    ['알림 최소 점수', 430, '신규 추천 메일 기준'],
    ['매일 실행 시각', 7, '0~23시'],
    ['첫 실행 신규 알림', false, '최초 전체 수집도 NEW 처리할지'],
    ['상세 재확인 간격(일)', 7, '상세를 확인한 지 이 기간 안이면 다시 열지 않음'],
    ['긴급 상세 재확인 간격(일)', 1, '긴급(D-5 이내)은 이 간격으로 다시 확인'],
    ['미수집 항목 보존(일)', 14, '목록에서 빠진 접수중 항목을 전체 수집에 남겨 두는 기간'],
    ['모두의광장 수집', true, '매일 수집 끝에 모두의광장 후보 탭도 갱신(빠른 수집은 건너뜀)']
  ];
}

function buildSettingsSheet_(sheet) {
  const old = readKeyValueBlock_(sheet, 5, 1, 80);
  sheet.clear();
  ensureGridSize_(sheet, 130, 15);

  sheet.getRange('A1:O2').merge()
    .setValue('공모전 레이더 V3 설정')
    .setBackground('#172A3A')
    .setFontColor('#FFFFFF')
    .setFontWeight('bold')
    .setFontSize(16);

  sheet.getRange('A4:C4').setValues([[
    '수집·안정성 설정', '값', '설명'
  ]])
    .setBackground('#2F5D8A')
    .setFontColor('#FFFFFF')
    .setFontWeight('bold');

  const rows = settingsDefaults_().map(row => [
    row[0],
    Object.prototype.hasOwnProperty.call(old, row[0]) ? old[row[0]] : row[1],
    row[2]
  ]);
  sheet.getRange(5, 1, rows.length, 3).setValues(rows);

  sheet.getRange('E4:G4').setValues([[
    '순위', '활동분야', '기본점수'
  ]])
    .setBackground('#2F5D8A')
    .setFontColor('#FFFFFF')
    .setFontWeight('bold');

  sheet.getRange('E5:G8').setValues([
    [1, '사진·영상', 400],
    [2, '아이디어·창업·마케팅·네이밍', 300],
    [3, '디자인·그림·웹툰', 200],
    [4, '문학·학술', 100]
  ]);

  sheet.getRange('I4:J4').setValues([[
    '우선 키워드', '가점'
  ]])
    .setBackground('#2F5D8A')
    .setFontColor('#FFFFFF')
    .setFontWeight('bold');

  sheet.getRange('I5:J24').setValues([
    ['AI', 45], ['인공지능', 45], ['생성형', 40], ['영상', 38],
    ['동영상', 38], ['UCC', 38], ['숏폼', 38], ['사진', 34],
    ['디자인', 28], ['광고', 24], ['콘텐츠', 23], ['홍보', 20],
    ['브랜드', 18], ['네이밍', 18], ['마케팅', 18], ['관광', 12],
    ['지역', 10], ['스토리', 10], ['모션', 15], ['애니메이션', 15]
  ]);

  sheet.getRange('L4:O4').setValues([[
    '등급', '가점', '신뢰 주최 패턴', '판단 기준'
  ]])
    .setBackground('#2F5D8A')
    .setFontColor('#FFFFFF')
    .setFontWeight('bold');

  const hosts = defaultHostPatterns_();
  sheet.getRange(5, 12, hosts.length, 4).setValues(hosts);

  sheet.setFrozenRows(4);
  sheet.setTabColor('#7D8FA3');
  sheet.getRange('A4:O120').setWrap(true);
}

function appendMissingSettings_(sheet) {
  const keys = sheet.getRange(5, 1, 80, 1).getValues();
  const present = new Set();
  let lastUsedRow = 4;

  keys.forEach((row, index) => {
    const key = String(row[0] || '').trim();
    if (!key) return;
    present.add(key);
    lastUsedRow = 5 + index;
  });

  const missing = settingsDefaults_().filter(row => !present.has(row[0]));
  if (!missing.length) return 0;

  const start = lastUsedRow + 1;
  if (start + missing.length - 1 > 84) return 0;

  sheet.getRange(start, 1, missing.length, 3).setValues(missing);
  return missing.length;
}

function baseHostPatterns_() {
  return [
    ['S', 60,
      '대통령실|국회|대법원|헌법재판소|감사원|국무조정실|국가보훈부|기획재정부|교육부|과학기술정보통신부|외교부|통일부|법무부|국방부|행정안전부|문화체육관광부|농림축산식품부|산업통상자원부|보건복지부|환경부|고용노동부|여성가족부|국토교통부|해양수산부|중소벤처기업부|식품의약품안전처|질병관리청|경찰청|소방청|국가유산청|산림청|특허청|통계청|기상청|조달청|관세청|국세청|병무청',
      '중앙정부·국가기관·정부부처·청'
    ],
    ['S', 58,
      '특별시|광역시|특별자치시|특별자치도|도청|시청|군청|구청|교육청',
      '광역·기초지자체 및 교육청'
    ],
    ['A', 48,
      '한국관광공사|한국콘텐츠진흥원|한국디자인진흥원|영화진흥위원회|한국방송광고진흥공사|한국문화예술위원회|한국저작권위원회|한국인터넷진흥원|한국데이터산업진흥원|한국지능정보사회진흥원|중소벤처기업진흥공단|소상공인시장진흥공단|창업진흥원|노사발전재단|대한무역투자진흥공사|한국무역협회|한국수자원공사|한국도로공사|한국철도공사|한국토지주택공사|한국전력공사|한국가스공사|개발공사|관광공사|시설공단|도시공사|교통공사',
      '주요 공공기관·공기업·공단'
    ],
    ['A', 45,
      '진흥원|공사|공단|국립.*연구원|국립.*박물관|국립.*미술관|국립.*도서관|테크노파크|창조경제혁신센터|문화재단|관광재단|산업진흥원|정보문화산업진흥원|콘텐츠진흥원',
      '공공기관형 명칭 및 지역 출연기관'
    ],
    ['A', 42,
      '삼성|현대자동차|현대모비스|기아|LG|에스케이|SK|네이버|NAVER|카카오|롯데|CJ|한화|포스코|KT|KB금융|신한금융|우리금융|하나금융|NH농협|두산|GS|HD현대|쿠팡|넥슨|엔씨소프트|넷마블',
      '주요 대기업·대형 플랫폼·금융그룹'
    ],
    ['B', 32,
      '국립대학교|시립대학교|도립대학교|과학기술원|대학교|대학원|전문대학|산학협력단|상공회의소|대한.*협회|한국.*학회|한국.*협회|한국.*연합회|한국.*재단|문화원|방송공사|방송사|신문사|언론진흥재단',
      '대학·학회·전문협회·주요 언론'
    ],
    ['B', 28,
      '재단법인|사단법인|사회적협동조합|비영리법인|공익법인|협회|학회|연합회|문화재단|복지재단|장학재단|예술재단|연구재단',
      '법인격이 확인되는 비영리·전문단체'
    ],
    ['C', 16,
      '㈜|\\(주\\)|주식회사|유한회사|유한책임회사|법인|협동조합|연구소|센터|위원회|조직위원회|추진위원회|협의회|재단|기업|컴퍼니|코리아|KOREA',
      '일반 법인·기업·민간조직'
    ]
  ];
}

function hostPatternAdditions_() {
  const provinces = [
    '경기도', '강원도', '충청북도', '충청남도',
    '전라북도', '전라남도', '경상북도', '경상남도'
  ];
  return {
    provincePattern: provinces
      .map(name => `^${name}$|^${name}[ ·,(/]`)
      .join('|'),
    party: [
      '검토', 0,
      '더불어민주당|국민의힘|조국혁신당|개혁신당|진보당|정의당|기본소득당|사회민주당|녹색당|새로운미래|자유통일당|우리공화당',
      '정당 — 직접 확인'
    ],
    institutes: [
      'A', 44,
      '관리원|평가원|개발원|분쟁조정원|정보원|사회복지공동모금회|공동모금회|대한적십자사|공제회|(?:시|군|구|도)의회|국립[가-힣]+원',
      '공공기관(원 · 모금회 · 지방의회)'
    ],
    press: [
      'B', 30,
      '일보|신문|방송|매일경제|한국경제|연합뉴스|뉴시스|뉴스1|TV조선|채널A|아리랑TV|(?<![A-Za-z])(?:KBS|MBC|SBS|EBS|JTBC|YTN|MBN|CBS|OBS)(?![A-Za-z])',
      '언론사·방송사'
    ],
    police: [
      'S', 56,
      '자치경찰위원회',
      '광역 자치경찰위원회'
    ],
    finance: [
      'A', 42,
      '은행|주택도시보증공사|보증공사|(?<![A-Za-z])HUG(?![A-Za-z])',
      '금융기관(은행 · 보증공사)'
    ],
    localGov: [
      'S', 56,
      '^(?!.*(?:㈜|\\(주\\)|주식회사|유한회사|법인|협회|재단|학교|대학|센터|협동조합)).*?(?:^|[ ·,(/])(?![가-힣]*(?:연구|가구|완구|공구|도구|기구|친구|지구|도시|전시|역시)(?:$|[ ·,(/]))[가-힣]{1,5}(?:시|군|구)(?:$|[ ·,(/])',
      '기초지자체(시·군·구 이름)'
    ]
  };
}

// 정당은 맨 위(검토), 광역도는 지자체 행에, 원·회 · 언론 · 기초지자체는 첫 C행 앞에
function migrateHostRows_(rows) {
  const out = rows.map(row => row.slice(0, 4));
  const add = hostPatternAdditions_();
  let changed = false;

  if (!out.some(row => String(row[2]).indexOf('더불어민주당') >= 0)) {
    out.unshift(add.party.slice());
    changed = true;
  }

  const metro = out.find(row =>
    /특별자치도/.test(String(row[2])) && /도청/.test(String(row[2]))
  );
  if (metro && String(metro[2]).indexOf('충청남도') < 0) {
    metro[2] = String(metro[2]) + '|' + add.provincePattern;
    changed = true;
  }

  const extra = [add.police, add.finance, add.institutes, add.press, add.localGov]
    .filter(row => !out.some(existing => String(existing[3]) === row[3]))
    .map(row => row.slice());
  if (extra.length) {
    let at = out.findIndex(row => String(row[0]).trim().toUpperCase() === 'C');
    if (at < 0) at = out.length;
    out.splice(at, 0, ...extra);
    changed = true;
  }

  return { rows: out, changed };
}

function defaultHostPatterns_() {
  return migrateHostRows_(baseHostPatterns_()).rows;
}

function migrateHostPatternsInSheet_(sheet) {
  const range = sheet.getRange(5, 12, 76, 4);
  const rows = range.getValues()
    .filter(row => String(row[2] || '').trim() !== '');
  const migrated = migrateHostRows_(rows);
  if (!migrated.changed || migrated.rows.length > 76) return false;

  range.clearContent();
  sheet.getRange(5, 12, migrated.rows.length, 4).setValues(migrated.rows);
  return true;
}

function orderSheets_() {
  const order = [
    RADAR3.SHEETS.DASHBOARD,
    RADAR3.SHEETS.RECOMMENDED,
    RADAR3.SHEETS.REVIEW,
    RADAR3.SHEETS.MASTER,
    RADAR3.SHEETS.MODU,
    RADAR3.SHEETS.QUEUE,
    RADAR3.SHEETS.SETTINGS,
    RADAR3.SHEETS.HEALTH,
    RADAR3.SHEETS.CHANGES,
    RADAR3.SHEETS.LOGS
  ];

  const ss = ss_();
  let position = 0;
  order.forEach(name => {
    const sheet = ss.getSheetByName(name);
    // 숨긴 탭은 활성화할 수 없음 — 순서만 맨 뒤로 두고 건너뜀
    if (!sheet || sheet.isSheetHidden()) return;
    position++;
    ss.setActiveSheet(sheet);
    ss.moveActiveSheet(position);
  });
  ss.setActiveSheet(ss.getSheetByName(RADAR3.SHEETS.DASHBOARD));
}

/* =========================================================
 * 설정 읽기 및 기존 데이터
 * ======================================================= */

// 파서 차수가 바뀐 첫 실행 시각 (이보다 먼저 읽은 상세는 다시 읽을 대상)
function parserSince_() {
  const props = PropertiesService.getDocumentProperties();
  if (props.getProperty('PARSER_REV') !== RADAR3.PARSER_REV) {
    props.setProperty('PARSER_REV', RADAR3.PARSER_REV);
    props.setProperty('PARSER_REV_SINCE', String(Date.now()));
  }
  return Number(props.getProperty('PARSER_REV_SINCE') || 0);
}

function readConfig_() {
  const sheet = ss_().getSheetByName(RADAR3.SHEETS.SETTINGS);
  const base = readKeyValueBlock_(sheet, 5, 1, 80);

  const fields = sheet.getRange('E5:G20').getValues()
    .filter(row => row[1] !== '')
    .map(row => ({
      rank: Number(row[0]),
      name: String(row[1]).trim(),
      score: Number(row[2]) || 0
    }));

  const keywords = sheet.getRange('I5:J80').getValues()
    .filter(row => row[0] !== '')
    .map(row => ({
      word: String(row[0]).trim(),
      score: Number(row[1]) || 0
    }));

  const hostPatterns = sheet.getRange('L5:O80').getValues()
    .filter(row => row[2] !== '')
    .map(row => ({
      grade: String(row[0] || 'C').trim().toUpperCase(),
      score: Number(row[1]) || 0,
      pattern: String(row[2]),
      description: String(row[3] || '')
    }));

  return {
    parserSince: parserSince_(),
    maxPagesPerSource: clamp_(Number(base['소스별 최대 페이지']) || 35, 1, 80),
    pageSize: clamp_(Number(base['페이지당 항목']) || 30, 5, 100),
    maxTotalRequests: clamp_(Number(base['전체 HTTP 요청 상한']) || 95, 10, 200),
    maxRuntimeMs: clamp_(Number(base['최대 실행시간(초)']) || 260, 60, 320) * 1000,
    listRequestDelayMs: clamp_(Number(base['목록 요청 간격(ms)']) || 350, 150, 3000),
    detailRequestDelayMs: clamp_(Number(base['상세 요청 간격(ms)']) || 650, 300, 5000),
    maxRetries: clamp_(Number(base['실패 재시도 횟수']) || 2, 0, 4),
    retryBaseDelayMs: clamp_(Number(base['재시도 기본지연(ms)']) || 1000, 500, 10000),
    detailEnrichmentEnabled: toBool_(base['상세 보강 사용'], true),
    maxDetailRequestsPerRun: clamp_(Number(base['실행당 상세 최대건수']) || 16, 0, 40),
    detailDdayThreshold: clamp_(Number(base['상세확인 D-Day 기준']) || 20, 1, 60),
    minimumHealthyCollectionCount: clamp_(Number(base['최소 건강 수집건수']) || 50, 1, 1000),
    volumeDropWarningRatio: clamp_(Number(base['수집량 급감 경고비율']) || 0.65, 0.1, 0.95),
    maxDday: clamp_(Number(base['최대 D-Day']) || 60, 1, 365),
    urgentMaxDday: clamp_(Number(base['긴급 최대 D-Day']) || 5, 1, 10),
    ongoingOnly: toBool_(base['접수중만'], true),
    allowedTargets: String(
      base['응모대상 허용어'] || '제한없음,일반인,누구나,전국민,전 국민'
    ).split(',').map(x => x.trim()).filter(Boolean),
    reviewUnknownTarget: toBool_(base['응모대상 미확인 검토'], true),
    minimumHostGrade: String(base['추천 허용 최저 주최등급'] || 'C').trim().toUpperCase(),
    includeReview: toBool_(base['검토 필요 사용'], true),
    email: String(base['알림 이메일'] || '').trim(),
    alertMinScore: Number(base['알림 최소 점수']) || 430,
    triggerHour: clamp_(Number(base['매일 실행 시각']) || 7, 0, 23),
    notifyFirstRun: toBool_(base['첫 실행 신규 알림'], false),
    recheckDays: clamp_(numOr_(base['상세 재확인 간격(일)'], 7), 1, 60),
    urgentRecheckDays: clamp_(numOr_(base['긴급 상세 재확인 간격(일)'], 1), 0, 7),
    keepUnseenDays: clamp_(numOr_(base['미수집 항목 보존(일)'], 14), 0, 60),
    moduEnabled: toBool_(base['모두의광장 수집'], true),
    fields,
    keywords,
    hostPatterns
  };
}

function readExistingMaster_(spreadsheet) {
  const sheet = (spreadsheet || ss_()).getSheetByName(RADAR3.SHEETS.MASTER);
  const map = new Map();
  if (!sheet || sheet.getLastRow() < 2) return map;

  const lastColumn = sheet.getLastColumn();
  const headers = sheet.getRange(1, 1, 1, lastColumn)
    .getDisplayValues()[0]
    .map(value => String(value).trim());

  const idIndex = findHeaderIndex_(headers, ['올콘ID', 'ID']);
  if (idIndex < 0) return map;

  const columns = [];
  headers.forEach((header, index) => {
    const key = MASTER_KEYS[header];
    if (key && !columns.some(column => column[0] === key)) columns.push([key, index]);
  });
  const hasMemoBase = headers.indexOf('메모 기준값') >= 0;

  const values = sheet.getRange(
    2, 1, sheet.getLastRow() - 1, lastColumn
  ).getValues();

  values.forEach(row => {
    const id = String(row[idIndex] || '').trim();
    if (!id) return;

    const record = {};
    columns.forEach(([key, index]) => { record[key] = row[index]; });
    record.id = id;
    // 메모 기준값 열이 없던 버전: 지금 메모를 기준값으로 봄
    if (!hasMemoBase) record.memoBase = record.memo;
    map.set(id, record);
  });

  return map;
}

/* =========================================================
 * 공통 분류 함수
 * ======================================================= */

function extractTarget_(rawTarget, rawCategory) {
  const source = cleanText_([rawTarget, rawCategory].filter(Boolean).join(' '));
  if (!source) return '';

  const patterns = [
    ['제한없음', /제한\s*없음|제한없음/i],
    ['일반인', /일반인/i],
    ['누구나', /누구나|누구든지/i],
    ['전국민', /전\s*국민|전국민|국민\s*누구나/i],
    ['대학생', /대학생/i],
    ['대학원생', /대학원생/i],
    ['직장인', /직장인/i],
    ['청소년', /청소년/i],
    ['고등학생', /고등학생/i],
    ['중학생', /중학생/i],
    ['초등학생', /초등학생/i],
    ['어린이', /어린이|유아/i],
    ['외국인', /외국인/i],
    ['기업', /기업|스타트업/i]
  ];

  return patterns
    .filter(([, regex]) => regex.test(source))
    .map(([label]) => label)
    .filter((value, index, array) => array.indexOf(value) === index)
    .join(', ');
}

function normalizeTargetText_(text) {
  return extractTarget_(text, text) || shorten_(cleanText_(text), 180);
}

function evaluateTarget_(target, config) {
  const normalized = normalizeText_(target);
  if (!normalized) {
    return { allowed: false, review: true, reason: '응모대상 미확인' };
  }

  const allowed = config.allowedTargets.some(word =>
    normalized.includes(normalizeText_(word))
  );

  return allowed
    ? { allowed: true, review: false, reason: '' }
    : { allowed: false, review: false, reason: '응모대상 불일치' };
}

function classifyField_(text, fields) {
  const normalized = normalizeText_(text);

  if (/(사진|영상|동영상|ucc|숏폼|shortform|shorts|미디어영상)/i.test(normalized)) {
    return findField_(fields, '사진·영상');
  }
  if (/(아이디어|창업|기획|정책제안|제안|마케팅|네이밍|슬로건|브랜드|관광콘텐츠)/i.test(normalized)) {
    return findField_(fields, '아이디어·창업·마케팅·네이밍');
  }
  if (/(디자인|그림|웹툰|포스터|로고|캐릭터|광고|미디어아트|일러스트|건축디자인)/i.test(normalized)) {
    return findField_(fields, '디자인·그림·웹툰');
  }
  if (/(문학|학술|논문|수기|시나리오|소설|에세이|독후감|글짓기|시공모)/i.test(normalized)) {
    return findField_(fields, '문학·학술');
  }

  for (const field of fields.slice().sort((a, b) => a.rank - b.rank)) {
    const tokens = field.name.split('·').map(normalizeText_);
    if (tokens.some(token => token && normalized.includes(token))) {
      return field;
    }
  }
  return null;
}

function findField_(fields, name) {
  return fields.find(item => item.name === name) || null;
}

function classifyHostTrust_(host, patterns) {
  for (const item of patterns) {
    try {
      if (new RegExp(item.pattern, 'i').test(String(host || ''))) {
        return {
          grade: item.grade,
          score: item.score,
          reason: item.description
        };
      }
    } catch (error) {}
  }
  return {
    grade: '검토',
    score: 0,
    reason: '설정된 신뢰 패턴과 일치하지 않음'
  };
}

function matchKeywords_(text, keywords) {
  const normalized = normalizeText_(text);
  return keywords.filter(item =>
    normalized.includes(normalizeText_(item.word))
  );
}

function extractDates_(row) {
  let start = parseDateValue_(row.cl_start_date);
  let end = parseDateValue_(row.cl_end_date);

  if ((!start || !end) && row.cl_date) {
    const text = cleanText_(row.cl_date);
    const match = text.match(
      /(\d{2,4})[.\-/](\d{1,2})[.\-/](\d{1,2})\s*~\s*(\d{2,4})[.\-/](\d{1,2})[.\-/](\d{1,2})/
    );
    if (match) {
      start = makeDate_(match[1], match[2], match[3]);
      end = makeDate_(match[4], match[5], match[6]);
    }
  }
  return { start, end };
}

function parseDdayFromStatus_(status) {
  const text = cleanText_(status);
  if (/오늘\s*마감/i.test(text)) return 0;
  const match = text.match(/D\s*-\s*(\d+)/i);
  return match ? Number(match[1]) : null;
}

function evaluateStatus_(status, dday, config) {
  const text = cleanText_(status);
  const ongoing =
    /(접수중|마감임박|오늘마감)/.test(text) ||
    (dday !== null && dday >= 0);

  if (config.ongoingOnly && !ongoing) {
    return {
      allowed: false,
      display: text || '미확인',
      reason: '접수중 아님'
    };
  }

  return {
    allowed: true,
    display: dday === 0
      ? '오늘마감'
      : (text.replace(/\s*D\s*-\s*\d+/i, '').trim() || '접수중'),
    reason: ''
  };
}

function scoreDeadline_(dday, config) {
  if (dday === null) return { score: 0, band: '미확인' };
  if (dday === 0) return { score: 5, band: '오늘마감' };
  if (dday <= 5) return { score: 70 + (6 - dday) * 2, band: 'D-1~D-5' };
  if (dday <= 10) return { score: 55 + (11 - dday), band: 'D-6~D-10' };
  if (dday <= 20) return { score: 35 + (21 - dday) * 0.5, band: 'D-11~D-20' };
  if (dday <= 30) return { score: 18, band: 'D-21~D-30' };
  if (dday <= config.maxDday) return { score: 8, band: 'D-31+' };
  return { score: 0, band: '범위 밖' };
}

function hostGradeAllowed_(grade, minimum) {
  const order = { S: 5, A: 4, B: 3, C: 2, '검토': 0 };
  return (order[grade] || 0) >= (order[minimum] || 2);
}

/* =========================================================
 * 정렬·서식
 * ======================================================= */

function sortByDeadline_(a, b) {
  return (
    nullLast_(a.dday) - nullLast_(b.dday) ||
    a.fieldRank - b.fieldRank ||
    b.score - a.score ||
    a.title.localeCompare(b.title, 'ko')
  );
}

function sortRecommended_(a, b) {
  return (
    a.fieldRank - b.fieldRank ||
    deadlineBandOrder_(a.dday) - deadlineBandOrder_(b.dday) ||
    nullLast_(a.dday) - nullLast_(b.dday) ||
    b.score - a.score ||
    a.title.localeCompare(b.title, 'ko')
  );
}

function sortByFieldThenScore_(a, b) {
  return (
    a.fieldRank - b.fieldRank ||
    b.score - a.score ||
    a.title.localeCompare(b.title, 'ko')
  );
}

function deadlineBandOrder_(dday) {
  if (dday === null) return 99;
  if (dday <= 5) return 1;
  if (dday <= 10) return 2;
  if (dday <= 20) return 3;
  if (dday <= 30) return 4;
  return 5;
}

// 셀마다 따로 칠하던 것을 한 번에 칠함 (같은 결과, 훨씬 빠름)
function applyListFormatting_(sheet, items, appState) {
  const rowCount = items.length;
  if (!rowCount) return;

  const width = RADAR3.LIST_HEADERS.length;
  const gradeColors = {
    S: ['#D9EAD3', '#274E13'],
    A: ['#DDEBF7', '#1F4E78'],
    B: ['#EDEDED', '#404040'],
    C: ['#FCE5CD', '#7F6000'],
    '검토': ['#F4CCCC', '#990000']
  };

  const backgrounds = [];
  const fontColors = [];
  const fontWeights = [];

  items.forEach(item => {
    const bg = new Array(width).fill('#FFFFFF');
    const fc = new Array(width).fill('#202124');
    const fw = new Array(width).fill('normal');

    const dday = item.dday;
    if (dday === 0) {
      bg[0] = '#F4CCCC'; fc[0] = '#990000'; fw[0] = 'bold';
    } else if (dday !== null && dday !== undefined && dday !== '') {
      if (dday <= 2) {
        bg[0] = '#F4CCCC'; fc[0] = '#990000'; fw[0] = 'bold';
      } else if (dday <= 5) {
        bg[0] = '#FCE5CD'; fc[0] = '#7F6000'; fw[0] = 'bold';
      } else if (dday <= 10) {
        bg[0] = '#FFF2CC'; fc[0] = '#7F6000'; fw[0] = 'bold';
      }
    }

    const colors = gradeColors[item.hostGrade] || ['#FFFFFF', '#202124'];
    bg[5] = colors[0]; fc[5] = colors[1]; fw[5] = 'bold';

    if (appState && appState.inApp.has(item.id)) {
      bg[LIST_COL.TITLE - 1] = RADAR3.APP.IN_APP_COLOR;
      bg[LIST_COL.APP - 1] = RADAR3.APP.IN_APP_COLOR;
    }

    backgrounds.push(bg);
    fontColors.push(fc);
    fontWeights.push(fw);
  });

  sheet.getRange(2, 1, rowCount, width)
    .setBackgrounds(backgrounds)
    .setFontColors(fontColors)
    .setFontWeights(fontWeights);
}

/* =========================================================
 * 앱 연동 — '앱으로' 체크 · '앱 전송' 탭
 *
 *  상태는 '앱 전송' 탭이 기준
 *   대기      : 앱이 아직 안 가져감 → 목록 탭 체크 켜짐
 *   앱에 있음 : 앱이 가져감 → 체크 꺼짐 + 제목 칸 연두색
 *   취소      : 체크를 다시 끔
 *
 *  체크를 반영하는 길 (어느 하나만 돼도 됨)
 *   1) onEdit(체크 즉시) — 아이패드에서 도는지는 직접 시험
 *   2) 앱이 가져갈 때(pending) · 수집할 때 · 메뉴 '앱으로 체크 → 앱 전송 탭 반영'
 * ======================================================= */

// 지금 쓰는 목록 탭 (12-08 탭 정리 이후)
function listSheetNames_() {
  return [RADAR3.SHEETS.RECOMMENDED, RADAR3.SHEETS.REVIEW];
}

// 정리 대상이었던 예전 목록 탭 — 남아 있는 동안은 체크 · 메모를 계속 거두기만 함(쓰지 않음)
function legacyListSheetNames_() {
  return [
    RADAR3.SHEETS.URGENT, RADAR3.SHEETS.PHOTO_VIDEO, RADAR3.SHEETS.IDEA,
    RADAR3.SHEETS.DESIGN, RADAR3.SHEETS.LITERATURE, RADAR3.SHEETS.TODAY
  ];
}

function appLayouts_() {
  return listSheetNames_().concat(legacyListSheetNames_()).map(name => ({
    name,
    id: LIST_COL.ID,
    app: LIST_COL.APP,
    title: LIST_COL.TITLE,
    memo: LIST_COL.MEMO,
    master: false
  })).concat([{
    name: RADAR3.SHEETS.MASTER,
    id: MASTER_COL.ID,
    app: MASTER_COL.APP,
    title: MASTER_COL.TITLE,
    memo: MASTER_COL.MEMO,
    master: true
  }]);
}

function scanAppTabs_(ss) {
  const result = [];

  appLayouts_().forEach(layout => {
    const sheet = ss.getSheetByName(layout.name);
    if (!sheet) return;

    const lastRow = sheet.getLastRow();
    const lastColumn = sheet.getLastColumn();
    if (lastRow < 2 || lastColumn < layout.id) return;

    const headers = sheet.getRange(1, 1, 1, lastColumn)
      .getDisplayValues()[0]
      .map(value => String(value).trim());
    if (headers[layout.id - 1] !== '올콘ID') return;

    const hasApp = headers[layout.app - 1] === '앱으로';
    const width = Math.min(
      lastColumn,
      Math.max(layout.id, layout.title, layout.memo, hasApp ? layout.app : 0)
    );
    const values = sheet.getRange(2, 1, lastRow - 1, width).getValues();

    const rows = [];
    values.forEach((row, index) => {
      const id = String(row[layout.id - 1] || '').trim();
      if (!id) return;
      rows.push({
        row: index + 2,
        id,
        title: String(row[layout.title - 1] || ''),
        memo: row[layout.memo - 1],
        check: hasApp ? row[layout.app - 1] === true : false
      });
    });

    result.push({ layout, sheet, hasApp, rows });
  });

  return result;
}

// 목록 탭에서 고친 메모 → 전체 수집 메모로 (전체 수집에서 고친 메모가 있으면 그쪽 우선)
function findListMemoEdits_(existing, scan) {
  const edits = new Map();
  const decided = new Set();

  scan.forEach(tab => {
    if (tab.layout.master) return;
    tab.rows.forEach(row => {
      if (decided.has(row.id)) return;
      const old = existing.get(row.id);
      if (!old) return;

      const base = memoText_(old.memoBase);
      if (memoText_(old.memo) !== base) {
        decided.add(row.id);
        return;
      }
      const listMemo = memoText_(row.memo);
      if (listMemo !== base) {
        edits.set(row.id, listMemo);
        decided.add(row.id);
      }
    });
  });

  return edits;
}

function harvestMemos_(existing, scan) {
  const edits = findListMemoEdits_(existing, scan);
  edits.forEach((memo, id) => { existing.get(id).memo = memo; });
  return edits.size;
}

function memoText_(value) {
  return String(value == null ? '' : value).trim();
}

function readQueue_(ss) {
  const sheet = ss.getSheetByName(RADAR3.SHEETS.QUEUE) ||
    setupQueueSheet_(getOrCreateSheet_(RADAR3.SHEETS.QUEUE, ss));
  const byId = new Map();
  const lastRow = sheet.getLastRow();

  if (lastRow >= 2) {
    sheet.getRange(2, 1, lastRow - 1, RADAR3.QUEUE_HEADERS.length)
      .getValues()
      .forEach((row, index) => {
        const id = String(row[0] || '').trim();
        if (!id) return;
        byId.set(id, {
          row: index + 2,
          id,
          title: row[1],
          status: String(row[2] || '').trim(),
          tab: row[3],
          checkedAt: row[4],
          ackAt: row[5],
          memo: row[6],
          dirty: false
        });
      });
  }

  return { sheet, byId };
}

function upsertQueue_(queue, id, status, info) {
  info = info || {};
  const at = info.at || new Date();
  const current = queue.byId.get(id);

  if (current) {
    current.status = status;
    if (status === RADAR3.APP.WAITING) {
      current.tab = info.tab || current.tab;
      current.checkedAt = at;
    }
    if (status === RADAR3.APP.IN_APP) current.ackAt = at;
    if (!current.title && info.title) current.title = info.title;
    current.dirty = true;
    return current;
  }

  const record = {
    row: 0,
    id,
    title: info.title || '',
    status,
    tab: info.tab || '',
    checkedAt: status === RADAR3.APP.WAITING ? at : '',
    ackAt: status === RADAR3.APP.IN_APP ? at : '',
    memo: '',
    dirty: true
  };
  queue.byId.set(id, record);
  return record;
}

function flushQueue_(queue) {
  const sheet = queue.sheet;
  const fresh = [];

  queue.byId.forEach(record => {
    if (!record.dirty) return;
    const values = [
      record.id, record.title, record.status, record.tab,
      record.checkedAt, record.ackAt
    ];
    if (record.row) {
      sheet.getRange(record.row, 1, 1, values.length).setValues([values]);
    } else {
      fresh.push(record);
    }
    record.dirty = false;
  });

  if (fresh.length) {
    const start = sheet.getLastRow() + 1;
    ensureGridSize_(sheet, start + fresh.length, RADAR3.QUEUE_HEADERS.length);
    sheet.getRange(start, 1, fresh.length, RADAR3.QUEUE_HEADERS.length)
      .setValues(fresh.map(record => [
        record.id, record.title, record.status, record.tab,
        record.checkedAt, record.ackAt, ''
      ]));
    fresh.forEach((record, index) => { record.row = start + index; });
  }
}

function readQueueEvents_() {
  const events = new Map();
  let all = {};
  try {
    all = PropertiesService.getScriptProperties().getProperties();
  } catch (error) {
    return events;
  }

  Object.keys(all).forEach(key => {
    if (key.indexOf(RADAR3.APP.EVENT_PREFIX) !== 0) return;
    try {
      const event = JSON.parse(all[key]);
      events.set(key.slice(RADAR3.APP.EVENT_PREFIX.length), {
        on: event.on === true,
        tab: event.tab || '',
        at: Number(event.at) || Date.now(),
        key
      });
    } catch (error) {}
  });

  return events;
}

function deleteQueueEventsFor_(ids) {
  try {
    const props = PropertiesService.getScriptProperties();
    ids.forEach(id => props.deleteProperty(RADAR3.APP.EVENT_PREFIX + id));
  } catch (error) {}
}

// 체크 상태 거두기: onEdit가 남긴 기록(우선) + 목록 탭 체크(OR) → '앱 전송' 탭
function harvestAppQueue_(ss, scan, options) {
  options = options || {};
  scan = scan || scanAppTabs_(ss);
  const queue = readQueue_(ss);
  const events = readQueueEvents_();

  const checked = new Map();
  const titles = new Map();
  scan.forEach(tab => tab.rows.forEach(row => {
    if (row.title && !titles.has(row.id)) titles.set(row.id, row.title);
    if (row.check && !checked.has(row.id)) checked.set(row.id, tab.layout.name);
  }));

  let added = 0;
  let canceled = 0;
  const ids = new Set(Array.from(events.keys()).concat(Array.from(checked.keys())));

  ids.forEach(id => {
    const current = queue.byId.get(id);
    const event = events.get(id);
    const info = {
      tab: (event && event.tab) || checked.get(id) || '',
      title: titles.get(id) || '',
      at: event ? new Date(event.at) : new Date()
    };

    if (event) {
      if (event.on && (!current || current.status !== RADAR3.APP.WAITING)) {
        upsertQueue_(queue, id, RADAR3.APP.WAITING, info);
        added++;
      } else if (!event.on && current && current.status === RADAR3.APP.WAITING) {
        upsertQueue_(queue, id, RADAR3.APP.CANCELED, info);
        canceled++;
      }
    } else if (checked.has(id) && !current) {
      // 처음 보는 체크만 새로 올림. 취소 · 앱에 있음 상태의 남은 체크는 아래에서 정리
      upsertQueue_(queue, id, RADAR3.APP.WAITING, info);
      added++;
    }
  });

  flushQueue_(queue);
  deleteQueueEventsFor_(Array.from(events.keys()));

  const fixed = options.reconcile === false ? 0 : reconcileAppChecks_(scan, queue);
  return { added, canceled, fixed, queue };
}

// 목록 탭 체크를 '앱 전송' 상태에 맞춤 (대기 = 켜짐, 나머지 = 꺼짐)
function reconcileAppChecks_(scan, queue) {
  let fixed = 0;
  scan.forEach(tab => {
    if (!tab.hasApp) return;
    tab.rows.forEach(row => {
      const record = queue.byId.get(row.id);
      const want = Boolean(record && record.status === RADAR3.APP.WAITING);
      if (row.check !== want) {
        tab.sheet.getRange(row.row, tab.layout.app).setValue(want);
        row.check = want;
        fixed++;
      }
    });
  });
  return fixed;
}

// 수집 결과를 쓸 때 쓰는 체크 · 색 상태 (아직 안 거둔 onEdit 기록까지 반영)
function readAppState_(ss) {
  const queue = readQueue_(ss);
  const events = readQueueEvents_();
  const checked = new Set();
  const inApp = new Set();

  queue.byId.forEach((record, id) => {
    if (record.status === RADAR3.APP.WAITING) checked.add(id);
    else if (record.status === RADAR3.APP.IN_APP) inApp.add(id);
  });
  events.forEach((event, id) => {
    if (event.on) {
      checked.add(id);
      inApp.delete(id);
    } else {
      checked.delete(id);
    }
  });

  return { checked, inApp };
}

// 단순 트리거: 체크를 켜고 끌 때마다 실행 (권한이 필요한 기능은 쓰지 않음)
function onEdit(e) {
  if (!e || !e.range) return;
  try {
    const sheet = e.range.getSheet();
    const name = sheet.getName();

    if (name === RADAR3.SHEETS.QUEUE) {
      handleQueueTabEdit_(e);
      return;
    }

    const layout = appLayouts_().find(item => item.name === name);
    if (!layout) return;

    const firstColumn = e.range.getColumn();
    const lastColumn = firstColumn + e.range.getNumColumns() - 1;
    if (layout.app < firstColumn || layout.app > lastColumn) return;

    const top = Math.max(e.range.getRow(), 2);
    const bottom = e.range.getLastRow();
    if (bottom < top) return;
    if (String(sheet.getRange(1, layout.app).getValue()).trim() !== '앱으로') return;

    const count = bottom - top + 1;
    const ids = sheet.getRange(top, layout.id, count, 1).getValues();
    const checks = sheet.getRange(top, layout.app, count, 1).getValues();
    const titles = sheet.getRange(top, layout.title, count, 1).getValues();

    const edits = [];
    for (let i = 0; i < count; i++) {
      const id = String(ids[i][0] || '').trim();
      if (!id) continue;
      edits.push({
        id,
        on: checks[i][0] === true,
        tab: name,
        title: String(titles[i][0] || ''),
        at: Date.now()
      });
    }
    if (edits.length) applyCheckEdits_(e.source || ss_(), edits, name);
  } catch (error) {
    console.warn('onEdit: ' + (error && error.message ? error.message : error));
  }
}

function applyCheckEdits_(ss, edits, sourceTab) {
  let lock = null;
  try {
    lock = LockService.getScriptLock();
    if (!lock.tryLock(2000)) lock = null;
  } catch (error) {
    lock = null;
  }

  if (lock) {
    try {
      const queue = readQueue_(ss);
      edits.forEach(edit => {
        const current = queue.byId.get(edit.id);
        if (edit.on && (!current || current.status !== RADAR3.APP.WAITING)) {
          upsertQueue_(queue, edit.id, RADAR3.APP.WAITING, {
            tab: edit.tab, title: edit.title, at: new Date(edit.at)
          });
        } else if (!edit.on && current && current.status === RADAR3.APP.WAITING) {
          upsertQueue_(queue, edit.id, RADAR3.APP.CANCELED, {});
        }
      });
      flushQueue_(queue);
      // 이번 편집이 가장 최근이므로 남아 있던 기록은 버림
      deleteQueueEventsFor_(edits.map(edit => edit.id));
    } finally {
      lock.releaseLock();
    }
  } else {
    // 수집 중이라 잠금을 못 얻으면 기록만 남기고, 다음 거두기 때 반영
    const props = PropertiesService.getScriptProperties();
    edits.forEach(edit => props.setProperty(
      RADAR3.APP.EVENT_PREFIX + edit.id,
      JSON.stringify({ on: edit.on, tab: edit.tab, at: edit.at })
    ));
  }

  syncChecksAcrossTabs_(
    ss, new Map(edits.map(edit => [edit.id, edit.on])), sourceTab
  );
}

// 같은 공모전이 여러 탭에 있으면 체크를 똑같이 맞춤
function syncChecksAcrossTabs_(ss, wanted, skipTab) {
  appLayouts_().forEach(layout => {
    if (layout.name === skipTab) return;
    const sheet = ss.getSheetByName(layout.name);
    if (!sheet) return;

    const lastRow = sheet.getLastRow();
    if (lastRow < 2 || sheet.getLastColumn() < layout.app) return;
    if (String(sheet.getRange(1, layout.app).getValue()).trim() !== '앱으로') return;

    const ids = sheet.getRange(2, layout.id, lastRow - 1, 1).getValues();
    const checks = sheet.getRange(2, layout.app, lastRow - 1, 1).getValues();
    ids.forEach((row, index) => {
      const id = String(row[0] || '').trim();
      if (!wanted.has(id)) return;
      const want = wanted.get(id);
      if ((checks[index][0] === true) !== want) {
        sheet.getRange(index + 2, layout.app).setValue(want);
      }
    });
  });
}

// '앱 전송' 탭에서 상태를 손으로 바꾸면 목록 탭 체크도 맞춤
function handleQueueTabEdit_(e) {
  const statusColumn = RADAR3.QUEUE_HEADERS.indexOf('상태') + 1;
  const firstColumn = e.range.getColumn();
  const lastColumn = firstColumn + e.range.getNumColumns() - 1;
  if (statusColumn < firstColumn || statusColumn > lastColumn) return;

  const top = Math.max(e.range.getRow(), 2);
  const bottom = e.range.getLastRow();
  if (bottom < top) return;

  const sheet = e.range.getSheet();
  const values = sheet.getRange(top, 1, bottom - top + 1, statusColumn).getValues();
  const wanted = new Map();
  values.forEach(row => {
    const id = String(row[0] || '').trim();
    if (id) wanted.set(id, String(row[statusColumn - 1]).trim() === RADAR3.APP.WAITING);
  });
  if (!wanted.size) return;

  deleteQueueEventsFor_(Array.from(wanted.keys()));
  syncChecksAcrossTabs_(e.source || ss_(), wanted, null);
}

// 앱이 가져간 항목: 체크 끄고 제목 · 체크 칸을 연두색으로
function paintInApp_(ss, idSet) {
  appLayouts_().forEach(layout => {
    const sheet = ss.getSheetByName(layout.name);
    if (!sheet) return;
    const lastRow = sheet.getLastRow();
    if (lastRow < 2 || sheet.getLastColumn() < layout.app) return;
    if (String(sheet.getRange(1, layout.app).getValue()).trim() !== '앱으로') return;

    const ids = sheet.getRange(2, layout.id, lastRow - 1, 1).getValues();
    ids.forEach((row, index) => {
      const id = String(row[0] || '').trim();
      if (!idSet.has(id)) return;
      sheet.getRange(index + 2, layout.app)
        .setValue(false)
        .setBackground(RADAR3.APP.IN_APP_COLOR);
      if (!layout.master) {
        sheet.getRange(index + 2, layout.title)
          .setBackground(RADAR3.APP.IN_APP_COLOR);
      }
    });
  });
}

function syncAppChecksNow() {
  const ss = ss_();
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(10000)) {
    ss.toast('수집이 진행 중입니다. 끝난 뒤 다시 눌러 주세요.', '앱 전송', 6);
    return;
  }
  try {
    const result = harvestAppQueue_(ss, scanAppTabs_(ss), { reconcile: true });
    let waiting = 0;
    result.queue.byId.forEach(record => {
      if (record.status === RADAR3.APP.WAITING) waiting++;
    });
    ss.toast(
      `새로 올림 ${result.added} · 취소 ${result.canceled} · 체크 정리 ${result.fixed} · 대기 ${waiting}`,
      '앱 전송',
      8
    );
  } finally {
    lock.releaseLock();
  }
}

/* =========================================================
 * 앱 연동 — 웹 앱 창구
 *
 *  배포: 배포 → 새 배포 → 웹 앱, 실행: 나, 액세스: 모든 사용자
 *  모든 요청에 token(스크립트 속성 APP_TOKEN)이 필요
 *
 *  GET  ?token=…&action=status
 *  GET  ?token=…&action=pending          앱으로 체크된 것(대기) — 체크 거두기 포함
 *  GET  ?token=…&action=search&q=…       조건 검색 (아래 parseSearchFilter_ 참고)
 *  GET  ?token=…&action=item&id=…        한 건 전체
 *  POST {"token":"…","action":"ack","ids":["545061"]}   앱이 가져갔음 → 앱에 있음
 * ======================================================= */

function doGet(e) {
  return handleApi_(e, 'GET');
}

function doPost(e) {
  return handleApi_(e, 'POST');
}

function handleApi_(e, method) {
  let body = {};
  if (method === 'POST' && e && e.postData && e.postData.contents) {
    try {
      body = JSON.parse(e.postData.contents);
    } catch (error) {
      body = {};
    }
  }
  const params = Object.assign({}, (e && e.parameter) || {}, body);

  const saved = PropertiesService.getScriptProperties().getProperty('APP_TOKEN');
  if (!saved) {
    return json_({ ok: false, error: 'token_not_set', message: '시트 메뉴 > 공모전 레이더 > 앱 연동: 토큰 보기·만들기 를 먼저 실행하세요.' });
  }
  // 복사할 때 딸려 온 공백 · 줄바꿈은 무시. 틀리면 받은 길이를 알려 줘 원인을 찾기 쉽게 함 (정상 토큰은 64자)
  const given = String(params.token || '').replace(/\s+/g, '');
  if (!safeEqual_(given, saved)) {
    return json_({ ok: false, error: 'unauthorized', receivedLength: given.length, expectedLength: saved.length });
  }

  const action = String(params.action || 'status');
  try {
    if (action === 'status') return json_(apiStatus_());
    if (action === 'pending') return json_(apiPending_(params));
    if (action === 'search') return json_(apiSearch_(params));
    if (action === 'item') return json_(apiItem_(params));
    if (action === 'ack') {
      if (method !== 'POST') return json_({ ok: false, error: 'use_post' });
      return json_(apiAck_(params));
    }
    return json_({ ok: false, error: 'unknown_action' });
  } catch (error) {
    return json_({
      ok: false,
      error: 'server_error',
      message: error && error.message ? error.message : String(error)
    });
  }
}

function json_(value) {
  return ContentService
    .createTextOutput(JSON.stringify(value))
    .setMimeType(ContentService.MimeType.JSON);
}

function apiStatus_() {
  const ss = ss_();
  const health = ss.getSheetByName(RADAR3.SHEETS.HEALTH);
  const master = ss.getSheetByName(RADAR3.SHEETS.MASTER);
  const queue = readQueue_(ss);

  let waiting = 0;
  let inApp = 0;
  queue.byId.forEach(record => {
    if (record.status === RADAR3.APP.WAITING) waiting++;
    else if (record.status === RADAR3.APP.IN_APP) inApp++;
  });

  return {
    ok: true,
    version: RADAR3.VERSION,
    spreadsheet: ss.getName(),
    lastRun: health ? isoDateTime_(health.getRange('B2').getValue()) : null,
    health: health ? String(health.getRange('B8').getValue() || '') : '',
    warnings: health ? String(health.getRange('B9').getValue() || '') : '',
    collected: master ? Math.max(master.getLastRow() - 1, 0) : 0,
    pending: waiting,
    inApp,
    timeZone: Session.getScriptTimeZone(),
    now: isoDateTime_(new Date())
  };
}

function apiPending_(params) {
  const ss = ss_();
  const lock = LockService.getScriptLock();
  let harvested = false;
  let scan = null;

  if (lock.tryLock(15000)) {
    try {
      scan = scanAppTabs_(ss);
      harvestAppQueue_(ss, scan, { reconcile: true });
      harvested = true;
    } finally {
      lock.releaseLock();
    }
  }

  const queue = readQueue_(ss);
  const master = readExistingMaster_(ss);
  const memoEdits = scan ? findListMemoEdits_(master, scan) : new Map();
  const full = String(params.full || '1') !== '0';

  const items = [];
  queue.byId.forEach(record => {
    if (record.status !== RADAR3.APP.WAITING) return;
    const source = master.get(record.id) || {
      id: record.id,
      title: record.title,
      url: RADAR3.VIEW_URL + record.id,
      missing: true
    };
    items.push(toApiItem_(source, record, memoEdits.get(record.id), full));
  });
  items.sort((a, b) => nullLast_(a.dday) - nullLast_(b.dday));
  // 가져오기(pending)는 절대 느려지면 안 됨 → 캐시에 있는 원문만 붙임. 나머지는 앱이 가져온 뒤 item 으로 한 건씩 보충
  if (full) attachFullText_(items, 0);

  return {
    ok: true,
    harvested,
    message: harvested ? '' : '시트에서 수집이 진행 중이라 방금 한 체크는 빠졌을 수 있습니다.',
    count: items.length,
    items,
    fetchedAt: isoDateTime_(new Date())
  };
}

function apiSearch_(params) {
  const ss = ss_();
  const master = readExistingMaster_(ss);
  const queue = readQueue_(ss);
  const filter = parseSearchFilter_(params);

  const items = [];
  master.forEach(record => {
    const item = toApiItem_(record, queue.byId.get(record.id), undefined, filter.full);
    if (matchesSearch_(item, filter)) items.push(item);
  });
  items.sort((a, b) =>
    nullLast_(a.dday) - nullLast_(b.dday) || b.score - a.score
  );

  return {
    ok: true,
    total: items.length,
    count: Math.min(items.length, filter.limit),
    items: items.slice(0, filter.limit)
  };
}

function apiItem_(params) {
  const id = String(params.id || '').trim();
  if (!id) return { ok: false, error: 'no_id' };
  const ss = ss_();
  const record = readExistingMaster_(ss).get(id);
  if (!record) return { ok: false, error: 'not_found' };
  const queue = readQueue_(ss);
  const item = toApiItem_(record, queue.byId.get(id), undefined, true);
  attachFullText_([item], 1);
  return { ok: true, item };
}

function apiAck_(params) {
  const ids = normalizeIds_(params.ids);
  if (!ids.length) return { ok: false, error: 'no_ids' };

  const ss = ss_();
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(20000)) {
    return { ok: false, error: 'busy', message: '시트에서 수집이 진행 중입니다. 잠시 후 다시 보내 주세요.' };
  }

  try {
    const queue = readQueue_(ss);
    const master = readExistingMaster_(ss);
    ids.forEach(id => upsertQueue_(queue, id, RADAR3.APP.IN_APP, {
      tab: '앱',
      title: (master.get(id) || {}).title || ''
    }));
    flushQueue_(queue);
    deleteQueueEventsFor_(ids);
    paintInApp_(ss, new Set(ids));
    return { ok: true, acked: ids.length, ids };
  } finally {
    lock.releaseLock();
  }
}

/**
 * 검색 조건 (모두 선택)
 *  q          제목 · 주최 · 키워드 · 분야에 들어간 글자
 *  fields     활동분야, 쉼표 구분 (예: 사진·영상)
 *  grades     주최등급, 쉼표 구분 (예: S,A,B) — 또는 minGrade=B
 *  classes    분류결과, 쉼표 구분 (기본: 제외를 뺀 전부)
 *  minDday · maxDday · minScore · onlyNew=1 · notInApp=1
 *  limit      기본 50, 최대 300
 *  full=1     상세요약 전체 (기본은 300자)
 */
function parseSearchFilter_(params) {
  const list = value => String(value || '')
    .split(',')
    .map(item => item.trim())
    .filter(Boolean);
  const number = value =>
    value === undefined || value === null || value === '' || isNaN(Number(value))
      ? null
      : Number(value);

  const gradeOrder = ['S', 'A', 'B', 'C'];
  let grades = list(params.grades).map(grade => grade.toUpperCase());
  if (!grades.length && params.minGrade) {
    const at = gradeOrder.indexOf(String(params.minGrade).toUpperCase());
    if (at >= 0) grades = gradeOrder.slice(0, at + 1);
  }

  return {
    q: String(params.q || '').trim().toLowerCase(),
    fields: list(params.fields),
    grades,
    classes: list(params.classes),
    minDday: number(params.minDday) === null ? 0 : number(params.minDday),
    maxDday: number(params.maxDday),
    minScore: number(params.minScore),
    onlyNew: String(params.onlyNew || '') === '1',
    notInApp: String(params.notInApp || '') === '1',
    limit: clamp_(number(params.limit) || 50, 1, 300),
    full: String(params.full || '') === '1'
  };
}

function matchesSearch_(item, filter) {
  if (filter.q) {
    const haystack = [
      item.title, item.host, item.field, item.keywords.join(' ')
    ].join(' ').toLowerCase();
    if (haystack.indexOf(filter.q) < 0) return false;
  }
  if (filter.fields.length && filter.fields.indexOf(item.field) < 0) return false;
  if (filter.grades.length && filter.grades.indexOf(item.hostGrade) < 0) return false;
  if (filter.classes.length) {
    if (filter.classes.indexOf(item.classification) < 0) return false;
  } else if (item.classification === '제외') {
    return false;
  }
  if (item.dday !== null && item.dday < filter.minDday) return false;
  if (filter.maxDday !== null && (item.dday === null || item.dday > filter.maxDday)) return false;
  if (filter.minScore !== null && item.score < filter.minScore) return false;
  if (filter.onlyNew && !item.isNew) return false;
  if (filter.notInApp && item.app && item.app.status === RADAR3.APP.IN_APP) return false;
  return true;
}

function toApiItem_(record, queueRecord, listMemo, full) {
  const end = toDate_(record.endDate);
  const today = dateOnly_(new Date());
  const ai = splitTagged_(record.aiInfo);
  const copyright = splitTagged_(record.copyrightInfo);
  const summary = String(record.detailSummary || '');

  return {
    id: String(record.id),
    title: String(record.title || ''),
    host: String(record.host || ''),
    hostGrade: String(record.hostGrade || ''),
    field: String(record.field || ''),
    target: String(record.target || ''),
    endDate: end ? isoDate_(end) : null,
    dday: end ? dateDiffDays_(today, end) : null,
    status: String(record.status || ''),
    classification: String(record.classification || ''),
    reason: String(record.reason || ''),
    score: Number(record.score) || 0,
    keywords: String(record.keywords || '')
      .split(',')
      .map(item => item.trim())
      .filter(Boolean),
    isNew: record.isNew === 'NEW',
    benefit: String(record.benefit || ''),
    ai: { label: ai.label, text: ai.text },
    copyright: {
      labels: copyright.label ? copyright.label.split('·') : [],
      text: copyright.text
    },
    summary: full ? summary : shorten_(summary, 300),
    url: String(record.url || (RADAR3.VIEW_URL + record.id)),
    officialUrl: String(record.officialUrl || ''),
    memo: listMemo !== undefined && listMemo !== null
      ? String(listMemo)
      : String(record.memo || ''),
    firstSeen: isoDateTime_(record.firstSeen),
    lastSeen: isoDateTime_(record.lastSeen),
    detailChecked: String(record.detailChecked || ''),
    detailCheckedAt: isoDateTime_(record.detailCheckedAt),
    missing: Boolean(record.missing),
    app: queueRecord ? {
      status: queueRecord.status,
      tab: String(queueRecord.tab || ''),
      checkedAt: isoDateTime_(queueRecord.checkedAt),
      ackAt: isoDateTime_(queueRecord.ackAt),
      memo: String(queueRecord.memo || '')
    } : null
  };
}

// "[허용·표기] 원문…" → { label: '허용·표기', text: '원문…' }
function splitTagged_(value) {
  const text = String(value == null ? '' : value).trim();
  const match = text.match(/^\[([^\]]+)\]\s*([\s\S]*)$/);
  if (match) return { label: match[1], text: match[2] };
  return { label: text ? '미분류' : '', text };
}

function normalizeIds_(value) {
  const raw = Array.isArray(value) ? value : String(value || '').split(',');
  return unique_(
    raw.map(item => String(item).trim()).filter(item => /^\d{1,12}$/.test(item))
  ).slice(0, 500);
}

function showAppToken() {
  const props = PropertiesService.getScriptProperties();
  let token = props.getProperty('APP_TOKEN');
  if (!token) {
    token = makeToken_();
    props.setProperty('APP_TOKEN', token);
  }
  rememberSpreadsheetId_(ss_());

  const ui = SpreadsheetApp.getUi();
  ui.alert(
    '앱 연동 토큰',
    `${token}\n\n` +
    '앱 서버 설정에 이 값을 넣습니다. 다른 사람에게 보이지 않게 해 주세요.\n' +
    '웹 앱 주소는 Apps Script 편집기 [배포 → 배포 관리]에서 복사합니다.',
    ui.ButtonSet.OK
  );
}

function resetAppToken() {
  const ui = SpreadsheetApp.getUi();
  const answer = ui.alert(
    '토큰 새로 만들기',
    '지금 토큰을 버리고 새로 만듭니다. 앱 서버 설정의 토큰도 바꿔야 연결이 다시 됩니다. 계속할까요?',
    ui.ButtonSet.YES_NO
  );
  if (answer !== ui.Button.YES) return;

  PropertiesService.getScriptProperties().setProperty('APP_TOKEN', makeToken_());
  showAppToken();
}

function makeToken_() {
  return (Utilities.getUuid() + Utilities.getUuid()).replace(/-/g, '');
}

function safeEqual_(a, b) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

/**
 * V3.0으로 되돌리기 전에 한 번 실행 (편집기에서 함수 선택 → 실행)
 *  - V3.0이 설정 탭을 초기화하지 않도록 버전 표시를 3.0으로
 *  - V3.1이 추가한 열(목록 탭 U, 전체 수집 AC~AF)을 비움
 */
/**
 * 진단: 올콘 상세 페이지 원본을 '진단' 탭에 저장 (파서를 실제 페이지에 맞추는 용도)
 *  - 아이디를 쉼표로 넣거나, 비우면 최근 상세 확인한 4건
 *  - script · style 은 빼고 저장. 다 쓰면 '진단' 탭은 지워도 됨
 */
/* =========================================================
 * 모두의광장(modu.go.kr) 후보 수집 (12-08)
 *  - 정부·지자체·공공기관이 직접 올리는 공모·모집 공고 목록(menu_id=527)을 '모두의광장' 탭에 모음
 *  - 앱 DB · 다른 탭은 건드리지 않음. 올콘에 이미 있는 공고는 '올콘 중복'에 '겹침'으로 표시
 *  - 흐름(4차 진단으로 확인): 목록 페이지 GET → 쿠키 · CSRF · 폼 칸 읽기 → 같은 값 그대로 POST(페이지 번호만 바꿈)
 *  - 대상: 영상 · 카피 · 디자인 · 아이디어처럼 AI와 함께 쉽게 접근하는 분야를 '내 분야'로 표시 (규칙은 MODU.FIELD_RULES)
 *  - 마감된 공고는 탭에 두지 않음(메모를 적은 행만 마감 뒤 14일 보존)
 *  - 사이트 구조가 바뀌어 읽지 못하면 이 수집만 실패로 기록하고 올콘 수집은 그대로 진행
 * ======================================================= */

const MODU = {
  SHEET: '모두의광장',
  HOST: 'https://modu.go.kr',
  MAX_PAGES: 12,
  PAGE_DELAY_MS: 900,
  KEEP_DAYS: 14,
  MAX_ROWS: 1500,
  HEADERS: [
    'D-Day', '상태', '올콘 중복', '구분', '내 분야', '기관', '제목', '시작일', '마감일',
    '담당부서', '링크', '모두ID', '최초발견', '최종확인', '메모'
  ],
  CONTEST_WORDS: /공모|대회|경진|콘테스트|경연|챌린지|어워드|[가-힣A-Za-z]대전(?!광역)|응모|오디션|캠페인/,
  RECRUIT_WORDS: /모집|평가단|조사원|서포터즈|탐정단|참여자|체험단|기자단|패널|위원/,
  // [분야, 규칙, 내 분야 여부]
  FIELD_RULES: [
    ['영상', /영상|숏폼|쇼츠|릴스|동영상|UCC|애니메이션|뮤직비디오|다큐|영화/i, true],
    ['카피·네이밍', /문구|슬로건|카피|네이밍|명칭|표어|작명|캐치프레이즈|이름\s*공모|글짓기|수기|스토리|시나리오/, true],
    ['디자인', /포스터|로고|엠블럼|심볼|디자인|캐릭터|일러스트|이모티콘|마스코트|웹툰|캘리|\b(?:CI|BI)\b/i, true],
    ['콘텐츠·기획', /콘텐츠|컨텐츠|카드뉴스|광고|굿즈|레터링|타이포/, true],
    ['아이디어', /아이디어|제안/, true],
    ['사진', /사진|포토/, false],
    ['AI', /\bAI\b|인공지능|생성형/i, true]
  ]
};
const MODU_COL = { OVERLAP: 3, ID: 12, FIRST: 13, MEMO: 15 };

// 목록 응답 조각 → [{id, url, status, start, end, org, title, dept}]
function parseModuList_(html) {
  const text = s => cleanText_(s).replace(/\s+/g, ' ').trim();
  const items = [];
  const seen = new Set();
  const stripShare = s => s.replace(/\s*공유\s*\d*\s*$/, '').trim();

  const build = (href, anchorHtml, blockHtml) => {
    const id = (href.match(/bbs_id=([A-Za-z0-9]+)/) || [])[1];
    if (!id || seen.has(id)) return;
    const anchor = text(anchorHtml);
    const whole = text(blockHtml);
    const status = ((whole.match(/(진행\s*중|종료|예정|마감)/) || [])[1] || '').replace(/\s+/g, ' ');
    const period = whole.match(/(\d{4}-\d{2}-\d{2})\s*~\s*(\d{4}-\d{2}-\d{2})/);
    const org = (whole.match(/【([^】]+)】/) || [])[1] || '';

    // 제목은 링크 안 글자를 우선(화면 구조상 제목 칸). 링크 밖에 남는 글자는 담당부서로 봄
    const base = anchor.indexOf('】') >= 0 ? anchor : whole;
    let title = stripShare(base.slice(base.indexOf('】') + 1).trim());
    let dept = '';
    const at = base === anchor ? whole.indexOf(anchor) : -1;
    // 링크 밖 글자에서 '공유 N' 만 남는 경우는 담당부서가 없는 것 → 링크 안에서 나눔
    const outside = at >= 0 ? stripShare(whole.slice(at + anchor.length).trim()) : '';
    if (outside) {
      dept = outside;
    } else if (org) {
      // 링크 안에 담당부서까지 들어 있는 모양: 마지막에 기관명이 다시 나오는 곳에서 나눔
      const cut = title.lastIndexOf(org);
      if (cut > 4) {
        dept = title.slice(cut).trim();
        title = title.slice(0, cut).trim();
      }
      title = title.replace(/\s*(?:서울특별시|부산광역시|대구광역시|인천광역시|광주광역시|대전광역시|울산광역시|세종특별자치시|경기도|강원(?:특별자치)?도|충청[남북]도|전(?:라|북특별자치)[남북]?도|경상[남북]도|제주특별자치도)$/, '').trim();
    }
    if (!title) return;
    seen.add(id);
    items.push({
      id,
      url: /^https?:/i.test(href) ? decodeEntities_(href) : MODU.HOST + (href.charAt(0) === '/' ? '' : '/') + decodeEntities_(href),
      status: status === '진행중' ? '진행 중' : status,
      start: period ? period[1] : '',
      end: period ? period[2] : '',
      org,
      title: title.slice(0, 200),
      dept: dept.slice(0, 120)
    });
  };

  const anchorRe = /<a\b[^>]*href\s*=\s*["']([^"']*bbs_id=[^"']*)["'][^>]*>([\s\S]*?)<\/a>/i;
  String(html || '').split(/<li[\s>]/i).slice(1).forEach(part => {
    const block = part.split(/<\/li>/i)[0];
    const link = block.match(anchorRe);
    if (link) build(link[1], link[2], block);
  });
  if (!items.length) {
    // <li> 모양이 아니어도 링크만으로 읽어 봄(담당부서는 비어 있게 됨)
    const re = new RegExp(anchorRe.source, 'gi');
    let m;
    while ((m = re.exec(String(html || '')))) build(m[1], m[2], m[2]);
  }
  return items;
}

function classifyModu_(title) {
  const t = String(title || '');
  const kind = MODU.CONTEST_WORDS.test(t) ? '공모' : MODU.RECRUIT_WORDS.test(t) ? '모집' : '기타';
  const tags = [];
  let mine = false;
  MODU.FIELD_RULES.forEach(rule => {
    if (rule[1].test(t)) {
      tags.push(rule[0]);
      if (rule[2]) mine = true;
    }
  });
  return { kind, tags, mine: kind === '공모' && mine };
}

// 제목 비교용 열쇠: 글자 · 숫자만, 끝의 '개최 공고' 류 제거
function moduTitleKey_(title) {
  return normalizeText_(title)
    .replace(/[^0-9a-z가-힣]/g, '')
    .replace(/(개최|모집|재)?공고$/, '');
}

// 올콘 쪽 제목 열쇠 목록. 한쪽이 다른 쪽에 통째로 들어 있거나(8자 이상) 같으면 같은 공고로 봄
function allconTitleKeys_(ss) {
  const sheet = ss.getSheetByName(RADAR3.SHEETS.MASTER);
  if (!sheet || sheet.getLastRow() < 2) return [];
  return sheet.getRange(2, MASTER_COL.TITLE, sheet.getLastRow() - 1, 1).getValues()
    .map(row => moduTitleKey_(row[0])).filter(key => key.length >= 6);
}

function moduOverlap_(title, org, keys) {
  const mine = moduTitleKey_(title);
  if (mine.length < 6) return '새 공고';
  const withOrg = moduTitleKey_(String(org || '') + title);
  const hit = keys.some(key =>
    key === mine || key === withOrg ||
    (Math.min(key.length, mine.length) >= 8 && (key.indexOf(mine) >= 0 || mine.indexOf(key) >= 0))
  );
  return hit ? '겹침' : '새 공고';
}

// 목록 페이지를 순서대로 읽어 옴. 진행 중 공고가 하나도 없는 쪽이 나오거나 새 공고가 없으면 멈춤
function fetchModuItems_(options) {
  options = options || {};
  const maxPages = options.maxPages || MODU.MAX_PAGES;
  const deadline = options.deadline || (Date.now() + 200000);
  const first = UrlFetchApp.fetch(MODU_LIST_PAGE, { method: 'get', headers: PROBE_UA, followRedirects: true, muteHttpExceptions: true });
  if (first.getResponseCode() !== 200) throw new Error('목록 페이지 HTTP ' + first.getResponseCode());
  const body = first.getContentText('UTF-8') || '';
  const cookies = cookiesFrom_(first.getAllHeaders ? first.getAllHeaders() : first.getHeaders());
  const csrf = probeCsrf_(body);
  const fields = probeFormFields_(body, 'bbsListFrm');
  if (!fields) throw new Error('목록 폼(bbsListFrm)을 찾지 못했습니다 — 사이트 구조가 바뀐 것 같습니다');

  const headers = Object.assign({}, PROBE_UA, { 'X-Requested-With': 'XMLHttpRequest', Referer: MODU_LIST_PAGE });
  if (cookies.length) headers.Cookie = cookies.join('; ');
  if (csrf.token) headers[csrf.header] = csrf.token;

  const items = [];
  const known = new Set();
  const notes = [];
  let pages = 0;
  for (let page = 1; page <= maxPages; page++) {
    if (page > 1) {
      if (Date.now() > deadline) { notes.push('시간 예산 때문에 ' + (page - 1) + '쪽에서 멈춤'); break; }
      safeSleep_(MODU.PAGE_DELAY_MS);
    }
    let res;
    try {
      res = UrlFetchApp.fetch(MODU_LIST_DATA, {
        method: 'post', headers, payload: Object.assign({}, fields, { miv_pageNo: String(page) }),
        followRedirects: true, muteHttpExceptions: true
      });
    } catch (error) {
      if (page === 1) throw error;
      notes.push(page + '쪽 요청 실패: ' + (error && error.message ? error.message : error));
      break;
    }
    if (res.getResponseCode() !== 200) {
      if (page === 1) throw new Error('목록 데이터 HTTP ' + res.getResponseCode());
      notes.push(page + '쪽 HTTP ' + res.getResponseCode());
      break;
    }
    const html = res.getContentText('UTF-8') || '';
    const found = parseModuList_(html);
    if (!found.length) {
      if (page === 1) throw new Error('목록을 읽지 못했습니다(응답 앞부분: ' + html.replace(/\s+/g, ' ').slice(0, 160) + ')');
      break;
    }
    pages = page;
    const fresh = found.filter(item => !known.has(item.id));
    fresh.forEach(item => { known.add(item.id); items.push(item); });
    if (!fresh.length) { notes.push('쪽 번호가 먹지 않아 ' + page + '쪽에서 멈춤'); break; }
    if (!found.some(item => item.status === '진행 중')) break;
  }
  return { items, pages, notes };
}

function readModuExisting_(sheet) {
  const map = new Map();
  if (!sheet || sheet.getLastRow() < 2) return map;
  const header = sheet.getRange(1, 1, 1, MODU.HEADERS.length).getValues()[0].map(String);
  if (header.join('|') !== MODU.HEADERS.join('|')) return map;
  sheet.getRange(2, 1, sheet.getLastRow() - 1, MODU.HEADERS.length).getValues().forEach(row => {
    const id = String(row[MODU_COL.ID - 1] || '').trim();
    if (!id) return;
    const rec = {};
    MODU.HEADERS.forEach((name, i) => { rec[name] = row[i]; });
    map.set(id, rec);
  });
  return map;
}

function moduDday_(endDate, status, today) {
  const end = toDate_(endDate);
  if (!end) return status === '종료' ? '마감' : '미확인';
  const diff = dateDiffDays_(today, end);
  return diff < 0 || status === '종료' ? '마감' : formatDday_(diff);
}

function collectModu_(options) {
  options = options || {};
  const ss = ss_();
  const now = new Date();
  const today = dateOnly_(now);
  const fetched = fetchModuItems_(options);
  const sheet = getOrCreateSheet_(MODU.SHEET, ss);
  const existing = readModuExisting_(sheet);
  const keys = allconTitleKeys_(ss);
  const seenIds = new Set(fetched.items.map(item => item.id));
  const rows = [];

  const make = (item, prev) => {
    const cls = classifyModu_(item.title);
    const end = item.end ? parseDateValue_(item.end) : null;
    const start = item.start ? parseDateValue_(item.start) : null;
    const closed = item.status === '종료' || (end && dateDiffDays_(today, end) < 0);
    const status = closed ? '종료' : (item.status || '진행 중');
    return {
      open: !closed, isNew: !prev, kind: cls.kind, mine: cls.mine, end,
      row: [
        moduDday_(item.end, status, today), status, moduOverlap_(item.title, item.org, keys), cls.kind,
        cls.tags.join(', '), item.org, item.title, start || '', end || '', item.dept, item.url, item.id,
        prev ? prev['최초발견'] : now, now, prev ? prev['메모'] : ''
      ]
    };
  };

  fetched.items.forEach(item => {
    rows.push(make(item, existing.get(item.id)));
  });
  // 이번 목록에 없는 예전 행: 마감 뒤 보존 기간 안이면 남김(상태 · D-Day · 겹침은 다시 계산)
  existing.forEach((prev, id) => {
    if (seenIds.has(id)) return;
    const end = toDate_(prev['마감일']);
    if (end && dateDiffDays_(end, today) > MODU.KEEP_DAYS) return;
    const item = {
      id, url: prev['링크'], status: prev['상태'], start: isoDate_(prev['시작일']) || '', end: isoDate_(prev['마감일']) || '',
      org: prev['기관'], title: prev['제목'], dept: prev['담당부서']
    };
    const made = make(item, prev);
    made.row[13] = prev['최종확인'] || now;
    rows.push(made);
  });

  const rank = r => (r.open ? 0 : 100) + (r.kind === '모집' ? 20 : r.kind === '기타' ? 10 : 0) + (r.mine ? 0 : 5);
  rows.sort((a, b) => {
    const d = rank(a) - rank(b);
    if (d) return d;
    const ta = a.end ? a.end.getTime() : 9e15;
    const tb = b.end ? b.end.getTime() : 9e15;
    return a.open ? ta - tb : tb - ta;
  });
  // 마감된 공고는 탭에 두지 않음. 단, 메모를 적어 둔 행은 마감 뒤 보존 기간(14일) 동안만 남김
  const kept = rows
    .filter(r => r.open || (String(r.row[MODU_COL.MEMO - 1] || '').trim() && (!r.end || dateDiffDays_(r.end, today) <= MODU.KEEP_DAYS)))
    .slice(0, MODU.MAX_ROWS);
  const added = kept.filter(r => r.isNew).length;

  setupModuSheet_(sheet, kept.length);
  if (kept.length) {
    sheet.getRange(2, 1, kept.length, MODU.HEADERS.length).setValues(kept.map(r => r.row));
    sheet.getRange(2, MODU_COL.OVERLAP, kept.length, 1).setBackgrounds(
      kept.map(r => [r.row[MODU_COL.OVERLAP - 1] === '겹침' ? '#EDEDED' : '#D9EAD3'])
    );
  }

  const open = kept.filter(r => r.open);
  const summary = {
    fetched: fetched.items.length,
    pages: fetched.pages,
    added,
    total: kept.length,
    openMine: open.filter(r => r.mine).length,
    openMineNew: open.filter(r => r.mine && r.row[MODU_COL.OVERLAP - 1] === '새 공고').length,
    notes: fetched.notes
  };
  return summary;
}

function setupModuSheet_(sheet, dataRows) {
  const width = MODU.HEADERS.length;
  ensureGridSize_(sheet, Math.max(dataRows + 50, 200), width);
  sheet.getRange(1, 1, 1, width)
    .setValues([MODU.HEADERS])
    .setBackground('#8E6B3F')
    .setFontColor('#FFFFFF')
    .setFontWeight('bold')
    .setHorizontalAlignment('center')
    .setVerticalAlignment('middle')
    .setWrap(true);
  sheet.setFrozenRows(1);
  sheet.setTabColor('#8E6B3F');
  [72, 70, 80, 60, 140, 150, 420, 95, 95, 200, 260, 190, 125, 125, 220].forEach((w, i) => sheet.setColumnWidth(i + 1, w));
  const last = Math.max(sheet.getMaxRows(), 2);
  sheet.getRange(2, 8, last - 1, 2).setNumberFormat('yyyy-mm-dd');
  sheet.getRange(2, MODU_COL.FIRST, last - 1, 2).setNumberFormat('yyyy-mm-dd hh:mm');
  sheet.getRange(2, MODU_COL.ID, last - 1, 1).setNumberFormat('@'); // 숫자 · 날짜로 바뀌지 않게 글자로 고정
  // 지난 데이터 지우기(메모는 collectModu_ 가 이미 읽어 다시 씀)
  const lastRow = sheet.getLastRow();
  if (lastRow >= 2) sheet.getRange(2, 1, lastRow - 1, width).clearContent().setBackground('#FFFFFF');
}

function collectModuNow() {
  const ss = ss_();
  const ui = SpreadsheetApp.getUi();
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(5000)) {
    ss.toast('다른 수집 작업이 실행 중이어서 건너뜁니다. 잠시 뒤 다시 실행하세요.', '모두의광장', 8);
    return;
  }
  try {
    const s = collectModu_({ deadline: Date.now() + 240000 });
    ss.toast(
      `${s.fetched}건 읽음 · 새로 ${s.added} · 내 분야 접수중 ${s.openMine}(올콘에 없는 것 ${s.openMineNew})`,
      '모두의광장', 8
    );
    ui.alert(
      '모두의광장 수집 완료',
      `읽은 공고 ${s.fetched}건(${s.pages}쪽) · 이번에 새로 ${s.added}건\n탭에 남은 행 ${s.total}건\n` +
      `내 분야(영상·카피·디자인·아이디어) 접수중 ${s.openMine}건, 그중 올콘에 없는 것 ${s.openMineNew}건\n` +
      (s.notes.length ? '\n참고: ' + s.notes.join(' / ') : ''),
      ui.ButtonSet.OK
    );
  } catch (error) {
    ui.alert('모두의광장 수집 실패', String(error && error.message ? error.message : error), ui.ButtonSet.OK);
  } finally {
    if (lock.hasLock()) lock.releaseLock();
  }
}

/* =========================================================
 * 진단: 새 소스 접근 확인 (읽기 전용 · 시트는 건드리지 않음)
 *  - 각 주소에 요청을 1번만 보내 응답 코드 · 크기 · robots.txt 앞부분만 로그에 남김
 *  - 목록이 HTML에 들어 있는지(서버 렌더링) 대략 보이는 표시도 같이 셈
 *  - Apps Script는 구글 서버(해외 IP)에서 나가므로, 여기서 막히면 이 레이더로는 못 가져옴
 * ======================================================= */

// 1차 진단(12-08)으로 확인한 것: 모두의공모 후기 게시판은 HTTP 200 · 서버 렌더링(링크 72) · robots.txt가 /front/epilogue 를 막지 않음,
// 라우드소싱 목록은 HTML이 7.6천 자뿐이라 자바스크립트로 그리는 화면(링크 0).
// 2차 진단은 목록 구조(링크 모양 · 데이터 주소 흔적)만 덤프함. dump: 'anchors' | 'endpoints'
// 3차 진단 결과: 모두의공모 후기 목록은 /front/epilogue/epilogueNewList.do 에 화면의 폼(bbsListFrm) 값을 전부 POST 해서 받는 HTML 조각이고,
// 값을 추측해 보낸 시험 요청은 목록이 아닌 일반 페이지('모두의 광장', CSRF 메타 포함)를 돌려받음 → 세션 쿠키 + CSRF 토큰이 필요한 구조.
// 4차 진단은 브라우저와 같은 순서로 ① 목록 페이지를 받아 쿠키 · CSRF · 폼 칸을 읽고 ② 그 값 그대로 POST 해서 응답(목록 조각)을 요약함. 요청은 모두의공모에 2번.
// 라우드소싱은 화면을 스크립트 번들로 그리는 앱이라 더 파지 않음(진단 1회분만 유지).
const MODU_LIST_PAGE = 'https://modu.go.kr/front/epilogue/epilogueNewListPage.do?pagetype=bbs&menu_id=527';
const MODU_LIST_DATA = 'https://modu.go.kr/front/epilogue/epilogueNewList.do';
const PROBE_TARGETS = [
  { name: '라우드소싱 공모전 목록', url: 'https://www.loud.kr/contest/', dump: 'endpoints' }
];
const PROBE_UA = {
  'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/120 Safari/537.36',
  'Accept-Language': 'ko-KR,ko;q=0.9'
};

// Set-Cookie 머리글(문자열 또는 배열)에서 'name=value' 만 뽑음
function cookiesFrom_(headers) {
  const raw = headers && (headers['Set-Cookie'] || headers['set-cookie']);
  const list = Array.isArray(raw) ? raw : raw ? [raw] : [];
  return list.map(c => String(c).split(';')[0].trim()).filter(c => c.indexOf('=') > 0);
}

// <meta name="_csrf" content="…"> 계열 (스프링 시큐리티)
function probeCsrf_(html) {
  const meta = name => {
    const m = html.match(new RegExp('<meta\\s+name=["\']' + name + '["\']\\s+content=["\']([^"\']*)["\']', 'i'));
    return m ? m[1] : '';
  };
  return { token: meta('_csrf'), header: meta('_csrf_header') || 'X-CSRF-TOKEN' };
}

// <form id=formId> 안의 input 이름 → 값 (브라우저의 serialize() 와 같은 재료). 폼이 없으면 null
function probeFormFields_(html, formId) {
  const form = html.match(new RegExp('<form[^>]*id=["\']' + formId + '["\'][\\s\\S]*?</form>', 'i'));
  if (!form) return null;
  const fields = {};
  (form[0].match(/<input\b[^>]*>/gi) || []).forEach(tag => {
    const type = (tag.match(/\btype=["']([^"']+)["']/i) || [])[1] || 'text';
    if (/^(button|submit|image|reset|file)$/i.test(type)) return;
    const name = (tag.match(/\bname=["']([^"']+)["']/i) || [])[1];
    if (!name) return;
    if (/^(checkbox|radio)$/i.test(type) && !/\bchecked\b/i.test(tag)) return;
    const value = (tag.match(/\bvalue=["']([^"']*)["']/i) || [])[1];
    fields[name] = value === undefined ? '' : value;
  });
  return fields;
}

// 목록 응답 조각 요약: 글자만 · 건수 표시 · 링크 모양 · 목록 요소 수
function probeListSummary_(html) {
  const text = html.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/gi, ' ').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
  const total = text.match(/총\s*([\d,]+)\s*건/);
  return [
    `    목록 요소: li ${(html.match(/<li[\s>]/gi) || []).length} · tr ${(html.match(/<tr[\s>]/gi) || []).length} · 링크 ${(html.match(/<a\s[^>]*href/gi) || []).length}${total ? ' · 건수 표시 ' + total[0] : ''}`,
    '    글자만 앞부분: ' + text.slice(0, 700)
  ].concat(['    링크:'], probeAnchors_(html, 0, 10));
}

function probeModuList_() {
  const name = '모두의공모 후기 게시판(세션·CSRF 흐름)';
  const started = Date.now();
  const first = UrlFetchApp.fetch(MODU_LIST_PAGE, { method: 'get', headers: PROBE_UA, followRedirects: true, muteHttpExceptions: true });
  const body1 = first.getContentText('UTF-8') || '';
  const cookies = cookiesFrom_(first.getAllHeaders ? first.getAllHeaders() : first.getHeaders());
  const csrf = probeCsrf_(body1);
  const fields = probeFormFields_(body1, 'bbsListFrm');
  const out = [
    `${name} → 1) 목록 페이지 HTTP ${first.getResponseCode()} · ${body1.length.toLocaleString()}자 · ${Date.now() - started}ms · 쿠키 이름: ${cookies.map(c => c.split('=')[0]).join(',') || '없음'} · CSRF 토큰 ${csrf.token ? '있음' : '없음'}(${csrf.header})`,
    '    bbsListFrm 칸: ' + (fields ? Object.keys(fields).map(k => `${k}=${String(fields[k]).slice(0, 24)}`).join(' , ') || '(칸 없음)' : '폼을 못 찾음')
  ];
  if (!fields) return out.join('\n');

  safeSleep_(1000);
  const headers = Object.assign({}, PROBE_UA, { 'X-Requested-With': 'XMLHttpRequest', Referer: MODU_LIST_PAGE });
  if (cookies.length) headers.Cookie = cookies.join('; ');
  if (csrf.token) headers[csrf.header] = csrf.token;
  const second = UrlFetchApp.fetch(MODU_LIST_DATA, { method: 'post', headers, payload: fields, followRedirects: true, muteHttpExceptions: true });
  const body2 = second.getContentText('UTF-8') || '';
  const type = String((second.getHeaders() || {})['Content-Type'] || '').split(';')[0];
  out.push(`    2) 목록 데이터 POST → HTTP ${second.getResponseCode()} · ${body2.length.toLocaleString()}자 · ${type}`);
  return out.concat(probeListSummary_(body2)).join('\n');
}

// 링크 모양만 뽑음(글자 36자 · 주소 80자까지). skip: 앞쪽 몇 개를 건너뜀(상단 메뉴가 앞을 차지함), max: 최대 개수
function probeAnchors_(body, skip, max) {
  const out = [];
  const re = /<a\s[^>]*?href\s*=\s*["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi;
  let match;
  let seen = 0;
  while ((match = re.exec(body)) && out.length < (max || 40)) {
    const text = match[2].replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 36);
    if (!text) continue;
    if (seen++ < (skip || 0)) continue;
    out.push(`    · ${match[1].slice(0, 80)} | ${text}`);
  }
  return out;
}

// 페이지 안 스크립트가 부르는 데이터 주소(ajax · fetch · .do)로 보이는 문자열. 목록을 스크립트로 그리는 화면인지 판단하는 근거
function probeAjax_(body) {
  const code = (body.match(/<script(?![^>]*\ssrc=)[^>]*>[\s\S]*?<\/script>/gi) || []).join('\n');
  const found = [];
  [
    /\burl\s*:\s*["'`]([^"'`\s]{3,})["'`]/g,
    /\$\.(?:ajax|post|get|getJSON)\(\s*["'`]([^"'`\s]{3,})["'`]/g,
    /\bfetch\(\s*["'`]([^"'`\s]{3,})["'`]/g,
    /["'`]((?:\/[\w\-.]+)+\.do(?:\?[^"'`\s]*)?)["'`]/g
  ].forEach(re => {
    let m;
    while ((m = re.exec(code))) found.push(m[1].slice(0, 100));
  });
  return found.filter((u, i) => found.indexOf(u) === i).slice(0, 12);
}

// 화면을 그리는 스크립트 주소와 데이터 요청으로 보이는 문자열을 모음
function probeEndpoints_(body) {
  const scripts = (body.match(/<script[^>]+src\s*=\s*["'][^"']+["']/gi) || [])
    .map(tag => tag.replace(/^[\s\S]*src\s*=\s*["']/i, '').replace(/["']$/, '').slice(0, 100))
    .slice(0, 8);
  const urls = (body.match(/["'`](\/[A-Za-z0-9_\-./]*(?:api|ajax|json|list|contest)[A-Za-z0-9_\-./?=&]*)["'`]/gi) || [])
    .map(s => s.slice(1, -1).slice(0, 100));
  const unique = urls.concat(probeAjax_(body)).filter((u, i, all) => all.indexOf(u) === i).slice(0, 15);
  return ['    스크립트: ' + (scripts.join(' , ') || '없음'), '    데이터 주소 흔적: ' + (unique.join(' , ') || '없음')];
}

function probeSources() {
  const lines = [];
  try {
    lines.push(probeModuList_());
  } catch (error) {
    lines.push(`모두의공모 후기 게시판(세션·CSRF 흐름) → 실패: ${error && error.message ? error.message : error}`);
  }
  PROBE_TARGETS.forEach(target => {
    safeSleep_(1000);
    const started = Date.now();
    try {
      const response = UrlFetchApp.fetch(target.url, { method: 'get', headers: PROBE_UA, followRedirects: true, muteHttpExceptions: true });
      const code = response.getResponseCode();
      const body = response.getContentText('UTF-8') || '';
      const type = String((response.getHeaders() || {})['Content-Type'] || '');
      let line = `${target.name} → HTTP ${code} · ${body.length.toLocaleString()}자 · ${type.split(';')[0]} · ${Date.now() - started}ms`;
      const rows = (body.match(/<tr[\s>]/gi) || []).length;
      const links = (body.match(/<a\s[^>]*href/gi) || []).length;
      const ajax = /\.ajax|\$\.ajax|fetch\(|XMLHttpRequest|\.json/i.test(body);
      const hint = code === 403 || /access denied|forbidden|차단/i.test(body.slice(0, 2000)) ? ' · 차단 의심' : '';
      line += ` · 표 행 ${rows} · 링크 ${links} · 스크립트 호출 흔적 ${ajax ? '있음' : '없음'}${hint}`;
      line += '\n    앞부분: ' + body.replace(/\s+/g, ' ').slice(0, 160);
      if (target.dump === 'endpoints') line += '\n' + probeEndpoints_(body).join('\n');
      lines.push(line);
    } catch (error) {
      lines.push(`${target.name} → 실패: ${error && error.message ? error.message : error}`);
    }
  });

  const report = lines.join('\n');
  console.log(report);
  try {
    // 소스마다 창을 따로 띄워 한 창에서 잘리지 않게 함 (전체는 실행 로그에도 남음)
    lines.forEach((text, index) => {
      SpreadsheetApp.getUi().alert(
        `새 소스 접근 확인 ${index + 1}/${lines.length}`,
        text.slice(0, 2400),
        SpreadsheetApp.getUi().ButtonSet.OK
      );
    });
  } catch (error) {
    // 편집기에서 실행하면 UI가 없을 수 있음 — 로그만
  }
  return report;
}

function saveDetailSamples() {
  const ss = ss_();
  const ui = SpreadsheetApp.getUi();
  const answer = ui.prompt(
    '진단: 상세 페이지 샘플 저장',
    '올콘ID를 쉼표로 넣으세요. 비우면 최근 상세 확인한 4건을 저장합니다.',
    ui.ButtonSet.OK_CANCEL
  );
  if (answer.getSelectedButton() !== ui.Button.OK) return;

  let ids = normalizeIds_(answer.getResponseText()).slice(0, 8);
  if (!ids.length) {
    const records = [];
    readExistingMaster_(ss).forEach(record => {
      const at = toDate_(record.detailCheckedAt);
      if (record.detailChecked === '확인' && at) records.push([at.getTime(), String(record.id)]);
    });
    ids = records.sort((a, b) => b[0] - a[0]).slice(0, 4).map(item => item[1]);
  }
  if (!ids.length) {
    ui.alert('저장할 공모전이 없습니다. 먼저 지금 수집을 실행하세요.');
    return;
  }

  const CHUNK = 45000;
  const rows = [];
  ids.forEach(id => {
    let html = '';
    let note = '';
    try {
      const response = UrlFetchApp.fetch(RADAR3.VIEW_URL + id, {
        method: 'get',
        headers: {
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/120 Safari/537.36',
          'Accept-Language': 'ko-KR,ko;q=0.9'
        },
        followRedirects: true,
        muteHttpExceptions: true
      });
      note = 'HTTP ' + response.getResponseCode();
      html = response.getContentText('UTF-8')
        .replace(/<script[\s\S]*?<\/script>/gi, '')
        .replace(/<style[\s\S]*?<\/style>/gi, '')
        .replace(/<svg[\s\S]*?<\/svg>/gi, '')
        .replace(/<!--[\s\S]*?-->/g, '')
        .replace(/[ \t]+/g, ' ')
        .replace(/\s*\n\s*/g, '\n');
    } catch (error) {
      note = '실패: ' + (error && error.message ? error.message : String(error));
    }

    let parsed = '';
    try {
      const detail = parseDetailHtml_(html);
      parsed = JSON.stringify({
        officialUrl: detail.officialUrl,
        detailTarget: detail.detailTarget,
        benefit: detail.benefit,
        aiInfo: detail.aiInfo,
        copyrightInfo: detail.copyrightInfo
      });
    } catch (error) {
      parsed = '파싱 실패: ' + error.message;
    }

    const chunks = [];
    for (let i = 0; i < html.length && chunks.length < 6; i += CHUNK) chunks.push(html.slice(i, i + CHUNK));
    rows.push([id, new Date(), note, html.length, parsed].concat(chunks));
    safeSleep_(500);
  });

  const width = Math.max.apply(null, rows.map(row => row.length));
  const sheet = getOrCreateSheet_('진단', ss);
  sheet.clear();
  const header = ['올콘ID', '저장시각', '응답', 'HTML 길이', '현재 파서 결과'];
  for (let i = header.length; i < width; i++) header.push('HTML ' + (i - 4));
  if (sheet.getMaxColumns() < width) sheet.insertColumnsAfter(sheet.getMaxColumns(), width - sheet.getMaxColumns());
  sheet.getRange(1, 1, 1, width).setValues([header]);
  sheet.getRange(2, 1, rows.length, width).setValues(
    rows.map(row => row.concat(new Array(width - row.length).fill('')))
  );
  ss.toast(`${rows.length}건 저장 — '진단' 탭`, '진단', 6);
}

function prepareRollbackToV30() {
  const ss = ss_();
  PropertiesService.getDocumentProperties().setProperty('CONTEST_RADAR_SCHEMA', '3.0');

  listSheetNames_().forEach(name => {
    const sheet = ss.getSheetByName(name);
    if (!sheet || sheet.getMaxColumns() < LIST_COL.APP) return;
    const range = sheet.getRange(1, LIST_COL.APP, sheet.getMaxRows(), 1);
    range.clearDataValidations();
    range.clearContent();
    range.setBackground(null);
  });

  const master = ss.getSheetByName(RADAR3.SHEETS.MASTER);
  if (master && master.getMaxColumns() >= MASTER_COL.MEMO_BASE) {
    master.showColumns(29, 4);
    const range = master.getRange(1, 29, master.getMaxRows(), 4);
    range.clearDataValidations();
    range.clearContent();
  }

  SpreadsheetApp.getUi().alert('되돌릴 준비가 끝났습니다. 이제 V3.0 코드를 붙여 넣고 저장하세요.');
}

/* =========================================================
 * 내 관심, 열 그룹, 트리거, 이메일, 로그
 * ======================================================= */

/* =========================================================
 * 탭 정리 (12-08) — 한 번만, 새 코드를 붙여 넣은 뒤 메뉴에서 실행
 *  지움  : 긴급 D1-5 · 오늘 마감 · 사진·영상 · 아이디어·마케팅 · 디자인·웹툰 · 문학·학술
 *          (전체 수집 · 앱 검색으로 모두 볼 수 있고, 긴급은 추천 탭의 D-Day 색 · 정렬이 대신함)
 *  지움  : 내 관심 · URL 직접검증 (비어 있을 때만 — EntryDeck이 대체)
 *  숨김  : 수집 상태 · 변경 감지 · 실행 로그 (합치지 않고 숨기기만 — 열 배치가 서로 달라 합치면 깨지기 쉬움)
 *  안전  : 지우기 전에 빠른 수집을 한 번 돌려 예전 탭의 '앱으로' 체크 · 메모를 거두고,
 *          남은 게 없는지 다시 확인한 뒤에만 지움. 하나라도 남아 있으면 아무것도 지우지 않음
 * ======================================================= */

function retireLegacyTabs() {
  const ui = SpreadsheetApp.getUi();
  const ss = ss_();
  const legacy = legacyListSheetNames_().filter(name => ss.getSheetByName(name));
  const emptyOnly = [RADAR3.SHEETS.WATCHLIST, RADAR3.SHEETS.MANUAL].filter(name => ss.getSheetByName(name));
  const hideNames = [RADAR3.SHEETS.HEALTH, RADAR3.SHEETS.CHANGES, RADAR3.SHEETS.LOGS]
    .filter(name => ss.getSheetByName(name) && !ss.getSheetByName(name).isSheetHidden());

  if (!legacy.length && !emptyOnly.length && !hideNames.length) {
    ui.alert('정리할 탭이 없습니다. 이미 정리되어 있습니다.');
    return;
  }

  const ok = ui.alert(
    '탭 정리',
    `지울 탭: ${legacy.concat(emptyOnly).join(', ') || '없음'}\n숨길 탭: ${hideNames.join(', ') || '없음'}\n\n` +
    '먼저 빠른 수집을 한 번 돌려 예전 탭의 체크 · 메모를 전체 수집으로 옮기고, 남은 게 없을 때만 지웁니다. 계속할까요?',
    ui.ButtonSet.YES_NO
  );
  if (ok !== ui.Button.YES) return;

  // 1) 예전 탭의 체크 · 메모 거두기 (수집 시작 때 scanAppTabs_ → 메모 · 큐 반영 → 전체 수집 다시 씀)
  runQuickCollection();

  // 2) 정말 다 거뒀는지 확인
  const problems = verifyLegacyHarvested_(ss, legacy);
  if (problems.length) {
    ui.alert('탭을 지우지 않았습니다', problems.join('\n') + '\n\n잠시 뒤 다시 실행해 주세요.', ui.ButtonSet.OK);
    return;
  }

  // 3) 지우기 · 숨기기
  const removed = [];
  const kept = [];
  legacy.forEach(name => {
    ss.deleteSheet(ss.getSheetByName(name));
    removed.push(name);
  });
  emptyOnly.forEach(name => {
    const sheet = ss.getSheetByName(name);
    if (sheet.getLastRow() >= 2 && sheet.getRange(2, 1, sheet.getLastRow() - 1, 1).getValues().some(row => String(row[0]).trim())) {
      kept.push(name);
    } else {
      ss.deleteSheet(sheet);
      removed.push(name);
    }
  });
  hideNames.forEach(name => ss.getSheetByName(name).hideSheet());
  ss.setActiveSheet(ss.getSheetByName(RADAR3.SHEETS.DASHBOARD));

  ui.alert(
    '탭 정리 완료',
    `지움: ${removed.join(', ') || '없음'}\n숨김: ${hideNames.join(', ') || '없음'}` +
    (kept.length ? `\n내용이 있어 남김: ${kept.join(', ')}` : '') +
    '\n\n숨긴 탭은 시트 하단 ≡(모든 시트) 또는 보기 > 숨긴 시트에서 다시 열 수 있습니다.',
    ui.ButtonSet.OK
  );
}

// 예전 탭에 아직 거두지 못한 메모 · 체크가 남아 있는지
function verifyLegacyHarvested_(ss, legacyNames) {
  const problems = [];
  const names = new Set(legacyNames);
  const scan = scanAppTabs_(ss).filter(tab => names.has(tab.layout.name));
  const existing = readExistingMaster_(ss);
  const memoEdits = findListMemoEdits_(existing, scan);
  if (memoEdits.size) problems.push(`옮기지 못한 메모 ${memoEdits.size}건`);

  const queue = readQueue_(ss);
  const missing = new Set();
  scan.forEach(tab => tab.rows.forEach(row => {
    if (row.check && !queue.byId.has(row.id)) missing.add(row.id);
  }));
  if (missing.size) problems.push(`앱 전송에 반영되지 않은 체크 ${missing.size}건`);
  return problems;
}

function collapseTechnicalColumns() {
  ss_().getSheets().forEach(sheet => {
    try {
      const group = sheet.getColumnGroup(10, 1);
      if (group) group.collapse();
    } catch (error) {}
  });
}

function expandTechnicalColumns() {
  ss_().getSheets().forEach(sheet => {
    try {
      sheet.expandAllColumnGroups();
    } catch (error) {}
  });
}

function installDailyTrigger() {
  removeContestRadarTriggers();
  const config = readConfig_();

  ScriptApp.newTrigger('runContestRadarV3')
    .timeBased()
    .everyDays(1)
    .atHour(config.triggerHour)
    .inTimezone(RADAR3.TZ)
    .create();

  SpreadsheetApp.getUi().alert(
    `매일 ${config.triggerHour}시 전후 자동 실행을 설정했습니다.`
  );
}

function removeContestRadarTriggers() {
  ScriptApp.getProjectTriggers()
    .filter(trigger =>
      ['runContestRadarV3', 'runContestRadar', 'runContestRadarV2']
        .includes(trigger.getHandlerFunction())
    )
    .forEach(trigger => ScriptApp.deleteTrigger(trigger));
}

function sendDigest_(items, config, warnings) {
  if (!items.length || !config.email) return;

  const rows = items.slice(0, 15).map(item => `
    <tr>
      <td style="padding:8px;border-bottom:1px solid #ddd">D-${item.dday}</td>
      <td style="padding:8px;border-bottom:1px solid #ddd">${escapeHtml_(item.field)}</td>
      <td style="padding:8px;border-bottom:1px solid #ddd"><a href="${item.url}">${escapeHtml_(item.title)}</a></td>
      <td style="padding:8px;border-bottom:1px solid #ddd">${escapeHtml_(item.host)}</td>
      <td style="padding:8px;border-bottom:1px solid #ddd">${escapeHtml_(item.sourceLabels)}</td>
    </tr>
  `).join('');

  const warningHtml = warnings.length
    ? `<p style="color:#a00"><strong>수집 경고:</strong> ${escapeHtml_(warnings.join(' | '))}</p>`
    : '';

  MailApp.sendEmail({
    to: config.email,
    subject: `[공모전 레이더 V3] 신규 추천 ${items.length}건`,
    htmlBody: `
      <div style="font-family:Arial,'Noto Sans KR',sans-serif">
        <h2>새로운 추천 공모전 ${items.length}건</h2>
        ${warningHtml}
        <table style="border-collapse:collapse;width:100%">
          <thead><tr>
            <th>마감</th><th>분야</th><th>제목</th><th>주최</th><th>발견소스</th>
          </tr></thead>
          <tbody>${rows}</tbody>
        </table>
      </div>`,
    body: `새로운 추천 공모전 ${items.length}건이 있습니다.`
  });
}

function sendTestEmail() {
  const config = readConfig_();
  if (!config.email) {
    SpreadsheetApp.getUi().alert('설정 탭에 알림 이메일을 입력해 주세요.');
    return;
  }

  MailApp.sendEmail(
    config.email,
    '[공모전 레이더 V3] 테스트',
    '이메일 알림 설정이 정상입니다.'
  );
}

function logRun_(status, data, runtime, message) {
  try {
    const sheet = ss_().getSheetByName(RADAR3.SHEETS.LOGS);
    sheet.appendRow([
      new Date(), status,
      data.fetched || 0, data.urgent || 0, data.recommended || 0,
      data.today || 0, data.review || 0, data.newRecommended || 0,
      data.changes || 0, runtime.requestCount || 0, runtime.detailCount || 0,
      Number(((Date.now() - runtime.started) / 1000).toFixed(2)),
      message
    ]);
  } catch (error) {}
}

/* =========================================================
 * 유틸
 * ======================================================= */

// 웹 앱(doGet)에서도 같은 시트를 열기 위한 진입점
function ss_() {
  let ss = null;
  try {
    ss = SpreadsheetApp.getActiveSpreadsheet();
  } catch (error) {}
  if (ss) return ss;

  const id = PropertiesService.getScriptProperties().getProperty('SPREADSHEET_ID');
  if (id) return SpreadsheetApp.openById(id);
  throw new Error('스프레드시트를 열 수 없습니다. README의 "웹 앱에서 시트를 못 열 때"를 보세요.');
}

function rememberSpreadsheetId_(ss) {
  try {
    const props = PropertiesService.getScriptProperties();
    const id = ss.getId();
    if (props.getProperty('SPREADSHEET_ID') !== id) props.setProperty('SPREADSHEET_ID', id);
  } catch (error) {}
}

function checkboxRule_() {
  return SpreadsheetApp.newDataValidation().requireCheckbox().build();
}

function ensureGridSize_(sheet, rows, columns) {
  if (sheet.getMaxRows() < rows) {
    sheet.insertRowsAfter(sheet.getMaxRows(), rows - sheet.getMaxRows());
  }
  if (sheet.getMaxColumns() < columns) {
    sheet.insertColumnsAfter(sheet.getMaxColumns(), columns - sheet.getMaxColumns());
  }
}

function clearDataRows_(sheet, columns) {
  const lastRow = Math.max(sheet.getLastRow(), 2);
  if (lastRow >= 2) {
    sheet.getRange(2, 1, lastRow - 1, columns)
      .clearContent()
      .setBackground('#FFFFFF');
  }
}

function readKeyValueBlock_(sheet, startRow, keyColumn, rowCount) {
  const result = {};
  if (!sheet) return result;

  sheet.getRange(startRow, keyColumn, rowCount, 2)
    .getValues()
    .forEach(([key, value]) => {
      if (key !== '') result[String(key).trim()] = value;
    });

  return result;
}

function findHeaderIndex_(headers, candidates) {
  for (const candidate of candidates) {
    const index = headers.indexOf(candidate);
    if (index >= 0) return index;
  }
  return -1;
}

function extractTitle_(html) {
  let text = String(html || '');
  text = text.replace(/<br\s*\/?>[\s\S]*$/i, '');
  text = text.replace(/<span[\s\S]*?<\/span>/gi, '');
  return cleanText_(text);
}

function cleanText_(value) {
  return decodeEntities_(
    String(value || '')
      .replace(/<script[\s\S]*?<\/script>/gi, ' ')
      .replace(/<style[\s\S]*?<\/style>/gi, ' ')
      .replace(/<[^>]+>/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
  );
}

function decodeEntities_(text) {
  const map = {
    '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"',
    '&#39;': "'", '&nbsp;': ' ', '&middot;': '·', '&bull;': '•'
  };

  return String(text)
    .replace(/&(amp|lt|gt|quot|#39|nbsp|middot|bull);/g, match => map[match] || match)
    .replace(/&#(\d+);/g, (_, number) => String.fromCharCode(Number(number)));
}

function normalizeText_(value) {
  return String(value || '')
    .toLowerCase()
    .replace(/\s+/g, '')
    .replace(/[•ㆍ]/g, '·');
}

function escapeRegex_(text) {
  return String(text).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function parseDateValue_(value) {
  if (!value) return null;
  if (Object.prototype.toString.call(value) === '[object Date]') {
    return dateOnly_(value);
  }

  const match = cleanText_(value)
    .match(/(\d{2,4})[.\-/](\d{1,2})[.\-/](\d{1,2})/);

  return match ? makeDate_(match[1], match[2], match[3]) : null;
}

// 시트에서 읽은 날짜 · 날짜시각(Date 또는 'yyyy-mm-dd hh:mm' 글자) → Date
function toDate_(value) {
  if (!value) return null;
  if (Object.prototype.toString.call(value) === '[object Date]') {
    return isNaN(value.getTime()) ? null : value;
  }
  const match = String(value).trim()
    .match(/^(\d{4})[.\-/](\d{1,2})[.\-/](\d{1,2})(?:[ T](\d{1,2}):(\d{2})(?::(\d{2}))?)?/);
  if (!match) return null;
  const date = new Date(
    Number(match[1]), Number(match[2]) - 1, Number(match[3]),
    Number(match[4] || 0), Number(match[5] || 0), Number(match[6] || 0)
  );
  return isNaN(date.getTime()) ? null : date;
}

function makeDate_(year, month, day) {
  let y = Number(year);
  if (y < 100) y += 2000;

  const date = new Date(y, Number(month) - 1, Number(day));
  return isNaN(date.getTime()) ? null : dateOnly_(date);
}

function dateOnly_(date) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

function addDays_(date, days) {
  const result = new Date(date);
  result.setDate(result.getDate() + Number(days));
  return dateOnly_(result);
}

function dateDiffDays_(from, to) {
  return Math.round(
    (dateOnly_(to).getTime() - dateOnly_(from).getTime()) / 86400000
  );
}

function formatDday_(dday) {
  if (dday === null || dday === undefined || dday === '') return '미확인';
  if (Number(dday) === 0) return '오늘';
  return 'D-' + Number(dday);
}

function formatDateForCompare_(value) {
  if (!value) return '';
  const date = Object.prototype.toString.call(value) === '[object Date]'
    ? value
    : parseDateValue_(value);
  return date
    ? Utilities.formatDate(date, RADAR3.TZ, 'yyyy-MM-dd')
    : String(value);
}

function isoDate_(value) {
  const date = toDate_(value);
  return date ? Utilities.formatDate(date, RADAR3.TZ, 'yyyy-MM-dd') : null;
}

function isoDateTime_(value) {
  const date = toDate_(value);
  return date ? Utilities.formatDate(date, RADAR3.TZ, "yyyy-MM-dd'T'HH:mm:ssXXX") : null;
}

function nullLast_(value) {
  return value === null || value === undefined || value === ''
    ? 9999
    : Number(value);
}

function unique_(array) {
  return array.filter((value, index) => array.indexOf(value) === index);
}

function shorten_(text, maxLength) {
  const value = cleanText_(text);
  return value.length > maxLength
    ? value.slice(0, maxLength - 1) + '…'
    : value;
}

function clamp_(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

function numOr_(value, fallback) {
  if (value === '' || value === null || value === undefined) return fallback;
  const number = Number(value);
  return isNaN(number) ? fallback : number;
}

function toBool_(value, fallback) {
  if (typeof value === 'boolean') return value;
  if (value === '' || value === null || value === undefined) return fallback;
  return /^(true|1|yes|y|예|사용)$/i.test(String(value).trim());
}

function escapeFormulaString_(value) {
  return String(value || '').replace(/"/g, '""');
}

function escapeHtml_(value) {
  return String(value == null ? '' : value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}
