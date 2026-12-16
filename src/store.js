// 앱 상태 저장소: 학년도 단위로 데이터를 불러오고, 저장 시 변경분(diff)만 백엔드에 반영한다.
// 저장 버튼(Ctrl+S) 또는 자동 저장 때 변경분만 보낸다. 입력 중인 빈 항목은 화면에 남겨 두고 저장에서만 뺀다.

import { clone, newId, isTempId, today } from './lib/util.js';
import { splitParagraphs } from './lib/counsel.js';
import { normStudent, sortStudents, buildIndex, toUid, labelOf, mentionedUids, classKeys, newUid, parseDeptRules, deptOf, resolveRef, statusAt } from './lib/students.js';
import { bellOf, periodList, periodLabel } from './lib/bell.js';
import { normPerson, sortPeople, mentionedStudentUids, setCohortBase } from './lib/people.js';
import { tagEntries, tagCounts } from './lib/tags.js';
import { normKind } from './lib/contests.js';
import { nextOccurrence } from './lib/repeat.js';

export const COLLECTIONS = ['settings', 'students', 'schedule', 'days', 'lessons', 'tasks', 'attendance', 'counsel', 'records', 'trips', 'notes', 'docs', 'people', 'tagcards', 'contests', 'relations', 'health'];

export const DEFAULT_SETTINGS = {
  teacherInfo: '',
  schoolLevel: 'elem', // elem | secondary
  showModified: true,
  timetable: { 1: [], 2: [], 3: [], 4: [], 5: [] }, // 요일(1=월) -> 교시별 칸 (문자열=과목, 또는 { subject, cls, room })
  courses: [], // 내 수업명 목록
  rooms: [], // 교실·실습실 목록
  classes: [], // 담당 학반 목록 (예: 1-2)
  homerooms: {}, // 학반 -> { main: 담임, sub: 부담임 }
  taskSort: 'auto', // 업무일지 정렬: auto(중요도·마감일) | manual(직접)
};

/** 수업명 목록 항목: "인공지능 기초" 또는 { name, short } */
export const courseOf = (c) => (c && typeof c === 'object' ? { name: c.name || '', short: c.short || '' } : { name: String(c || ''), short: '' });
/** 수업명 → 화면에 보일 축약 이름 */
export function courseShort(settings, subject) {
  const c = (settings.courses || []).map(courseOf).find((x) => x.name === subject);
  return c?.short || subject || '';
}

// ---------- 업무 중요도·정렬 ----------
export const PRIORITIES = [['A', 'A'], ['B', 'B'], ['C', 'C'], ['Z', '언젠가']];
export const priorityOf = (t) => (PRIORITIES.some(([k]) => k === t?.priority) ? t.priority : 'B');
export const priorityLabel = (p) => PRIORITIES.find(([k]) => k === p)?.[1] || 'B';
const PRANK = { A: 0, B: 1, C: 2, Z: 3 };

/**
 * auto: 중요도(A→B→C→언젠가) → 마감일 빠른 순(없으면 뒤) → 작성 순, 그 날 완료한 일은 아래로
 * manual: 중요도 → 사용자가 정한 순서(order) → 작성 순
 */
export function sortTasks(list, mode = 'auto', date = null) {
  const by = (a, b) => (a.created + a.id).localeCompare(b.created + b.id);
  const done = (t) => (date && t.doneDate && t.doneDate <= date ? 1 : 0);
  const prio = (a, b) => PRANK[priorityOf(a)] - PRANK[priorityOf(b)];
  // 항상 중요도로 먼저 묶는다. 그 안에서 manual 은 직접 정한 순서, auto 는 마감일 순
  if (mode === 'manual') return [...list].sort((a, b) => done(a) - done(b) || prio(a, b) || (a.order ?? 1e9) - (b.order ?? 1e9) || by(a, b));
  return [...list].sort((a, b) => done(a) - done(b) || prio(a, b) || (a.due || '9999').localeCompare(b.due || '9999') || by(a, b));
}

/** D-day 표시: 마감일 - 기준일 */
export function dday(due, date) {
  if (!due) return null;
  const n = Math.round((new Date(due + 'T00:00') - new Date(date + 'T00:00')) / 86400000);
  return { n, label: n === 0 ? 'D-day' : n > 0 ? `D-${n}` : `D+${-n}` };
}

