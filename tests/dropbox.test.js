import { test } from 'node:test';
import assert from 'node:assert/strict';

const mem = new Map();
globalThis.localStorage = {
  getItem: (k) => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => mem.set(k, String(v)),
  removeItem: (k) => mem.delete(k), key: (i) => [...mem.keys()][i], get length() { return mem.size; },
};
const smem = new Map();
globalThis.sessionStorage = { getItem: (k) => (smem.has(k) ? smem.get(k) : null), setItem: (k, v) => smem.set(k, String(v)), removeItem: (k) => smem.delete(k) };

const { serialize, parse } = await import('../src/lib/mdformat.js');
const { DropboxBackend } = await import('../src/backends/dropbox.js');
const { Store, migrateRefs } = await import('../src/store.js');

const strip = (d) => JSON.parse(JSON.stringify(d, (k, v) => (k === 'id' ? undefined : v)));
let n = 0;
const mk = () => `x${n++}`;

const sample = {
  settings: [{ id: 'a', key: 'main', value: { teacherInfo: '3학년 2반 | 담임', schoolLevel: 'secondary', showModified: false, taskSort: 'manual', cohortBase: 2010, contactMemo: '행정실 내선 201\n보건실 105', deptRules: '2026: 1-4 지능형소프트웨어과', peopleIgnore: ['홍대'], goals: [{ id: 'g1', title: '정보처리기사 실기', date: '2027-04-20', tag: '자격증' }],
    timetable: { 1: [{ subject: '정보', cls: '1-2', room: '컴퓨터실' }, '수학', '', '', '', '', '', '', '', '', '자습'], 2: ['', '사회'], 3: [], 4: [], 5: ['체육'] },
    bell: { arrival: '08:20', periodCount: 7, times: [{ start: '08:40', end: '09:30' }, { start: '09:40', end: '10:30' }], lunch: { start: '12:20', end: '13:10', after: 4 },
      dinner: { enabled: true, start: '17:20', end: '18:10' }, evening: [{ label: '야자1', start: '18:20', end: '19:40' }, { label: '방과후2', start: '', end: '' }],
      lessonLen: 50, breakLen: 10, csat: { lunch: { start: '11:30', end: '12:20' }, p4: { start: '12:20', end: '13:10' } } },
    courses: ['정보', { name: '인공지능 기초', short: 'AI' }], rooms: ['컴퓨터실'], classes: ['1-2'], homerooms: { '1-2': { main: '김담임', sub: '박부담' } } } }],
  students: [{ id: 'b2', uid: 'U9', studentNo: '임시1101', grade: 1, cls: 1, no: 1, name: '신입생', photo: '', entryYear: 2027, pastNos: { 1: '10101', 2: '20105' } },
    { id: 'b', uid: 'U1', studentNo: '10201', grade: 1, cls: 2, no: 1, name: '이몽룡', photo: '10201_이몽룡.jpg', gender: '남', email: 'a@b.kr', phone: '010-1234-5678', entryYear: 2026, dept: '뉴미디어소프트웨어과' }, { id: 'c', uid: 'U2', studentNo: '10202', grade: 1, cls: 2, no: 2, name: '성춘향', photo: '',
    statusLog: [{ date: '2026-04-01', type: '휴학', memo: '질병 | 장기 입원' }, { date: '2026-09-01', type: '복학', grade: 1 }, { date: '2026-12-01', type: '학년 변경', grade: 2 }],
    leaving: { type: '전학', date: '2027-01-15', memo: '이사' }, flags: ['good', 'watch'], flagMemo: '수학 영재\n교우 관계 살피기' }],
  schedule: [{ id: 'd', date: '2026-03-02', text: '입학식\n시업식' }, { id: 'd2', date: '2026-05-04', text: '재량휴업일', holiday: true }, { id: 'd3', date: '2026-11-05', text: '', csat: true }],
  days: [{ id: 'e', date: '2026-03-02', updatedAt: '2026-03-02T07:00:00.000Z', note: '교무회의 #회의\n## 줄 시작 샵도 보존', events: [{ id: 'ev1', start: '08:20', end: '', title: '아침 협의' }, { id: 'ev2', start: '15:30', end: '16:30', title: '교직원 회의 · 3층 회의실 #회의' }], body: 4, mind: 3, health: '아침 조깅 30분\n## 샵 줄', thanks: '동료 선생님 도움', study: '자격증 2장', allergy: { front: [138, 139, 163], back: [312], times: ['아침', '밤'], level: 3, med: true, medNote: '세티리진 1정 · 21시', memo: '새우 먹음' } }],
  lessons: [{ id: 'f', date: '2026-03-02', period: 1, subject: '정보', cls: '1-2', room: '컴퓨터실', content: '받아쓰기\n# 제목처럼 보이는 줄\n- 목록' }, { id: 'g', date: '2026-03-02', period: 3, subject: '', cls: '', room: '', content: '' }, { id: 'g3', date: '2026-03-02', period: 4, subject: '', cls: '2-1', room: '', content: '' }, { id: 'g2', date: '2026-03-02', period: 11, subject: '자습', cls: '', room: '', content: '수학 질문 받음' }],
  tasks: [{ id: 'h', text: '가정통신문 (2장)', created: '2026-03-02', doneDate: '2026-03-04', due: '2026-03-06', priority: 'A', order: 10, at: { date: '2026-03-04', slot: 'p3' }, result: '회수율 92% #가정통신\n> 미회수 3명은 다음 주\n\n- [ ] 이건 메모 속 글' }, { id: 'i', text: '회의', created: '2026-03-03', doneDate: null, repeat: '매주 월·수·금' }],
  attendance: [{ id: 'j', date: '2026-03-02', student: 'U2', type: '지각', reason: '질병', note: '병원 · 진료' },
    { id: 'j2', date: '2026-03-02', student: 'U1', type: '결석', reason: '질병', note: '독감A형', periods: [3, 4], subject: '인공지능 기초', cls: '1-2' }],
  counsel: [{ id: 'k', date: '2026-03-02', order: 0, text: '10201 이몽룡 울었다.\n달래줌', students: ['U1'] }, { id: 'l', date: '2026-03-02', order: 1, text: '## 성춘향 지각', students: [] }],
  records: [{ id: 'm', title: '독서록', created: '2026-03-05', doneDate: null, cls: '1-2', entries: { U1: 'O', U2: '미제출 | 다음주' } }],
  notes: [{ id: 'n1', text: '수행평가 채점\n# 마감 금요일', color: 'pink', x: 1210, y: 140, w: 220, h: 160 }, { id: 'n2', text: '', color: 'yellow', x: 5, y: 6, w: 200, h: 150, min: true }],
  docs: [{ id: 'dc2', kind: 'annual', period: '', title: '', file: '연간.png', rev: 1 },
    { id: 'dc4', kind: 'contacts', period: '', title: '교직원 비상연락망', file: '연락망.hwpx', rev: 1, src: 'hwpx', uploaded: '2026-03-02', pages: ['연락망_미리보기.png'], textFile: '연락망_본문.txt' },
    { id: 'dc1', kind: 'monthly', period: '2026-03', title: '3월 월중일정', file: '2026-03_월중일정.pdf', rev: 1, src: 'pdf', uploaded: '2026-03-01', pages: ['a_p1.jpg', 'a_p2.jpg'] },
    { id: 'dc3', kind: 'monthly', period: '2026-03', title: '3월 월중일정', file: '2026-03_월중일정_개정.pdf', rev: 2, src: 'pdf', uploaded: '2026-03-10', pages: ['b_p1.jpg'] }],
  trips: [{ id: 't', date: '2026-03-02', time: '13:00~17:00', place: '교육청', purpose: '정보교육 연수 · 1일차' }, { id: 't2', date: '2026-03-02', time: '', place: '', purpose: '' }],
  // 명부 파일은 사람(이름순) → 기관(이름순) 으로 쓴다
  people: [
    { id: 'p1', uid: 'p_kim', kind: 'person', name: '김민수', gender: '남', photo: 'p_kim.jpg', title: '부장, 선생님', org: '2학년부', phone: '010-1234-5678', email: 'kim@example.com', aliases: ['김쌤'], memo: '정보 | 방과후 담당', teacher: true, level: '중등', subject: '정보' },
    { id: 'p3', uid: 'p_alum', kind: 'alumni', name: '박선배', title: '', org: '○○대학교 컴퓨터공학과', phone: '', email: '', aliases: [], memo: '', gradYear: 2024, studentNo: '30105', dept: '뉴미디어소프트웨어과', stuUid: 'U0' },
    { id: 'p2', uid: 'p_edu', kind: 'org', name: '경기도교육청', title: '', org: '', phone: '031-000-0000', email: '', aliases: ['교육청', '도교육청'], memo: '' },
  ],
  // 관계: 김민수(사람)는 이몽룡의 아버지, 성춘향은 이몽룡의 누나
  relations: [{ id: 'r1', a: 'p:p_kim', b: 's:U1', kind: '아버지' }, { id: 'r2', a: 's:U2', b: 's:U1', kind: '기타', memo: '사촌 | 같은 반' }],
  health: [{ id: 'hl1', date: '2026-03-02', sleep: 430, bed: '23:40', wake: '06:50', sleepScore: 81, steps: 8120, exercise: 30, stress: 42, weight: 64.2 }, { id: 'hl2', date: '2026-03-03', steps: 0 }],
  // 대회·활동: 시작일 순
  contests: [
    { id: 'ct1', name: 'SW 공모전 | 2026', kind: '대회·공모전', host: '과학기술정보통신부', start: '2026-05-01', end: '2026-11-20', completion: true,
      summary: '## 목적\n- 소프트웨어 문제 해결 #공모전\n# 제목처럼 보이는 줄',
      links: [{ title: '공식 | 사이트', url: 'https://example.com/a?b=1|2' }], files: [{ title: '포스터', file: '2026_포스터.png', uploaded: '2026-05-01' }],
      stages: [{ id: 'st_1', name: '예선', start: '2026-09-01', end: '2026-09-30', memo: '온라인' }, { id: 'st_2', name: '본선', start: '2026-11-20' }],
      entries: [{ id: 'e1', team: '코딩왕', members: ['U1', 'U2'], results: { st_1: '통과', st_2: '참가' }, award: '금상', done: true, memo: '발표 | 시연', certs: ['SW_코딩왕_상장_a.pdf', 'SW_코딩왕_상장_b.jpg'] },
        { id: 'e2', team: '', members: ['U2'], results: { st_1: '탈락' }, award: '', memo: '' }] },
    { id: 'ct2', name: '여름 코딩 캠프', kind: '프로그램', stages: [], entries: [] },
  ],
  // 태그 카드: 고정한 것 먼저, 그다음 태그 이름순
  tagcards: [
    { id: 'tc2', tag: '진로캠프', status: 'active', start: '2026-05-01', pinned: true, memo: '## 목적\n1·2학년 대상\n예산 | 300만원',
      links: [{ title: '안내 | 공문', url: 'https://example.com/x?a=1|2' }], files: [{ title: '계획서', file: '진로캠프_계획서.hwpx', uploaded: '2026-04-01' }],
      stages: [{ id: 'st_1', name: '신청·공모', start: '2026-04-01', end: '2026-04-15' }, { id: 'st_2', name: '운영', start: '2026-05-01', memo: '강당' }],
      members: [{ ref: 'p:p_kim', role: '담당', memo: '' }, { ref: 's:U1', role: '참여 학생', memo: '조장' }, { ref: '', text: '외부강사 한빛', role: '강사', memo: '연락 | 대기' }] },
    { id: 'tc1', tag: '방과후', status: 'done', end: '2026-12-20' },
  ],
};

