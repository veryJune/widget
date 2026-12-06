/**
 * @OnlyCurrentDoc
 */

/**
 * ALL-CON CONTEST RADAR V3
 *
 * 안정성 설계
 * 1) t=1 대학생·일반인 + t=3 청소년 목록을 함께 수집
 * 2) 올콘 ID 기준 중복 제거
 * 3) 소스별 최대 페이지·전체 요청 수·실행시간 예산 제한
 * 4) 요청 사이 지연 및 오류 시 지수형 재시도
 * 5) 상세 페이지는 신규·긴급·정보부족 항목만 제한적으로 보강
 * 6) Document Lock으로 중복 실행 차단
 * 7) 응답 구조·수집량 급감·부분 수집을 건강도 경고로 기록
 * 8) 과거 데이터와 변경 이력 보존
 */

const RADAR3 = {
  VERSION: '3.0',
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
    MASTER: '전체 수집',
    HEALTH: '수집 상태',
    CHANGES: '변경 감지',
    MANUAL: 'URL 직접검증',
    SETTINGS: '설정',
    LOGS: '실행 로그'
  },

  LIST_HEADERS: [
    'D-Day', '진행상황', '활동분야', '제목', '주최', '주최등급', '응모대상',
    '접수마감', '원문', '상금·혜택', 'AI 조건', '주요키워드', '추천점수',
    '신규', '발견소스', '상세확인', '최초발견', '최종확인', '메모', '올콘ID'
  ],

  MASTER_HEADERS: [
    'D-Day', '분류결과', '진행상황', '활동분야', '제목', '주최', '주최등급',
    '응모대상', '접수마감', '상금·혜택', 'AI 조건', '저작권 주의',
    '제외·검토사유', '주요키워드', '추천점수', '신규', '발견소스',
    '상세확인', '최초발견', '최종확인', '원문링크', '원본카테고리',
    '원본상태', '주최판단근거', '상세요약', '메모', '데이터해시', '올콘ID'
  ]
};

/* =========================================================
 * 메뉴
 * ======================================================= */

function onOpen() {
  SpreadsheetApp.getUi()
    .createMenu('공모전 레이더')
    .addItem('V3 업그레이드·첫 수집', 'upgradeContestRadarV3')
    .addItem('지금 수집', 'runContestRadarV3')
    .addItem('빠른 수집만', 'runQuickCollection')
    .addSeparator()
    .addItem('선택 공모전 → 내 관심에 추가', 'addSelectedContestToWatchlist')
    .addItem('URL 직접검증 실행', 'verifyManualUrls')
    .addSeparator()
    .addItem('기술 열 모두 접기', 'collapseTechnicalColumns')
    .addItem('기술 열 모두 펼치기', 'expandTechnicalColumns')
    .addSeparator()
    .addItem('매일 자동 실행 설정', 'installDailyTrigger')
    .addItem('자동 실행 해제', 'removeContestRadarTriggers')
    .addItem('테스트 이메일', 'sendTestEmail')
    .addToUi();
}

function upgradeContestRadarV3() {
  runContestRadarV3();
}

function runQuickCollection() {
  runContestRadarV3({ quickMode: true });
}

/* =========================================================
 * 메인 실행
 * ======================================================= */