/** 시간표 칸 → { subject, cls, room } */
export function ttCell(v) {
  if (v && typeof v === 'object') return { subject: v.subject || '', cls: v.cls || '', room: v.room || '' };
  return { subject: String(v || ''), cls: '', room: '' };
}
export const ttIsEmpty = (v) => { const c = ttCell(v); return !c.subject && !c.cls && !c.room; };

export const ATT_TYPES = ['결석', '지각', '조퇴', '결과'];
export const ATT_REASONS = ['질병', '미인정', '기타', '출석인정'];

const emptyData = () => Object.fromEntries(COLLECTIONS.map((c) => [c, []]));

export class Store {
  constructor(backend) {
    this.backend = backend;
    this.year = null;
    this.base = emptyData();
    this.work = emptyData();
    this.counselDraft = {}; // date -> text (저장 전 편집 중인 상담일지)
    this.dirty = false;
    this.saving = false;
    this.listeners = new Set();
    this.renamed = new Map();
  }

  /** 저장하면서 바뀐 id 를 따라가기 (고른 항목을 들고 있는 화면용) */
  currentId(id) {
    let x = id;
    for (let i = 0; i < 5 && this.renamed.has(x); i++) x = this.renamed.get(x);
    return x;
  }

  on(fn) { this.listeners.add(fn); return () => this.listeners.delete(fn); }
  emit(type) { for (const fn of this.listeners) fn(type); }

  setBackend(backend) { this.backend = backend; this.year = null; }

  async load(year) {
    const data = await this.backend.loadYear(year);
    const full = emptyData();
    for (const c of COLLECTIONS) full[c] = Array.isArray(data?.[c]) ? data[c] : [];
    migrateRefs(full);
    this.year = year;
    this.base = full;
    setCohortBase(full.settings.find((x) => x.key === 'main')?.value?.cohortBase);
    this.work = clone(full);
    this.counselDraft = {};
    this.dirty = false;
    this.emit('load');
  }

  markDirty() {
    this.seq = (this.seq || 0) + 1;
    if (!this.dirty) { this.dirty = true; this.emit('dirty'); }
    this.emit('change');
  }

  discard() {
    this.work = clone(this.base);
    this.counselDraft = {};
    this.dirty = false;
    this.emit('load');
  }

  // ---------- 조회 도우미 ----------
  get settings() {
    const s = this.work.settings.find((x) => x.key === 'main');
    const v = { ...DEFAULT_SETTINGS, ...(s?.value || {}), timetable: { ...DEFAULT_SETTINGS.timetable, ...(s?.value?.timetable || {}) } };
    setCohortBase(v.cohortBase); // 기수 기준 (1기 입학 학년도)
    return v;
  }

  updateSettings(patch) {
    let s = this.work.settings.find((x) => x.key === 'main');
    if (!s) { s = { id: newId(), key: 'main', value: {} }; this.work.settings.push(s); }
    s.value = { ...this.settings, ...patch };
    this.markDirty();
  }

  /** 정규 교시 수 (설정 > 일과 시간) */
  get periods() { return bellOf(this.settings).periodCount; }
  get bell() { return bellOf(this.settings); }
  periodLabel(p) { return periodLabel(this.settings, p); }

  /** 정렬된 학생 목록 (학년-반-번호 순) */
  students() { return sortStudents(this.work.students, this.year); }
  /** 학과 규칙 (설정 > 학과) */
  deptRules() { return parseDeptRules(this.settings.deptRules || ''); }
  dept(s) { return deptOf(s, this.deptRules(), this.year); }
  studentIndex() { return buildIndex(this.work.students); }
  /** uid(또는 옛 이름 참조) → "학번 이름" */
  label(ref) { return labelOf(ref, this.studentIndex()); }
  /** 학반 목록: 설정의 담당 학반 + 학생 명단의 학반 */
  classList() {
    return [...new Set([...(this.settings.classes || []), ...classKeys(this.work.students)])].sort((a, b) => {
      const [ag, ac] = a.split('-').map(Number), [bg, bc] = b.split('-').map(Number);
      return (ag - bg) || (ac - bc) || a.localeCompare(b);
    });
  }
  /** 학반(예: '1-2')의 학생들. 빈 값이면 전체 */
  studentsOf(cls) { return this.students().filter((s) => !cls || `${s.grade}-${s.cls}` === cls); }
  /**
   * 학급요록 명단: 그 날짜에 자퇴·전출·퇴학으로 떠난 학생은 뺀다.
   * 단, 요록에 이미 적힌 내용이 있으면 남긴다 (적어 둔 기록이 안 보이게 되지 않도록)
   */
  recordStudents(cls, recs, date = today()) {
    return this.studentsOf(cls).filter((s) => statusAt(s, date).state !== 'gone' || recs.some((r) => String(r.entries?.[s.uid] || '').trim()));
  }