test('마크다운 왕복 변환이 손실 없이 동일', () => {
  const files = serialize(2026, sample);
  const back = parse(2026, files, mk);
  migrateRefs(back);
  const exp = strip(sample);
  exp.counsel[1].students = []; // 학생 인식은 별도 테스트에서 확인
  const got = strip(back);
  got.counsel[1].students = [];
  assert.deepEqual(got, exp);
  assert.ok(files.get('/2026학년도/학생명단.md').includes('| 10201 | 1 | 2 | 1 | 이몽룡 | 남 | a@b.kr | 010-1234-5678 | 2026 | 뉴미디어소프트웨어과 |  |  | 10201_이몽룡.jpg | U1 |'));
  assert.ok(files.get('/2026학년도/학사일정.md').includes('- 2026-05-04: [휴업] 재량휴업일'));
  assert.ok(files.get('/2026학년도/학사일정.md').includes('- 2026-11-05: [수능대비]\n'));
  assert.ok(files.get('/2026학년도/일지/2026-03-02.md').includes('- 10202 성춘향 · 지각'));
  assert.ok(files.get('/2026학년도/일지/2026-03-02.md').includes('- [3·4교시 인공지능 기초 1-2] 10201 이몽룡 · 결석 · 질병 · 독감A형'));
  assert.ok(files.get('/2026학년도/업무일지.md').includes('- [x] (A) 가정통신문 (2장) (작성 2026-03-02, 마감 2026-03-06, 완료 2026-03-04, 순서 10, 시각 2026-03-04 p3)'));
  assert.ok(files.get('/2026학년도/설정.md').includes('- 인공지능 기초 | AI'));
  assert.ok(files.get('/2026학년도/일지/2026-03-02.md').includes('## 노트\n\n교무회의 #회의'));
  assert.ok(files.get('/2026학년도/학사일정자료.md').includes('- [월중] 2026-03 · 3월 월중일정 · 2판 · 2026-03_월중일정_개정.pdf · 올림 2026-03-10 · 형식 pdf · 쪽 b_p1.jpg'));
  assert.ok(files.get('/2026학년도/일지/2026-03-02.md').includes('### 4교시 · - · 2-1'));
  assert.ok(files.get('/2026학년도/일지/2026-03-02.md').includes('## 출장\n\n- 13:00~17:00 · 교육청 · 정보교육 연수 · 1일차'));
  assert.ok(files.get('/2026학년도/일지/2026-03-02.md').includes('### 1교시 · 정보 · 1-2 · 컴퓨터실'));
  assert.ok(files.get('/2026학년도/일지/2026-03-02.md').includes('### 야자1 · 자습'));
  assert.ok(files.get('/2026학년도/설정.md').includes('| 야자1 | 18:20~19:40 |'));
});

