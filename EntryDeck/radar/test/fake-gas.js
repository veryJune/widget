// Apps Script 가짜 환경 (Node 검증용) — 시트 · 속성 · 잠금 · UrlFetch 최소 구현
'use strict';
const crypto = require('crypto');

function colToNum(letters) {
  let n = 0;
  for (const ch of letters) n = n * 26 + (ch.charCodeAt(0) - 64);
  return n;
}

function parseA1(a1) {
  const m = String(a1).match(/^([A-Z]+)(\d+)(?::([A-Z]+)(\d+))?$/);
  if (!m) throw new Error('A1 parse: ' + a1);
  const c1 = colToNum(m[1]);
  const r1 = Number(m[2]);
  const c2 = m[3] ? colToNum(m[3]) : c1;
  const r2 = m[4] ? Number(m[4]) : r1;
  return [r1, c1, r2 - r1 + 1, c2 - c1 + 1];
}

function chainable(target) {
  return new Proxy(target, {
    get(obj, prop) {
      if (prop in obj) return obj[prop];
      if (typeof prop === 'symbol') return undefined;
      return () => target.__self || target; // 서식 함수 등은 아무 일도 안 하고 자기 자신을 돌려줌
    }
  });
}

class FakeRange {
  constructor(sheet, row, col, rows, cols) {
    this.sheet = sheet; this.row = row; this.col = col; this.rows = rows; this.cols = cols;
    if (rows < 1 || cols < 1) throw new Error(`bad range ${sheet.name} ${row},${col} ${rows}x${cols}`);
    this.__self = null;
  }
  each(fn) { for (let r = 0; r < this.rows; r++) for (let c = 0; c < this.cols; c++) fn(this.row + r, this.col + c, r, c); }
  getValues() {
    const out = [];
    for (let r = 0; r < this.rows; r++) {
      const line = [];
      for (let c = 0; c < this.cols; c++) line.push(this.sheet.get(this.row + r, this.col + c));
      out.push(line);
    }
    return out;
  }
  getDisplayValues() { return this.getValues().map(line => line.map(v => v instanceof Date ? v.toISOString() : String(v))); }
  getValue() { return this.sheet.get(this.row, this.col); }
  setValues(values) {
    if (values.length !== this.rows || values.some(line => line.length !== this.cols)) {
      throw new Error(`setValues size mismatch on ${this.sheet.name}: range ${this.rows}x${this.cols}, data ${values.length}x${values[0] && values[0].length}`);
    }
    this.each((r, c, i, j) => this.sheet.set(r, c, values[i][j]));
    return this.self();
  }
  setValue(v) { this.each((r, c) => this.sheet.set(r, c, v)); return this.self(); }
  setFormulas(values) { return this.setValues(values); }
  setFormula(v) { return this.setValue(v); }
  clearContent() { this.each((r, c) => this.sheet.set(r, c, '')); return this.self(); }
  setBackground(color) { this.each((r, c) => this.sheet.bg.set(r + ',' + c, color)); return this.self(); }
  setBackgrounds(values) {
    if (values.length !== this.rows || values.some(line => line.length !== this.cols)) throw new Error('setBackgrounds size mismatch');
    this.each((r, c, i, j) => this.sheet.bg.set(r + ',' + c, values[i][j]));
    return this.self();
  }
  setFontColors(v) { if (v.length !== this.rows) throw new Error('setFontColors size'); return this.self(); }
  setFontWeights(v) { if (v.length !== this.rows) throw new Error('setFontWeights size'); return this.self(); }
  setDataValidation(rule) { this.each((r, c) => this.sheet.validation.set(r + ',' + c, rule)); return this.self(); }
  clearDataValidations() { this.each((r, c) => this.sheet.validation.delete(r + ',' + c)); return this.self(); }
  // 시트 정렬 흉내: 행 전체(값 · 배경 · 검증)가 함께 움직임. column은 시트 기준 열 번호
  sort(spec) {
    const specs = Array.isArray(spec) ? spec : [spec];
    const keyCol = s => (typeof s === 'number' ? s : s.column);
    const asc = s => (typeof s === 'number' ? true : s.ascending !== false);
    const grab = r => {
      const cells = [], bg = [], val = [];
      for (let c = this.col; c < this.col + this.cols; c++) {
        const k = r + ',' + c;
        cells.push(this.sheet.cells.get(k));
        bg.push(this.sheet.bg.get(k));
        val.push(this.sheet.validation.get(k));
      }
      return { cells, bg, val };
    };
    const rows = [];
    for (let r = this.row; r < this.row + this.rows; r++) rows.push(grab(r));
    rows.sort((a, b) => {
      for (const s of specs) {
        const i = keyCol(s) - this.col;
        const x = a.cells[i], y = b.cells[i];
        if (x === y) continue;
        const cmp = x === undefined ? 1 : y === undefined ? -1 : (x < y ? -1 : 1);
        return asc(s) ? cmp : -cmp;
      }
      return 0;
    });
    rows.forEach((row, n) => {
      for (let j = 0; j < this.cols; j++) {
        const k = (this.row + n) + ',' + (this.col + j);
        for (const [store, v] of [[this.sheet.cells, row.cells[j]], [this.sheet.bg, row.bg[j]], [this.sheet.validation, row.val[j]]]) {
          if (v === undefined) store.delete(k); else store.set(k, v);
        }
      }
    });
    return this.self();
  }
  getRow() { return this.row; }
  getColumn() { return this.col; }
  getNumRows() { return this.rows; }
  getNumColumns() { return this.cols; }
  getLastRow() { return this.row + this.rows - 1; }
  getLastColumn() { return this.col + this.cols - 1; }
  getSheet() { return this.sheet.proxy; }
  self() { return this.__proxy; }
}