  // ----- 사람·기관 명부 -----
  people() { return sortPeople(this.work.people); }
  person(id) { return this.work.people.find((p) => p.id === id); }

  // ----- 태그 카드 (사업·프로젝트 설명, 기간, 상태, 고정) -----
  tagCard(tag) { return this.work.tagcards.find((c) => c.tag === tag) || null; }
  /** 쓰던 태그 [[태그, 개수]] (많이 쓴 순, 카드만 있는 태그 포함) — # 추천용 */
  tagList() {
    const m = new Map(tagCounts(tagEntries(this)));
    for (const c of this.work.tagcards) if (!m.has(c.tag)) m.set(c.tag, 0);
    return [...m];
  }
  updateTagCard(tag, patch) {
    let c = this.tagCard(tag);
    if (!c) { c = { id: newId(), tag }; this.work.tagcards.push(c); }
    Object.assign(c, patch);
    for (const k of Object.keys(c)) if (c[k] === '' || c[k] === false || c[k] == null) delete c[k];
    this.markDirty();
    return c;
  }

  // ----- 휴업일 -----
  scheduleItem(date) { return this.work.schedule.find((x) => x.date === date); }
  isSchoolHoliday(date) { return !!this.scheduleItem(date)?.holiday; }
  /** 수능대비 시간표를 쓰는 날 (학사일정에 표시) */
  isCsat(date) { return !!this.scheduleItem(date)?.csat; }
  setCsat(date, on) {
    let s = this.scheduleItem(date);
    if (!s) { s = { id: newId(), date, text: '' }; this.work.schedule.push(s); }
    if (on) s.csat = true; else delete s.csat;
    this.markDirty();
  }
  /** 그 날의 시정표 옵션 */
  bellOpts(date) { return { csat: this.isCsat(date) }; }

  setSchoolHoliday(date, on) {
    let s = this.scheduleItem(date);
    if (!s) { s = { id: newId(), date, text: '' }; this.work.schedule.push(s); }
    s.holiday = !!on;
    if (on && !s.text.trim()) s.text = '휴업일';
    if (!on) delete s.holiday;
    this.markDirty();
  }

  scheduleText(date) { return this.work.schedule.find((x) => x.date === date)?.text || ''; }

  setScheduleText(date, text) {
    const s = this.work.schedule.find((x) => x.date === date);
    if (s) s.text = text;
    else if (text.trim()) this.work.schedule.push({ id: newId(), date, text });
    this.markDirty();
  }

  day(date) { return this.work.days.find((x) => x.date === date); }

  /** 날짜별 노트 (프랭클린 플래너의 Daily Notes) */
  dayNote(date) { return this.day(date)?.note || ''; }
  setDayNote(date, text) {
    let d = this.day(date);
    if (!d) { d = { id: newId(), date }; this.work.days.push(d); }
    if (text) d.note = text; else delete d.note;
    this.markDirty();
  }

  /** 삼성헬스에서 읽은 날짜별 값 합치기 (같은 날짜는 새 값으로 덮어씀) → 바뀐 날 수 */
  mergeHealth(rows) {
    let n = 0;
    for (const r of rows) {
      let x = this.work.health.find((y) => y.date === r.date);
      if (!x) { x = { id: newId(), date: r.date }; this.work.health.push(x); }
      const before = JSON.stringify(x);
      Object.assign(x, r);
      if (JSON.stringify(x) !== before) n++;
    }
    if (n) this.markDirty();
    return n;
  }
  healthOn(date) { return this.work.health.find((x) => x.date === date); }

  /** 하루 돌아보기: health(건강 메모) · body/mind(1~5 별점) · thanks(감사) · study(공부) */
  setDayField(date, key, value) {
    let d = this.day(date);
    if (!d) { d = { id: newId(), date }; this.work.days.push(d); }
    if (value === '' || value == null || value === 0) delete d[key]; else d[key] = value;
    this.markDirty();
  }