test('사람이 손으로 쓴 마크다운도 읽는다', () => {
  const files = new Map([
    ['/2026학년도/업무일지.md', '# 업무일지\n- [x] 손으로 쓴 일\n- [ ] 할 일 (작성 2026-04-01)\n'],
    ['/2026학년도/일지/2026-04-01.md', '## 수업일지\n### 2교시: 과학\n실험\n\n## 메모\n개인 메모는 보존\n'],
  ]);
  const d = parse(2026, files, mk);
  assert.equal(d.tasks[0].doneDate, '2026-03-01');
  assert.equal(d.tasks[1].created, '2026-04-01');
  assert.equal(d.lessons[0].subject, '과학');
  assert.equal(d.lessons[0].content, '실험');
  const again = serialize(2026, d).get('/2026학년도/일지/2026-04-01.md');
  assert.ok(again.includes('## 메모\n개인 메모는 보존'));
});

// ---- 드롭박스 모의 서버 ----
function mockDropbox() {
  const fs = new Map(); // lower -> {path, rev, text}
  let rev = 0;
  const calls = [];
  globalThis.fetch = async (url, init = {}) => {
    const u = new URL(url);
    calls.push(u.pathname);
    const arg = init.headers?.['Dropbox-API-Arg'] ? JSON.parse(init.headers['Dropbox-API-Arg'].replace(/\\u([0-9a-f]{4})/g, (_, h) => String.fromCharCode(parseInt(h, 16)))) : null;
    const body = typeof init.body === 'string' ? JSON.parse(init.body) : null;
    const j = (o, s = 200) => new Response(JSON.stringify(o), { status: s });
    if (u.pathname === '/2/files/list_folder') {
      const pre = body.path.toLowerCase() + '/';
      const entries = [...fs.values()].filter((f) => f.path.toLowerCase().startsWith(pre)).map((f) => ({ '.tag': 'file', name: f.path.split('/').pop(), path_lower: f.path.toLowerCase(), path_display: f.path, rev: f.rev }));
      if (!entries.length) return j({ error_summary: 'path/not_found/..' }, 409);
      return j({ entries, has_more: false });
    }
    if (u.pathname === '/2/files/download') return new Response(fs.get(arg.path.toLowerCase()).text);
    if (u.pathname === '/2/files/upload') {
      const k = arg.path.toLowerCase();
      const cur = fs.get(k);
      const m = arg.mode['.tag'];
      if ((m === 'add' && cur) || (m === 'update' && cur?.rev !== arg.mode.update)) return j({ error_summary: 'path/conflict/file/..' }, 409);
      const text = new TextDecoder().decode(init.body);
      const f = { path: arg.path, rev: `r${++rev}`, text };
      fs.set(k, f);
      return j({ path_display: f.path, rev: f.rev });
    }
    if (u.pathname === '/2/files/delete_v2') { fs.delete(body.path.toLowerCase()); return j({}); }
    return j({ error_summary: 'unmocked ' + u.pathname }, 400);
  };
  return { fs, calls };
}