function runContestRadarV3(options) {
  options = options || {};
  const lock = LockService.getDocumentLock();

  if (!lock || !lock.tryLock(5000)) {
    SpreadsheetApp.getActive().toast(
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
    const existing = readExistingMaster_();
    const isFirstRun = existing.size === 0;

    ensureV3Structure_();
    const config = readConfig_();
    runtime.config = config;

    const fetchResult = fetchAllSources_(config, runtime);
    let normalized = fetchResult.rows
      .map(row => normalizeContest_(row, config, new Date()))
      .filter(Boolean);

    if (!runtime.quickMode && config.detailEnrichmentEnabled) {
      normalized = enrichSelectedDetails_(
        normalized, existing, config, runtime
      );
    }

    const collections = buildCollections_(
      normalized, existing, new Date(), isFirstRun, config
    );

    const changes = detectChanges_(collections.all, existing);

    writeMaster_(collections.all);
    writeListSheet_(RADAR3.SHEETS.URGENT, collections.urgent);
    writeListSheet_(RADAR3.SHEETS.RECOMMENDED, collections.recommended);
    writeListSheet_(RADAR3.SHEETS.PHOTO_VIDEO, collections.byField['사진·영상'] || []);
    writeListSheet_(RADAR3.SHEETS.IDEA, collections.byField['아이디어·창업·마케팅·네이밍'] || []);
    writeListSheet_(RADAR3.SHEETS.DESIGN, collections.byField['디자인·그림·웹툰'] || []);
    writeListSheet_(RADAR3.SHEETS.LITERATURE, collections.byField['문학·학술'] || []);
    writeListSheet_(RADAR3.SHEETS.TODAY, collections.today);
    writeListSheet_(RADAR3.SHEETS.REVIEW, collections.review);
    appendChanges_(changes);
    writeHealth_(runtime, fetchResult, normalized.length, changes.length);
    refreshDashboard_(collections, runtime, changes.length);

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

    const status = runtime.warnings.length ? 'WARNING' : 'SUCCESS';
    logRun_(
      status,
      result,
      runtime,
      runtime.warnings.length
        ? runtime.warnings.join(' | ')
        : '정상 완료'
    );

    SpreadsheetApp.getActive().toast(
      `수집 ${result.fetched} · 긴급 ${result.urgent} · 추천 ${result.recommended} · 상세 ${runtime.detailCount}`,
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
    .replace(/^\uFEFF/, '')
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

  const resultMap = new Map(items.map(item => [item.id, item]));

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
        detailCheckedAt: new Date()
      });

      // 상세 대상이 더 정확하면 갱신
      if (detail.detailTarget) {
        item.target = detail.detailTarget;
        const targetResult = evaluateTarget_(item.target, config);
        item.targetAllowed = targetResult.allowed;
        item.targetReview = targetResult.review;
      }

      runtime.detailCount++;
      safeSleep_(config.detailRequestDelayMs);
    } catch (error) {
      item.detailChecked = '실패';
      item.detailError = error.message || String(error);
      runtime.warnings.push(`상세 ${item.id} 확인 실패`);
    }
  }

  return Array.from(resultMap.values());
}