  /**
   * 업무 완료·취소. 반복 업무를 완료하면 다음 반복 날짜에 같은 업무를 새로 만들고 반복 설정을 그쪽으로 옮긴다.
   * 같은 자리에서 완료를 취소하면(새 업무를 아직 손대지 않았으면) 새로 만든 것을 지우고 되돌린다.
   */
  setTaskDone(t, date) {
    t.doneDate = date || null;
    if (date && t.repeat && !t._next) {
      const at = nextOccurrence(t.repeat, date);
      if (at) {
        const n = { id: newId(), text: t.text, created: at, doneDate: null, repeat: t.repeat, ...(t.priority ? { priority: t.priority } : {}), ...(t.due ? { due: at } : {}) };
        this.work.tasks.push(n);
        t._next = n.id;
        t._repeat = t.repeat;
        delete t.repeat;
      }
    } else if (!date && t._next) {
      const n = this.work.tasks.find((x) => x.id === t._next || x.id === this.currentId?.(t._next));
      if (n && !n.doneDate && !n.result && n.text === t.text) this.work.tasks = this.work.tasks.filter((x) => x !== n);
      t.repeat = t._repeat;
      delete t._next; delete t._repeat;
    }
    this.markDirty();
  }

  /** 해당 날짜에 보일 업무일지: 작성일 <= 날짜 && (미완료 || 완료일 >= 날짜) */
  visibleTasks(date) {
    const list = this.work.tasks.filter((t) => t.created <= date && (!t.doneDate || t.doneDate >= date));
    return sortTasks(list, this.settings.taskSort, date);
  }

  /** 업무일지 순서를 직접 정하기: 보이는 순서대로 order 를 다시 매긴다 (자동 정렬이면 직접 정하기로 전환) */
  reorderTasks(orderedIds) {
    if (this.settings.taskSort !== 'manual') this.updateSettings({ taskSort: 'manual' });
    // 지금 안 보이는 업무까지 포함해 전체 순서를 유지: 보이는 것들의 자리에 새 순서를 넣는다
    const all = sortTasks(this.work.tasks, 'manual', null);
    const visible = new Set(orderedIds);
    const queue = orderedIds.map((id) => this.work.tasks.find((t) => t.id === id)).filter(Boolean);
    const merged = all.map((t) => (visible.has(t.id) ? queue.shift() : t));
    merged.forEach((t, i) => { t.order = (i + 1) * 10; });
    this.markDirty();
  }

  visibleRecords(date) {
    return this.work.records.filter((r) => r.created <= date && (!r.doneDate || r.doneDate >= date))
      .sort((a, b) => (a.created + a.id).localeCompare(b.created + b.id));
  }

  /** 교시별 수업일지 (저장된 값 > 기본 시간표). 저녁 방과후는 교시 번호 11부터 */
  lessonsFor(date, weekday) {
    const tt = this.settings.timetable[weekday] || [];
    const out = [];
    for (const { p } of periodList(this.settings)) {
      const saved = this.work.lessons.find((l) => l.date === date && l.period === p);
      out.push(saved || { id: null, date, period: p, ...ttCell(tt[p - 1]), content: '' });
    }
    // 교시 수를 줄였어도 이미 기록한 수업일지는 보이게 한다
    for (const l of this.work.lessons) if (l.date === date && !out.some((o) => o.period === l.period)) out.push(l);
    out.sort((a, b) => a.period - b.period);
    return out;
  }

  setLesson(date, period, patch) {
    let l = this.work.lessons.find((x) => x.date === date && x.period === period);
    if (!l) {
      const weekday = new Date(date + 'T00:00').getDay();
      l = { id: newId(), date, period, ...ttCell(this.settings.timetable[weekday]?.[period - 1]), content: '' };
      this.work.lessons.push(l);
    }
    Object.assign(l, patch);
    this.markDirty();
  }

  counselText(date) {
    if (date in this.counselDraft) return this.counselDraft[date];
    return this.work.counsel.filter((c) => c.date === date).sort((a, b) => a.order - b.order).map((c) => c.text).join('\n\n');
  }

  setCounselText(date, text) { this.counselDraft[date] = text; this.markDirty(); }

  /** 학생 한 명(uid)에 대한 상담 일지 모음 (저장되지 않은 초안 포함) */
  counselFor(uid) {
    const students = this.work.students;
    const out = [];
    const draftDates = new Set(Object.keys(this.counselDraft));
    for (const c of this.work.counsel) if (!draftDates.has(c.date) && (c.students || []).includes(uid)) out.push(c);
    for (const d of draftDates) {
      splitParagraphs(this.counselDraft[d]).forEach((text, i) => {
        if (mentionedStudentUids(text, students, this.work.people).includes(uid)) out.push({ date: d, order: i, text });
      });
    }
    return out.sort((a, b) => (a.date + a.order).localeCompare(b.date + b.order));
  }