test('드롭박스: 저장 → 다시 불러오기, 바뀐 파일만 업로드, 충돌 시 덮어쓰지 않음', async () => {
  const { fs, calls } = mockDropbox();
  localStorage.setItem('sn:dropbox', JSON.stringify({ accessToken: 't', refreshToken: 'r', expiresAt: Date.now() + 3600e3 }));

  const s = new Store(new DropboxBackend());
  await s.load(2026);
  s.work.students.push({ id: 'n_1', uid: 'U1', no: 1, name: '이몽룡' });
  s.setLesson('2026-03-02', 1, { content: '받아쓰기' });
  s.setCounselText('2026-03-02', '이몽룡 울었다');
  let r = await s.save(['2026-03-02']);
  assert.ok(r.ok, JSON.stringify(r));
  assert.ok(fs.has('/2026학년도/학생명단.md'));
  assert.ok(fs.get('/2026학년도/일지/2026-03-02.md').text.includes('이몽룡 울었다'));

  // 다른 기기에서 불러오기 (캐시 없음)
  mem.delete('sn:dropbox:cache');
  const s2 = new Store(new DropboxBackend());
  await s2.load(2026);
  assert.equal(s2.work.counsel[0].students[0], 'U1');
  assert.equal(s2.lessonsFor('2026-03-02', 1)[0].content, '받아쓰기');

  // 업무만 추가 → 업무일지.md 하나만 업로드
  calls.length = 0;
  s.work.tasks.push({ id: 'n_t', text: '회의', created: '2026-03-02', doneDate: null }); s.markDirty();
  r = await s.save();
  assert.ok(r.ok);
  assert.deepEqual(calls.filter((c) => c === '/2/files/upload').length, 1);

  // s2 가 같은 날 일지를 먼저 고침 → s 의 저장은 충돌
  s2.setCounselText('2026-03-02', '이몽룡 웃었다'); await s2.save(['2026-03-02']);
  s.setCounselText('2026-03-02', '이몽룡 화났다');
  r = await s.save(['2026-03-02']);
  assert.equal(r.ok, false);
  assert.match(r.error, /다른 기기/);
  assert.ok(fs.get('/2026학년도/일지/2026-03-02.md').text.includes('웃었다'));
  assert.equal(s.dirty, true);
  // 한 번 더 저장하면 덮어씀
  r = await s.save(['2026-03-02']);
  assert.ok(r.ok, JSON.stringify(r));
  assert.ok(fs.get('/2026학년도/일지/2026-03-02.md').text.includes('화났다'));

  // 하루치 기록(수업·상담·일지 항목)이 모두 없어지면 파일 삭제
  s.work.counsel = s.work.counsel.filter((c) => c.date !== '2026-03-02');
  s.setLesson('2026-03-02', 1, { content: '' });
  s.work.days = s.work.days.filter((d) => d.date !== '2026-03-02');
  r = await s.save();
  assert.ok(r.ok, JSON.stringify(r));
  assert.equal(fs.has('/2026학년도/일지/2026-03-02.md'), false);
});