class FakeSheet {
  constructor(name, ss) {
    this.name = name; this.ss = ss;
    this.cells = new Map(); this.bg = new Map(); this.validation = new Map();
    this.maxRows = 1000; this.maxCols = 26; this.hidden = new Set(); this.sheetHidden = false;
    this.proxy = chainable(this);
    this.__self = this.proxy;
  }
  get(r, c) { const v = this.cells.get(r + ',' + c); return v === undefined ? '' : v; }
  set(r, c, v) {
    if (r > this.maxRows || c > this.maxCols) throw new Error(`write outside grid ${this.name} ${r},${c} (max ${this.maxRows}x${this.maxCols})`);
    if (v === '' || v === null || v === undefined) this.cells.delete(r + ',' + c); else this.cells.set(r + ',' + c, v);
  }
  getName() { return this.name; }
  getMaxRows() { return this.maxRows; }
  getMaxColumns() { return this.maxCols; }
  insertRowsAfter(after, n) { this.maxRows += n; }
  insertColumnsAfter(after, n) { this.maxCols += n; }
  // 끝 열 뒤에만 넣고 끝 열만 지우는 경우를 흉내 (정렬용 임시 열)
  insertColumnAfter(after) { if (after !== this.maxCols) throw new Error('fake: 끝 열 뒤만 지원'); this.maxCols += 1; }
  deleteColumn(c) {
    if (c !== this.maxCols) throw new Error('fake: 끝 열만 지원');
    for (const m of [this.cells, this.bg, this.validation]) {
      for (const k of [...m.keys()]) if (+k.split(',')[1] === c) m.delete(k);
    }
    this.maxCols -= 1;
  }
  getLastRow() { let m = 0; for (const k of this.cells.keys()) { const r = +k.split(',')[0]; if (r > m) m = r; } return m; }
  getLastColumn() { let m = 0; for (const k of this.cells.keys()) { const c = +k.split(',')[1]; if (c > m) m = c; } return m; }
  getRange(a, b, c, d) {
    let args;
    if (typeof a === 'string') args = parseA1(a);
    else args = [a, b, c === undefined ? 1 : c, d === undefined ? 1 : d];
    const range = new FakeRange(this, ...args);
    range.__proxy = chainable(range);
    range.__self = range.__proxy;
    return range.__proxy;
  }
  clear() { this.cells.clear(); this.bg.clear(); this.validation.clear(); }
  appendRow(values) { const r = this.getLastRow() + 1; values.forEach((v, i) => this.set(r, i + 1, v)); }
  isSheetHidden() { return Boolean(this.sheetHidden); }
  hideSheet() { this.sheetHidden = true; return this.proxy; }
  hideColumns(c) { this.hidden.add(c); }
  showColumns(c, n) { for (let i = 0; i < (n || 1); i++) this.hidden.delete(c + i); }
  getColumnGroup() { throw new Error('no group'); }
  getActiveRange() { return this.getRange(this.ss.activeRow || 2, 1); }
  // 편의: 머리글 이름으로 열 번호
  col(header) { for (let c = 1; c <= this.maxCols; c++) if (this.get(1, c) === header) return c; return -1; }
  rowsAsObjects() {
    const out = [];
    const last = this.getLastRow();
    const width = this.getLastColumn();
    const headers = [];
    for (let c = 1; c <= width; c++) headers.push(this.get(1, c));
    for (let r = 2; r <= last; r++) {
      const o = { __row: r };
      headers.forEach((h, i) => { if (h !== '') o[h] = this.get(r, i + 1); });
      out.push(o);
    }
    return out;
  }
}

class FakeSpreadsheet {
  constructor() { this.sheets = []; this.toasts = []; this.active = null; }
  getSheetByName(name) { const s = this.sheets.find(x => x.name === name); return s ? s.proxy : null; }
  raw(name) { return this.sheets.find(x => x.name === name); }
  deleteSheet(sheet) { const i = this.sheets.findIndex(x => x.proxy === sheet || x === sheet); if (i >= 0) this.sheets.splice(i, 1); }
  insertSheet(name) { const s = new FakeSheet(name, this); this.sheets.push(s); return s.proxy; }
  getSheets() { return this.sheets.map(s => s.proxy); }
  setSpreadsheetTimeZone() {}
  setActiveSheet(sheet) { this.active = sheet; return sheet; }
  getActiveSheet() { return this.active; }
  moveActiveSheet() {}
  toast(msg, title) { this.toasts.push((title ? title + ': ' : '') + msg); }
  getId() { return 'FAKE_SHEET_ID'; }
  getName() { return '공모전 레이더 V3 (테스트)'; }
}