function shouldEnrichDetail_(item, existing, config) {
  const old = existing.get(item.id);
  const isNew = !old;
  const urgent = item.dday !== null && item.dday >= 0 &&
    item.dday <= config.detailDdayThreshold;
  const missingInfo = !item.target || item.target === '미확인' ||
    !item.endDate || item.hostGrade === '검토';
  const keywordHit = /(ai|인공지능|생성형|영상|사진|디자인|숏폼)/i.test(
    `${item.title} ${item.keywords}`
  );

  return isNew || urgent || missingInfo || keywordHit;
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

function parseDetailHtml_(html) {
  const text = cleanText_(html);
  const compact = text.replace(/\s+/g, ' ').trim();

  const detailTarget = extractLabelValue_(compact, [
    '응모대상', '참가대상', '지원자격'
  ], [
    '시상내역', '시상', '접수기간', '접수방법', '분야', '홈페이지'
  ]);

  const benefit = extractLabelValue_(compact, [
    '시상내역', '시상', '상금', '혜택'
  ], [
    '접수방법', '응모대상', '문의', '홈페이지', '주최'
  ]);

  const aiInfo = extractAiInfo_(compact);
  const copyrightInfo = extractCopyrightInfo_(compact);

  return {
    detailTarget: normalizeTargetText_(detailTarget),
    benefit: shorten_(benefit, 220),
    aiInfo: shorten_(aiInfo, 220),
    copyrightInfo: shorten_(copyrightInfo, 220),
    detailSummary: shorten_(
      [detailTarget, benefit, aiInfo, copyrightInfo]
        .filter(Boolean)
        .join(' | '),
      600
    )
  };
}

function extractLabelValue_(text, labels, stopLabels) {
  for (const label of labels) {
    const start = text.indexOf(label);
    if (start < 0) continue;

    const after = text.slice(start + label.length);
    let end = Math.min(after.length, 500);

    stopLabels.forEach(stop => {
      const index = after.indexOf(stop);
      if (index >= 0 && index < end) end = index;
    });

    const value = after.slice(0, end)
      .replace(/^[:\s]+/, '')
      .trim();

    if (value) return value;
  }
  return '';
}

function extractAiInfo_(text) {
  const patterns = [
    /.{0,80}(생성형\s*AI|인공지능|AI\s*활용).{0,180}/i,
    /.{0,80}(AI\s*사용|AI\s*제작).{0,180}/i
  ];
  for (const pattern of patterns) {
    const match = text.match(pattern);
    if (match) return match[0].trim();
  }
  return '';
}

function extractCopyrightInfo_(text) {
  const patterns = [
    /.{0,80}(저작권|저작재산권|사용권|소유권|귀속).{0,220}/i,
    /.{0,80}(초상권|저작물).{0,220}/i
  ];
  for (const pattern of patterns) {
    const match = text.match(pattern);
    if (match) return match[0].trim();
  }
  return '';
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
  const targetResult = evaluateTarget_(target, config);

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
  if (!targetResult.allowed) reasons.push(targetResult.reason);
  if (hostTrust.grade === '검토') reasons.push('주최 신뢰도 확인 필요');

  const score =
    (field ? field.score : 0) +
    keywordMatches.reduce((sum, item) => sum + item.score, 0) +
    deadline.score +
    hostTrust.score +
    (targetResult.allowed ? 25 : 0);

  const today = fieldStatusOk && targetResult.allowed && dday === 0;
  const baseEligible =
    fieldStatusOk &&
    targetResult.allowed &&
    dday !== null &&
    dday >= 1 &&
    dday <= config.maxDday;

  const reviewCandidate =
    fieldStatusOk &&
    dday !== null &&
    dday >= 1 &&
    dday <= config.maxDday &&
    (
      (targetResult.review && config.reviewUnknownTarget) ||
      hostTrust.grade === '검토'
    );

  return {
    id,
    title,
    host,
    hostGrade: hostTrust.grade,
    hostReason: hostTrust.reason,
    target: target || '미확인',
    targetAllowed: targetResult.allowed,
    targetReview: targetResult.review,
    startDate: dates.start,
    endDate: dates.end,
    dday,
    status: statusResult.display,
    field: field ? field.name : '기타',
    fieldRank: field ? field.rank : 99,
    keywords: keywordMatches.map(item => item.word).join(', '),
    score,
    band: deadline.band,
    today,
    baseEligible,
    reviewCandidate,
    reason: reasons.join(' / '),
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
    detailChecked: '미확인',
    detailCheckedAt: ''
  };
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

    // 상세 페이지에서 대상 정보가 갱신된 경우 최종 판정 재계산
    const finalTarget = evaluateTarget_(record.target, config);
    record.targetAllowed = finalTarget.allowed;
    record.targetReview = finalTarget.review;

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

  all.sort((a, b) =>
    nullLast_(a.dday) - nullLast_(b.dday) ||
    a.fieldRank - b.fieldRank ||
    b.score - a.score
  );

  return { all, urgent, recommended, today, review, byField };
}

function detectChanges_(items, existing) {
  const changes = [];
  const now = new Date();

  items.forEach(item => {
    const old = existing.get(item.id);
    if (!old || !old.dataHash || old.dataHash === item.dataHash) return;

    [
      ['제목', old.title, item.title],
      ['주최', old.host, item.host],
      ['응모대상', old.target, item.target],
      ['접수마감', formatDateForCompare_(old.endDate), formatDateForCompare_(item.endDate)],
      ['진행상황', old.status, item.status],
      ['상금·혜택', old.benefit, item.benefit],
      ['AI 조건', old.aiInfo, item.aiInfo]
    ].forEach(([field, before, after]) => {
      if (String(before || '') !== String(after || '')) {
        changes.push({
          detectedAt: now,
          id: item.id,
          title: item.title,
          field,
          before: before || '',
          after: after || '',
          url: item.url
        });
      }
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
 * 수동 URL 검증
 * ======================================================= */

function verifyManualUrls() {
  ensureV3Structure_();

  const sheet = SpreadsheetApp.getActive().getSheetByName(RADAR3.SHEETS.MANUAL);
  const lastRow = sheet.getLastRow();
  if (lastRow < 2) {
    SpreadsheetApp.getUi().alert('A열에 올콘 상세 URL을 입력해 주세요.');
    return;
  }

  const config = readConfig_();
  const urls = sheet.getRange(2, 1, lastRow - 1, 1)
    .getDisplayValues()
    .flat();

  const master = readExistingMaster_();
  const output = [];

  urls.forEach(url => {
    const id = extractContestIdFromUrl_(url);
    if (!id) {
      output.push(['URL 형식 오류', '', '', '', '', '', new Date()]);
      return;
    }

    try {
      const detail = fetchContestDetailWithRetry_(
        id, config, { requestCount: 0 }
      );
      const exists = master.has(id);
      const targetResult = evaluateTarget_(detail.detailTarget || '', config);

      output.push([
        exists ? '기존 수집됨' : '누락 가능',
        id,
        detail.detailTarget || '미확인',
        targetResult.allowed ? '허용 대상' : '대상 확인 필요',
        detail.benefit || '',
        detail.aiInfo || '',
        new Date()
      ]);
    } catch (error) {
      output.push([
        '상세 확인 실패', id, '', '', '', error.message || String(error), new Date()
      ]);
    }

    safeSleep_(config.detailRequestDelayMs);
  });

  sheet.getRange(2, 2, output.length, 7).setValues(output);
}

function extractContestIdFromUrl_(url) {
  const match = String(url || '').match(/\/view\/contest\/(\d+)/);
  return match ? match[1] : '';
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

/* =========================================================
 * 출력
 * ======================================================= */

function writeListSheet_(sheetName, items) {
  const sheet = SpreadsheetApp.getActive().getSheetByName(sheetName);
  clearDataRows_(sheet, RADAR3.LIST_HEADERS.length);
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
    item.id
  ]);

  sheet.getRange(2, 1, rows.length, rows[0].length).setValues(rows);

  const formulas = items.map(item => [
    `=HYPERLINK("${escapeFormulaString_(item.url)}","열기")`
  ]);
  sheet.getRange(2, 9, formulas.length, 1).setFormulas(formulas);

  applyListFormatting_(sheet, items.length);
}

function writeMaster_(items) {
  const sheet = SpreadsheetApp.getActive().getSheetByName(RADAR3.SHEETS.MASTER);
  clearDataRows_(sheet, RADAR3.MASTER_HEADERS.length);
  if (!items.length) return;

  const rows = items.map(item => [
    formatDday_(item.dday),
    item.classification || '제외',
    item.status,
    item.field,
    item.title,
    item.host,
    item.hostGrade,
    item.target,
    item.endDate || '',
    item.benefit || '',
    item.aiInfo || '',
    item.copyrightInfo || '',
    item.reason,
    item.keywords,
    item.score,
    item.isNew,
    item.sourceLabels,
    item.detailChecked,
    item.firstSeen,
    item.lastSeen,
    item.url,
    item.rawCategory,
    item.rawStatus,
    item.hostReason,
    item.detailSummary || '',
    item.memo || '',
    item.dataHash,
    item.id
  ]);

  sheet.getRange(2, 1, rows.length, rows[0].length).setValues(rows);
}

function writeHealth_(runtime, fetchResult, normalizedCount, changeCount) {
  const sheet = SpreadsheetApp.getActive().getSheetByName(RADAR3.SHEETS.HEALTH);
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

  const sheet = SpreadsheetApp.getActive().getSheetByName(RADAR3.SHEETS.CHANGES);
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

function refreshDashboard_(collections, runtime, changeCount) {
  const sheet = SpreadsheetApp.getActive().getSheetByName(RADAR3.SHEETS.DASHBOARD);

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
    (runtime.warnings.length ? ` · 경고 ${runtime.warnings.length}건` : '')
  );
}

/* =========================================================
 * 시트 구조
 * ======================================================= */

function ensureV3Structure_() {
  const ss = SpreadsheetApp.getActive();
  ss.setSpreadsheetTimeZone(RADAR3.TZ);

  ensureSettingsSheet_();
  setupDashboard_(getOrCreateSheet_(RADAR3.SHEETS.DASHBOARD));

  [
    [RADAR3.SHEETS.URGENT, '#B84A3A'],
    [RADAR3.SHEETS.RECOMMENDED, '#2F5D8A'],
    [RADAR3.SHEETS.PHOTO_VIDEO, '#356B73'],
    [RADAR3.SHEETS.IDEA, '#6C5B7B'],
    [RADAR3.SHEETS.DESIGN, '#755A43'],
    [RADAR3.SHEETS.LITERATURE, '#65734A'],
    [RADAR3.SHEETS.TODAY, '#A43F3F'],
    [RADAR3.SHEETS.REVIEW, '#7A6B4E']
  ].forEach(([name, color]) => {
    setupListSheet_(getOrCreateSheet_(name), color);
  });

  setupWatchlist_(getOrCreateSheet_(RADAR3.SHEETS.WATCHLIST));
  setupMasterSheet_(getOrCreateSheet_(RADAR3.SHEETS.MASTER));
  setupHealthSheet_(getOrCreateSheet_(RADAR3.SHEETS.HEALTH));
  setupChangesSheet_(getOrCreateSheet_(RADAR3.SHEETS.CHANGES));
  setupManualSheet_(getOrCreateSheet_(RADAR3.SHEETS.MANUAL));
  setupLogSheet_(getOrCreateSheet_(RADAR3.SHEETS.LOGS));
  orderSheets_();

  PropertiesService.getDocumentProperties()
    .setProperty('CONTEST_RADAR_SCHEMA', RADAR3.VERSION);
}

function getOrCreateSheet_(name) {
  const ss = SpreadsheetApp.getActive();
  return ss.getSheetByName(name) || ss.insertSheet(name);
}

function setupListSheet_(sheet, tabColor) {
  ensureGridSize_(sheet, 2500, RADAR3.LIST_HEADERS.length);

  sheet.getRange(1, 1, 1, RADAR3.LIST_HEADERS.length)
    .setValues([RADAR3.LIST_HEADERS])
    .setBackground('#2F5D8A')
    .setFontColor('#FFFFFF')
    .setFontWeight('bold')
    .setHorizontalAlignment('center')
    .setVerticalAlignment('middle')
    .setWrap(true);

  sheet.setFrozenRows(1);
  sheet.setTabColor(tabColor);
  sheet.setRowHeight(1, 34);

  const widths = [
    72, 100, 190, 420, 220, 95, 185, 105, 65, 190,
    190, 180, 80, 70, 120, 90, 125, 125, 220, 90
  ];
  widths.forEach((width, index) => sheet.setColumnWidth(index + 1, width));

  sheet.getRange('H2:H2500').setNumberFormat('yyyy-mm-dd');
  sheet.getRange('Q2:R2500').setNumberFormat('yyyy-mm-dd hh:mm');
  sheet.getRange('A2:T2500').setWrap(true).setVerticalAlignment('middle');

  sheet.setColumnGroupControlPosition(
    SpreadsheetApp.GroupControlTogglePosition.AFTER
  );
  sheet.getRange(1, 1, sheet.getMaxRows(), sheet.getMaxColumns())
    .shiftColumnGroupDepth(-8);

  // J:T는 상세·기술 정보
  sheet.getRange(1, 10, sheet.getMaxRows(), 11)
    .shiftColumnGroupDepth(1);

  try {
    const group = sheet.getColumnGroup(10, 1);
    if (group) group.collapse();
  } catch (error) {}
}

function setupMasterSheet_(sheet) {
  ensureGridSize_(sheet, 5000, RADAR3.MASTER_HEADERS.length);

  sheet.getRange(1, 1, 1, RADAR3.MASTER_HEADERS.length)
    .setValues([RADAR3.MASTER_HEADERS])
    .setBackground('#34495E')
    .setFontColor('#FFFFFF')
    .setFontWeight('bold')
    .setHorizontalAlignment('center')
    .setWrap(true);

  sheet.setFrozenRows(1);
  sheet.setTabColor('#566573');
  sheet.getRange('I2:I5000').setNumberFormat('yyyy-mm-dd');
  sheet.getRange('S2:T5000').setNumberFormat('yyyy-mm-dd hh:mm');
  sheet.getRange('A2:AB5000').setWrap(true).setVerticalAlignment('middle');
}

function setupDashboard_(sheet) {
  ensureGridSize_(sheet, 50, 16);
  sheet.getRange('A1:P50').breakApart();
  sheet.clear();

  sheet.getRange('A1:P2').merge()
    .setValue('ALL-CON CONTEST RADAR V3')
    .setBackground('#172A3A')
    .setFontColor('#FFFFFF')
    .setFontWeight('bold')
    .setFontSize(16);

  sheet.getRange('A3:P3').merge()
    .setValue('다중 소스 수집, 누락 감시, 상세정보 제한 조회, 과부하 방지 기능이 적용된 개인용 공모전 레이더입니다.')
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

function setupManualSheet_(sheet) {
  ensureGridSize_(sheet, 500, 8);

  sheet.getRange('A1:H1').setValues([[
    '올콘 상세 URL 입력', '판정', '올콘ID', '응모대상',
    '대상 적합성', '상금·혜택', 'AI 조건·오류', '확인시각'
  ]])
    .setBackground('#117864')
    .setFontColor('#FFFFFF')
    .setFontWeight('bold');

  sheet.getRange('H2:H500').setNumberFormat('yyyy-mm-dd hh:mm:ss');
  sheet.setFrozenRows(1);
  sheet.setTabColor('#117864');
}

function setupWatchlist_(sheet) {
  const headers = [
    '상태', '관심도', '추가일', 'D-Day', '활동분야', '제목',
    '주최', '주최등급', '접수마감', '원문', '아이디어·메모',
    '다음 행동', '올콘ID'
  ];

  ensureGridSize_(sheet, 1000, headers.length);
  sheet.getRange(1, 1, 1, headers.length)
    .setValues([headers])
    .setBackground('#476B5D')
    .setFontColor('#FFFFFF')
    .setFontWeight('bold');

  sheet.getRange('A2:A1000').setDataValidation(
    SpreadsheetApp.newDataValidation()
      .requireValueInList(
        ['검토', '참가 결정', '기획 중', '제작 중', '제출 완료', '보류'],
        true
      ).build()
  );
  sheet.getRange('B2:B1000').setDataValidation(
    SpreadsheetApp.newDataValidation()
      .requireValueInList(['상', '중', '하'], true)
      .build()
  );

  sheet.setFrozenRows(1);
  sheet.setTabColor('#476B5D');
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

function ensureSettingsSheet_() {
  const sheet = getOrCreateSheet_(RADAR3.SHEETS.SETTINGS);
  const currentVersion = PropertiesService.getDocumentProperties()
    .getProperty('CONTEST_RADAR_SCHEMA');

  if (
    currentVersion === RADAR3.VERSION &&
    sheet.getRange('A4').getValue() === '수집·안정성 설정'
  ) {
    return;
  }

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

  const defaults = [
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
    ['첫 실행 신규 알림', false, '최초 전체 수집도 NEW 처리할지']
  ];

  const rows = defaults.map(row => [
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

function defaultHostPatterns_() {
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

function orderSheets_() {
  const order = [
    RADAR3.SHEETS.DASHBOARD,
    RADAR3.SHEETS.URGENT,
    RADAR3.SHEETS.RECOMMENDED,
    RADAR3.SHEETS.PHOTO_VIDEO,
    RADAR3.SHEETS.IDEA,
    RADAR3.SHEETS.DESIGN,
    RADAR3.SHEETS.LITERATURE,
    RADAR3.SHEETS.TODAY,
    RADAR3.SHEETS.REVIEW,
    RADAR3.SHEETS.WATCHLIST,
    RADAR3.SHEETS.HEALTH,
    RADAR3.SHEETS.CHANGES,
    RADAR3.SHEETS.MANUAL,
    RADAR3.SHEETS.MASTER,
    RADAR3.SHEETS.SETTINGS,
    RADAR3.SHEETS.LOGS
  ];

  const ss = SpreadsheetApp.getActive();
  order.forEach((name, index) => {
    const sheet = ss.getSheetByName(name);
    if (!sheet) return;
    ss.setActiveSheet(sheet);
    ss.moveActiveSheet(index + 1);
  });
  ss.setActiveSheet(ss.getSheetByName(RADAR3.SHEETS.DASHBOARD));
}

/* =========================================================
 * 설정 읽기 및 기존 데이터
 * ======================================================= */

function readConfig_() {
  const sheet = SpreadsheetApp.getActive().getSheetByName(RADAR3.SHEETS.SETTINGS);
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
    fields,
    keywords,
    hostPatterns
  };
}

function readExistingMaster_() {
  const sheet = SpreadsheetApp.getActive().getSheetByName(RADAR3.SHEETS.MASTER);
  const map = new Map();
  if (!sheet || sheet.getLastRow() < 2) return map;

  const lastColumn = sheet.getLastColumn();
  const headers = sheet.getRange(1, 1, 1, lastColumn)
    .getDisplayValues()[0]
    .map(value => String(value).trim());

  const indexes = {
    id: findHeaderIndex_(headers, ['올콘ID', 'ID']),
    firstSeen: findHeaderIndex_(headers, ['최초발견', '최초 발견']),
    memo: findHeaderIndex_(headers, ['메모']),
    hash: findHeaderIndex_(headers, ['데이터해시']),
    title: findHeaderIndex_(headers, ['제목']),
    host: findHeaderIndex_(headers, ['주최']),
    target: findHeaderIndex_(headers, ['응모대상']),
    endDate: findHeaderIndex_(headers, ['접수마감']),
    status: findHeaderIndex_(headers, ['진행상황']),
    benefit: findHeaderIndex_(headers, ['상금·혜택']),
    aiInfo: findHeaderIndex_(headers, ['AI 조건'])
  };

  if (indexes.id < 0) return map;

  const values = sheet.getRange(
    2, 1, sheet.getLastRow() - 1, lastColumn
  ).getValues();

  values.forEach(row => {
    const id = String(row[indexes.id] || '').trim();
    if (!id) return;

    map.set(id, {
      firstSeen: indexes.firstSeen >= 0 ? row[indexes.firstSeen] : '',
      memo: indexes.memo >= 0 ? row[indexes.memo] : '',
      dataHash: indexes.hash >= 0 ? row[indexes.hash] : '',
      title: indexes.title >= 0 ? row[indexes.title] : '',
      host: indexes.host >= 0 ? row[indexes.host] : '',
      target: indexes.target >= 0 ? row[indexes.target] : '',
      endDate: indexes.endDate >= 0 ? row[indexes.endDate] : '',
      status: indexes.status >= 0 ? row[indexes.status] : '',
      benefit: indexes.benefit >= 0 ? row[indexes.benefit] : '',
      aiInfo: indexes.aiInfo >= 0 ? row[indexes.aiInfo] : ''
    });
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

  for (const field of fields.sort((a, b) => a.rank - b.rank)) {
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

function applyListFormatting_(sheet, rowCount) {
  if (!rowCount) return;

  sheet.getRange(2, 1, rowCount, RADAR3.LIST_HEADERS.length)
    .setBackground('#FFFFFF')
    .setFontColor('#202124')
    .setFontWeight('normal');

  const ddayValues = sheet.getRange(2, 1, rowCount, 1).getDisplayValues();
  ddayValues.forEach((row, index) => {
    const value = row[0];
    const cell = sheet.getRange(index + 2, 1);

    if (value === '오늘') {
      cell.setBackground('#F4CCCC').setFontColor('#990000').setFontWeight('bold');
      return;
    }

    const number = Number(String(value).replace('D-', ''));
    if (number <= 2) {
      cell.setBackground('#F4CCCC').setFontColor('#990000').setFontWeight('bold');
    } else if (number <= 5) {
      cell.setBackground('#FCE5CD').setFontColor('#7F6000').setFontWeight('bold');
    } else if (number <= 10) {
      cell.setBackground('#FFF2CC').setFontColor('#7F6000').setFontWeight('bold');
    }
  });

  const gradeColors = {
    S: ['#D9EAD3', '#274E13'],
    A: ['#DDEBF7', '#1F4E78'],
    B: ['#EDEDED', '#404040'],
    C: ['#FCE5CD', '#7F6000'],
    '검토': ['#F4CCCC', '#990000']
  };

  sheet.getRange(2, 6, rowCount, 1)
    .getDisplayValues()
    .forEach((row, index) => {
      const colors = gradeColors[row[0]] || ['#FFFFFF', '#202124'];
      sheet.getRange(index + 2, 6)
        .setBackground(colors[0])
        .setFontColor(colors[1])
        .setFontWeight('bold');
    });
}

/* =========================================================
 * 내 관심, 열 그룹, 트리거, 이메일, 로그
 * ======================================================= */

function addSelectedContestToWatchlist() {
  const ss = SpreadsheetApp.getActive();
  const source = ss.getActiveSheet();

  const listNames = [
    RADAR3.SHEETS.URGENT, RADAR3.SHEETS.RECOMMENDED,
    RADAR3.SHEETS.PHOTO_VIDEO, RADAR3.SHEETS.IDEA,
    RADAR3.SHEETS.DESIGN, RADAR3.SHEETS.LITERATURE,
    RADAR3.SHEETS.TODAY, RADAR3.SHEETS.REVIEW
  ];

  if (!listNames.includes(source.getName())) {
    SpreadsheetApp.getUi().alert('공모전 목록 탭에서 행을 선택해 주세요.');
    return;
  }

  const row = source.getActiveRange().getRow();
  if (row < 2) return;

  const values = source.getRange(row, 1, 1, RADAR3.LIST_HEADERS.length)
    .getValues()[0];

  const id = String(values[19] || '').trim();
  if (!id) return;

  const watch = ss.getSheetByName(RADAR3.SHEETS.WATCHLIST);
  const targetRow = watch.getLastRow() + 1;

  watch.getRange(targetRow, 1, 1, 13).setValues([[
    '검토', '중', new Date(), values[0], values[2], values[3],
    values[4], values[5], values[7], '', '', '', id
  ]]);
  watch.getRange(targetRow, 10).setFormula(
    `=HYPERLINK("${escapeFormulaString_(RADAR3.VIEW_URL + id)}","열기")`
  );
}

function collapseTechnicalColumns() {
  SpreadsheetApp.getActive().getSheets().forEach(sheet => {
    try {
      const group = sheet.getColumnGroup(10, 1);
      if (group) group.collapse();
    } catch (error) {}
  });
}

function expandTechnicalColumns() {
  SpreadsheetApp.getActive().getSheets().forEach(sheet => {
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
    const sheet = SpreadsheetApp.getActive().getSheetByName(RADAR3.SHEETS.LOGS);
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

function parseDateValue_(value) {
  if (!value) return null;
  if (Object.prototype.toString.call(value) === '[object Date]') {
    return dateOnly_(value);
  }

  const match = cleanText_(value)
    .match(/(\d{2,4})[.\-/](\d{1,2})[.\-/](\d{1,2})/);

  return match ? makeDate_(match[1], match[2], match[3]) : null;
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