test('드롭박스: 학생 사진은 {학년도}/사진/학번_이름.jpg', async () => {
  const { fs } = mockDropbox();
  localStorage.setItem('sn:dropbox', JSON.stringify({ accessToken: 't', refreshToken: 'r', expiresAt: Date.now() + 3600e3 }));
  const b = new DropboxBackend();
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (url, init = {}) => {
    if (String(url).endsWith('/files/upload') && init.body instanceof Blob) init = { ...init, body: new Uint8Array(await init.body.arrayBuffer()) };
    return realFetch(url, init);
  };
  const name = await b.savePhoto(2026, { uid: 'U1', studentNo: '10201', name: '이몽룡', photo: '' }, new Blob(['jpg']));
  assert.equal(name, '10201_이몽룡.jpg');
  assert.ok(fs.has('/2026학년도/사진/10201_이몽룡.jpg'));
});

test('예전 태그.md (표 하나) 도 읽는다', async () => {
  const { parse } = await import('../src/lib/mdformat.js');
  const old = '# 태그 (2026학년도)\n\n| 태그 | 상태 | 시작 | 끝 | 고정 | 설명 |\n|---|---|---|---|---|---|\n| #방과후 | 진행 중 | 2026-03-02 |  | 📌 | 강사 채용 |\n';
  let n = 0;
  const d = parse(2026, new Map([['/2026학년도/태그.md', old]]), () => `x${n++}`);
  assert.deepEqual(d.tagcards.map((c) => [c.tag, c.status, c.start, c.pinned, c.memo]), [['방과후', 'active', '2026-03-02', true, '강사 채용']]);
});

test('대회·활동: 예전 종류(대회·공모전 따로)는 하나로', () => {
  const files = new Map([['/2026학년도/대회·활동.md', '# 대회·활동\n\n## 가\n\n- 종류: 공모전\n\n## 나\n\n- 종류: 대회\n\n## 다\n\n- 종류: 프로그램\n']]);
  const back = parse(2026, files, mk);
  assert.deepEqual(back.contests.map((c) => c.kind), ['대회·공모전', '대회·공모전', '프로그램']);
});

test('드롭박스 캐시는 계정(account_id)마다 따로', () => {
  const d = new DropboxBackend();
  d.session = { accessToken: 'x', accountId: 'dbid:AAA' };
  d.writeCache({ '/2026학년도/설정.md': { rev: '1', text: 'A 계정' } });
  assert.equal(d.readCache()['/2026학년도/설정.md'].text, 'A 계정');
  d.session = { accessToken: 'y', accountId: 'dbid:BBB' }; // 같은 메일의 다른 계정
  assert.equal(d.readCache()['/2026학년도/설정.md'], undefined);
});