  tripsOn(date) { return this.work.trips.filter((t) => t.date === date); }

  // ---------- 저장 ----------
  /** 상담일지 초안을 단락 단위 레코드로 변환 */
  applyCounselDrafts() {
    const students = this.work.students;
    for (const [date, text] of Object.entries(this.counselDraft)) {
      const paras = splitParagraphs(text);
      const existing = this.work.counsel.filter((c) => c.date === date).sort((a, b) => a.order - b.order);
      paras.forEach((p, i) => {
        const uids = mentionedStudentUids(p, students, this.work.people);
        if (existing[i]) Object.assign(existing[i], { order: i, text: p, students: uids });
        else this.work.counsel.push({ id: newId(), date, order: i, text: p, students: uids });
      });
      const remove = new Set(existing.slice(paras.length).map((c) => c.id));
      this.work.counsel = this.work.counsel.filter((c) => !remove.has(c.id));
    }
    this.counselDraft = {};
  }

  /** 저장 전 값 다듬기 (항목을 지우지 않고 그 자리에서 고침: 화면이 들고 있는 객체가 그대로 유지되도록) */
  normalize() {
    const w = this.work;
    for (const x of w.students) { Object.assign(x, normStudent(x)); x.uid ||= newUid(); }
    for (const x of w.people) Object.assign(x, normPerson(x));
    // 내용만 있고 제목이 없는 요록은 날짜+순번으로 제목 채번
    for (const r of w.records) {
      if (!(r.title || '').trim() && Object.values(r.entries || {}).some((v) => String(v).trim())) {
        const prefix = r.created.replace(/-/g, '');
        let n = 1;
        while (w.records.some((x) => x.title === `${prefix}-${n}`)) n++;
        r.title = `${prefix}-${n}`;
      }
    }
  }

  /** 저장할 가치가 있는 항목인가 (입력 중인 빈 항목은 저장하지 않음 → 기존 항목이면 삭제로 처리) */
  saveable(col, x) {
    switch (col) {
      case 'tasks': return !!(x.text || '').trim();
      case 'students': return !!(x.name || '').trim();
      case 'people': return !!(x.name || '').trim();
      case 'contests': return !!(x.name || '').trim();
      case 'relations': return !!(x.a && x.b && x.kind);
      case 'tagcards': return !!x.tag && !!((x.memo || '').trim() || x.start || x.end || x.status || x.pinned || x.stages?.length || x.links?.length || x.files?.length || x.members?.some((m) => m.ref || m.text));
      case 'attendance': return !!x.student;
      case 'records': return !!(x.title || '').trim();
      case 'schedule': return !!((x.text || '').trim() || x.holiday || x.csat);
      case 'trips': return !!((x.place || '').trim() || (x.purpose || '').trim() || (x.time || '').trim());
      case 'notes': return !!(x.text || '').trim() || !x.temp;
      case 'lessons': {
        const def = ttCell(this.settings.timetable[new Date(x.date + 'T00:00').getDay()]?.[x.period - 1]);
        return !!((x.content || '').trim() || (x.subject || '') !== def.subject || (x.cls || '') !== def.cls || (x.room || '') !== def.room);
      }
      default: return true;
    }
  }

  diff() {
    const ops = [];
    for (const col of COLLECTIONS) {
      const baseMap = new Map(this.base[col].map((x) => [x.id, x]));
      const keep = new Set();
      for (const item of this.work[col]) {
        if (!this.saveable(col, item)) continue;
        keep.add(item.id);
        const b = baseMap.get(item.id);
        if (!b || JSON.stringify(b) !== JSON.stringify(item)) ops.push({ op: 'upsert', col, item: clone(item) });
      }
      for (const b of this.base[col]) if (!keep.has(b.id) && !isTempId(b.id)) ops.push({ op: 'delete', col, id: b.id });
    }
    return ops;
  }