function makeProps() {
  const store = new Map();
  return {
    store,
    getProperty: k => (store.has(k) ? store.get(k) : null),
    setProperty: (k, v) => { store.set(k, String(v)); },
    deleteProperty: k => { store.delete(k); },
    getProperties: () => Object.fromEntries(store)
  };
}

function pad(n, w) { return String(n).padStart(w || 2, '0'); }

function formatDate(date, tz, fmt) {
  const d = date instanceof Date ? date : new Date(date);
  const offsetMin = -d.getTimezoneOffset();
  const sign = offsetMin >= 0 ? '+' : '-';
  const off = `${sign}${pad(Math.floor(Math.abs(offsetMin) / 60))}:${pad(Math.abs(offsetMin) % 60)}`;
  return fmt
    .replace(/'T'/g, '\u0001')
    .replace('yyyy', d.getFullYear())
    .replace('MM', pad(d.getMonth() + 1))
    .replace('dd', pad(d.getDate()))
    .replace('HH', pad(d.getHours()))
    .replace('mm', pad(d.getMinutes()))
    .replace('ss', pad(d.getSeconds()))
    .replace('XXX', off)
    .replace(/\u0001/g, 'T');
}

function createEnv(options) {
  options = options || {};
  const ss = new FakeSpreadsheet();
  const docProps = makeProps();
  const scriptProps = makeProps();
  const lockState = { held: false, busyForOthers: false };
  const fetchLog = [];
  const cacheStore = new Map();
  const cache = { get: k => (cacheStore.has(k) ? cacheStore.get(k) : null), put: (k, v) => { cacheStore.set(k, v); }, remove: k => { cacheStore.delete(k); } };

  const makeLock = () => ({
    mine: false,
    tryLock() {
      if (lockState.busyForOthers) return false;
      if (lockState.held) return false;
      lockState.held = true; this.mine = true; return true;
    },
    hasLock() { return this.mine; },
    releaseLock() { if (this.mine) { lockState.held = false; this.mine = false; } }
  });

  const validationBuilder = () => {
    const rule = { kind: null };
    const b = {
      requireCheckbox() { rule.kind = 'checkbox'; return b; },
      requireValueInList(list) { rule.kind = 'list'; rule.list = list; return b; },
      build() { return rule; }
    };
    return b;
  };

  const ui = {
    ButtonSet: { OK: 'OK', YES_NO: 'YES_NO', OK_CANCEL: 'OK_CANCEL' },
    Button: { YES: 'YES', NO: 'NO', OK: 'OK' },
    promptText: '',
    prompt() { const t = this.promptText; return { getSelectedButton: () => 'OK', getResponseText: () => t }; },
    alerts: [],
    alert(...args) { this.alerts.push(args); return 'YES'; },
    createMenu(title) {
      const m = { title, items: [], subs: [], addItem(label, fn) { m.items.push([label, fn]); return m; }, addSeparator: () => m, addSubMenu(s) { m.subs.push(s); return m; }, addToUi() { ui.menus.push(m); return m; } };
      return m;
    },
    menus: [],
  };

  const env = {
    ss, docProps, scriptProps, lockState, fetchLog, ui, cacheStore,
    SpreadsheetApp: {
      getActive: () => ss,
      getActiveSpreadsheet: () => ss,
      openById: () => ss,
      getUi: () => ui,
      newDataValidation: validationBuilder,
      GroupControlTogglePosition: { AFTER: 'AFTER' }
    },
    PropertiesService: {
      getDocumentProperties: () => docProps,
      getScriptProperties: () => scriptProps
    },
    LockService: { getScriptLock: makeLock, getDocumentLock: makeLock },
    Utilities: {
      formatDate,
      sleep: () => {},
      getUuid: () => crypto.randomUUID(),
      DigestAlgorithm: { SHA_256: 'sha256' },
      Charset: { UTF_8: 'utf8' },
      computeDigest: (alg, str) => Array.from(crypto.createHash('sha256').update(String(str), 'utf8').digest()).map(b => (b > 127 ? b - 256 : b))
    },
    Session: { getScriptTimeZone: () => options.scriptTimeZone || 'Asia/Seoul' },
    UrlFetchApp: {
      fetch(url, opts) {
        fetchLog.push(url);
        const res = options.fetch(url, opts || {});
        return {
          getResponseCode: () => res.code || 200,
          getContentText: () => res.body,
          getHeaders: () => res.headers || {}
        };
      }
    },
    CacheService: { getScriptCache: () => cache },
    ContentService: {
      MimeType: { JSON: 'JSON' },
      createTextOutput(text) { const o = { text, setMimeType() { return o; }, getContent() { return text; } }; return o; }
    },
    MailApp: { sendEmail() {} },
    ScriptApp: { getProjectTriggers: () => [], newTrigger() { throw new Error('not in test'); }, deleteTrigger() {} },
    console
  };
  return env;
}

module.exports = { createEnv, colToNum };