  /** @param touchDates 최종수정일시를 갱신할 날짜(현재 교사수첩 날짜) */
  async save(touchDates = []) {
    if (this.saving) return { ok: false, busy: true };
    this.saving = true;
    const seqAtStart = this.seq || 0;
    this.emit('saving');
    try {
      const draftDates = Object.keys(this.counselDraft);
      this.applyCounselDrafts();
      this.normalize();
      let ops = this.diff();
      if (!ops.length) { this.dirty = (this.seq || 0) !== seqAtStart; this.emit('saved'); return { ok: true, count: 0 }; }
      const now = new Date().toISOString();
      for (const date of new Set([...touchDates, ...draftDates])) {
        let d = this.day(date);
        if (!d) { d = { id: newId(), date }; this.work.days.push(d); }
        d.updatedAt = now;
      }
      ops = this.diff();

      const idx = this.studentIndex();
      const results = await this.backend.applyOps(this.year, ops, { label: (ref) => labelOf(ref, idx), students: this.work.students });
      let failed = 0;
      results.forEach((r, i) => {
        const op = ops[i];
        if (!r?.ok) { failed++; return; }
        if (op.op === 'delete') {
          this.base[op.col] = this.base[op.col].filter((x) => x.id !== op.id);
          // 화면에 아직 남아 있는(입력 중인) 항목이면 새 항목으로 다시 저장되도록 임시 id 부여
          const w = this.work[op.col].find((x) => x.id === op.id);
          if (w) w.id = newId();
          return;
        }
        const newIdVal = r.id || op.item.id;
        if (newIdVal !== op.item.id) {
          const w = this.work[op.col].find((x) => x.id === op.item.id);
          if (w) w.id = newIdVal;
          this.renamed.set(op.item.id, newIdVal); // 화면이 들고 있던 임시 id → 저장된 id
        }
        const saved = { ...op.item, id: newIdVal };
        const idx = this.base[op.col].findIndex((x) => x.id === newIdVal);
        if (idx >= 0) this.base[op.col][idx] = saved; else this.base[op.col].push(saved);
      });
      // 저장하는 동안 새로 고친 내용이 있으면 여전히 '저장 안 됨'
      this.dirty = failed > 0 || (this.seq || 0) !== seqAtStart;
      this.emit('saved');
      if (failed) {
        const err = results.find((r) => !r?.ok)?.error || '알 수 없는 오류';
        return { ok: false, failed, error: err };
      }
      return { ok: true, count: ops.length };
    } finally {
      this.saving = false;
      this.emit('idle');
    }
  }
}

/**
 * 불러온 데이터의 학생 참조를 uid 로 맞춘다.
 * - 학생에 uid 가 없으면 레코드 id 를 uid 로 사용 (예전 데이터)
 * - 출결/상담/요록의 이름·"학번 이름" 참조를 uid 로 변환 (마크다운 파일은 사람이 읽는 이름으로 저장되어 있음)
 */
export function migrateRefs(data) {
  data.students = data.students.map((s) => ({ ...normStudent(s), uid: s.uid || s.id }));
  // 사람·기관: 예전 자료에도 고유 ID(사진·관계·사업 인물이 가리킴)가 있게
  if (data.people) data.people = data.people.map((p) => ({ ...normPerson(p), id: p.id }));
  for (const c of data.contests || []) c.kind = normKind(c.kind);
  const idx = buildIndex(data.students);
  for (const a of data.attendance) a.student = toUid(a.student, idx);
  for (const c of data.counsel) c.students = [...new Set((c.students || []).map((r) => toUid(r, idx)))];
  for (const r of data.records) {
    const e = {};
    for (const [k, v] of Object.entries(r.entries || {})) e[toUid(k, idx)] = v;
    r.entries = e;
  }
  for (const c of data.contests || []) for (const e of c.entries || []) e.members = [...new Set((e.members || []).map((r) => toUid(r, idx)).filter(Boolean))];
  // 태그 카드 관련 인물: 손으로 쓴 이름을 학생·사람 ID 로 (못 찾으면 글자로)
  for (const c of data.tagcards || []) for (const m of c.members || []) {
    if (!String(m.ref).startsWith('name:')) continue;
    const label = m.ref.slice(5);
    const st = resolveRef(label, idx);
    const p = !st && (data.people || []).filter((x) => x.name === label);
    if (st) m.ref = `s:${st.uid}`; else if (p?.length === 1) m.ref = `p:${p[0].uid}`; else { m.ref = ''; m.text = label; }
  }
  // 관계: 손으로 쓴 이름("name:20101 김민준", "name:정다온")을 학생·사람 ID 로
  for (const r of data.relations || []) {
    for (const k of ['a', 'b']) {
      if (!String(r[k]).startsWith('name:')) continue;
      const label = r[k].slice(5);
      const st = resolveRef(label, idx);
      const p = !st && (data.people || []).find((x) => x.name === label || `${x.name} ${x.title || ''}`.trim() === label);
      if (st) r[k] = `s:${st.uid}`; else if (p) r[k] = `p:${p.uid}`;
    }
  }
}
