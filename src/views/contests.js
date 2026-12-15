// 대회·활동 탭: 대회·공모전·프로그램 목록과 상세(개요·일정·자료·참가 학생/팀·단계별 결과·수상·수료)
import { h, fill, newId, toast, confirmDialog, modal, downloadBlob, koDate, today, pickFile } from '../lib/util.js';
import { KINDS, DEFAULT_KIND, thumbOf, RESULTS, AWARDS, STAGE_PRESETS, STATUS, FILES_FOLDER, stageId, spanOf, contestStatus, nextEvent, awardCount, contestSheets, resultText, activityRows, ACTIVITY_HEAD, activityRowCells } from '../lib/contests.js';
import { studentLabel, resolveRef, cleanNo } from '../lib/students.js';
import { parseTeamsLocal, normTeams, teamMemo } from '../lib/teamparse.js';
import { loadAI, aiReady, parseTeamsAI } from '../lib/ai.js';
import { renderMd } from '../lib/notemd.js';
import { xlsxBlob } from '../lib/xlsx.js';
import { mentionInline } from './mentions.js';
import { scrollToDetail } from './ui.js';
import { pdfToImages } from '../lib/docfiles.js';
import { resizeImage } from '../lib/photos.js';
import { isDesktop } from '../lib/desktop.js';
import { attachStudentSuggest } from './suggest.js';
import { createSheet } from './sheet.js';
import { summaryBlock, stagesBlock, resourcesBlock, projectsOf, sheetLinks } from './projectparts.js';

const safe = (s) => String(s || '').replace(/[\\/:*?"<>|]/g, '').replace(/\s+/g, '_').slice(0, 60) || '파일';
const dd = (n) => (n === 0 ? 'D-day' : n > 0 ? `D-${n}` : `D+${-n}`);
const ddClass = (n) => (n < 0 ? '.over' : n <= 3 ? '.soon' : '');

export function openContest(app, id) {
  app.contestView = { ...(app.contestView || {}), sel: id };
  app.tab = 'contests';
  app.render();
}

const grow = (el) => {
  const fit = () => { el.style.height = 'auto'; el.style.height = el.scrollHeight + 2 + 'px'; };
  el.addEventListener('input', fit);
  requestAnimationFrame(fit);
  return el;
};

export function renderContests(app) {
  const { store } = app;
  const v = (app.contestView ||= { sel: '', q: '', status: '' });
  const t = today();
  const list = (store.work.contests || []);
  const order = { active: 0, soon: 1, done: 2 };
  const filterList = (q) => list
    .filter((c) => (!v.status || contestStatus(c, t) === v.status) && (!q || [c.name, c.host, c.kind, c.summary].some((x) => (x || '').includes(q))))
    .sort((a, b) => order[contestStatus(a, t)] - order[contestStatus(b, t)]
      || (nextEvent(a, t)?.date || spanOf(a).end || '9999').localeCompare(nextEvent(b, t)?.date || spanOf(b).end || '9999')
      || a.name.localeCompare(b.name, 'ko'));
  if (v.sel) v.sel = store.currentId(v.sel);
  const sel = list.find((c) => c.id === v.sel) || null;

  const add = () => {
    const c = { id: newId(), name: '새 대회', kind: DEFAULT_KIND, start: '', end: '', stages: [], entries: [] };
    store.work.contests.push(c);
    store.markDirty();
    v.sel = c.id;
    app.render();
    requestAnimationFrame(() => { const el = document.querySelector('.contest-name'); el?.focus(); el?.select(); });
  };
  // 검색칸에 칠 때는 목록만 다시 그린다 (포커스·한글 조합 유지)
  const listBox = h('div.contest-list-box');
  const search = h('input', { type: 'search', placeholder: '이름·주최로 찾기', 'data-keep': 'contest-search', value: v.q, oninput: (e) => { v.q = e.target.value; clearTimeout(search.t); search.t = setTimeout(() => drawList(filterList(v.q)), 150); } });
  const left = h('section.card.contest-list-card', { 'data-scroll-key': 'contest-card' },
    h('div.card-head', h('h2', `대회·활동 (${list.length})`),
      h('div.row', { style: { margin: 0, gap: '6px' } },
        h('button.small.primary', { onclick: add }, '+ 새로 만들기'),
        list.length ? h('button.small', { title: '모든 대회·활동의 참가 학생을 엑셀로', onclick: () => exportAll(app) }, '⬇ 엑셀') : null)),
    search,
    h('div.chips', [['', '전체'], ['active', STATUS.active], ['soon', STATUS.soon], ['done', STATUS.done]].map(([k, l]) =>
      h(`button.chip-btn${(v.status || '') === k ? '.active' : ''}`, { onclick: () => { v.status = k; app.render(); } }, l))),
    listBox);
  const drawList = (shown) => fill(listBox, shown.length ? h('ul.contest-list', shown.map((c) => {
      const st = contestStatus(c, t);
      const nx = nextEvent(c, t);
      const sp = spanOf(c);
      const people = new Set((c.entries || []).flatMap((e) => e.members || [])).size;
      const aw = awardCount(c);
      return h(`li${c.id === v.sel ? '.active' : ''}${st === 'done' ? '.done' : ''}`, { onclick: () => { v.sel = c.id; app.render(); scrollToDetail('.contests-page > section.card:last-child'); } },
        h('div.contest-li-top', h(`span.kind-badge.k-${KINDS.indexOf(c.kind)}`, c.kind || DEFAULT_KIND), h('strong', c.name || '(이름 없음)'),
          nx && st !== 'done' ? h(`span.due-btn${ddClass(nx.n)}`, { title: `${nx.label} ${nx.date}` }, dd(nx.n)) : null),
        h('div.muted.small', [sp.start || sp.end ? `${sp.start ? koDate(sp.start).replace(/\s*\(.\)/, '') : ''} ~ ${sp.end ? koDate(sp.end).replace(/\s*\(.\)/, '') : ''}` : '기간 미정',
          nx && st !== 'done' ? `다음: ${nx.label}` : STATUS[st], people ? `${people}명` : '', aw ? `🏆 ${aw}` : ''].filter(Boolean).join(' · ')));
    })) : h('p.muted', list.length ? '맞는 항목이 없습니다.' : '대회·공모전·캠프 같은 활동을 만들어 개요·일정·자료와 참가 학생, 단계별 결과, 수상·수료를 관리하세요.'));
  drawList(filterList(v.q));

  const right = sel ? detail(app, sel) : h('section.card', h('div.card-head', h('h2', '대회·활동')),
    h('div.help',
      h('p', '대회·공모전·프로그램(캠프·연수 등)마다 한 장씩 만들어 관리합니다.'),
      h('ul',
        h('li', '개요와 주요 자료(포스터·사이트·안내 문서), 접수·예선·본선 같은 단계별 일정을 적어 두면 교사수첩 그날에도 보이고 D-day 로 따라갑니다.'),
        h('li', '참가는 팀(또는 개인)마다 한 줄: 학생, 단계별 결과(통과·탈락…), 수상, 수료를 표처럼 적습니다. 엑셀로 내려받을 수 있습니다.'),
        h('li', '학생관리에서 학생마다, 보고서 > 학생 활동에서 학급별로 모아 봅니다.')),
      h('p.muted.small', '학년도 폴더의 "대회·활동.md"에 저장되고, 파일은 "대회·활동자료" 폴더에 들어갑니다.')));
  return h('div.split.contests-page', left, right);
}

function detail(app, c) {
  const { store } = app;
  const t = today();
  const dirty = () => store.markDirty();
  const label = (uid) => store.label(uid);
  c.stages ||= []; c.entries ||= [];

  // ----- 기본 정보 ----- (이름을 고치면 목록에 반영하되, 포커스가 이 영역을 떠날 때 다시 그린다)
  let namePending = false;
  const head = h('div.contest-head', { onfocusout: (e) => { if (namePending && !head.contains(e.relatedTarget)) { namePending = false; setTimeout(() => app.render(), 0); } } },
    h('input.contest-name', { value: c.name, 'aria-label': '대회·활동 이름', placeholder: '이름 (예: 2026 SW 공모전)', oninput: (e) => { c.name = e.target.value; dirty(); }, onchange: () => { namePending = true; } }),
    h('div.row', { style: { gap: '6px' } },
      h('div.chips', { style: { margin: 0 } }, KINDS.map((k) => h(`button.chip-btn${c.kind === k ? '.active' : ''}`, { onclick: () => { c.kind = k; dirty(); app.render(); } }, k))),
      h('label.check.small', h('input', { type: 'checkbox', checked: !!c.completion, onchange: (e) => { c.completion = e.target.checked; dirty(); app.render(); } }), ' 수료 관리')),
    h('div.inline-form.contest-meta',
      h('label', '주최', h('input', { value: c.host || '', placeholder: '주최·주관', style: { width: '14em' }, oninput: (e) => { c.host = e.target.value; dirty(); } })),
      h('label', '기간', h('input', { type: 'date', value: c.start || '', onchange: (e) => { c.start = e.target.value; dirty(); app.render(); } })),
      h('span', '~'),
      h('input', { type: 'date', value: c.end || '', 'aria-label': '끝', onchange: (e) => { c.end = e.target.value; dirty(); app.render(); } })));

  // ----- 개요 · 일정 · 자료 (태그 카드와 함께 쓰는 칸) -----
  const summaryCard = summaryBlock(app, c, 'summary', { view: (app.contestView.summaryView ||= {}), placeholder: '개요 — 목적, 대상, 주제, 참가 방법, 유의 사항 등. ## 제목, - 목록, #태그 를 쓸 수 있어요.' });
  const stagesCard = stagesBlock(app, c, { presets: STAGE_PRESETS, hint: '접수·예선·본선처럼 단계를 넣으면 날짜를 따라가고, 참가 표에 단계별 결과 칸이 생깁니다.',
    beforeRemove: async (s) => {
      const used = c.entries.some((e) => e.results?.[s.id]);
      if (used && !(await confirmDialog('단계 지우기', `"${s.name}" 단계와 이 단계의 참가 결과를 지울까요?`, '지우기'))) return false;
      for (const e of c.entries) if (e.results) delete e.results[s.id];
      return true;
    } });
  const resCard = resourcesBlock(app, c, { folder: FILES_FOLDER, base: c.name });

  // ----- 참가 (스프레드시트처럼: 바로 고치기, 엑셀·구글 시트에서 붙여넣기) -----
  const idx = store.studentIndex();
  /** "20101 김민준, 20102 이서연" / "20101 20102" / "김민준 이서연" → uid 들 + 못 찾은 것 */
  const parseMembers = (text) => {
    const refs = String(text || '').split(/[,\s;/·]+/).filter(Boolean).map((x) => resolveRef(x, idx) || x);
    const found = refs.filter((r) => typeof r !== 'string');
    const miss = refs.filter((r) => typeof r === 'string' && !found.some((x) => x.name === r));
    return { uids: [...new Set(found.map((x) => x.uid))], miss };
  };
  const sumEl = h('h3', { style: { margin: 0 } });
  const drawSum = () => {
    const members = new Set(c.entries.flatMap((e) => e.members || []));
    sumEl.textContent = `참가 (${c.entries.length}줄 · ${members.size}명${awardCount(c) ? ` · 🏆 ${awardCount(c)}` : ''}${c.completion ? ` · 수료 ${c.entries.filter((e) => e.done).length}` : ''})`;
  };
  drawSum();
  const memoLinks = sheetLinks(app);
  const sheet = createSheet({
    rows: () => c.entries,
    addRow: () => { const e = { id: newId(), team: '', members: [], results: {}, award: '', memo: '' }; c.entries.push(e); return e; },
    removeRows: (list) => { c.entries = c.entries.filter((e) => !list.includes(e)); },
    onChange: () => { dirty(); drawSum(); },
    snapshot: () => JSON.stringify(c.entries),
    restore: (snap) => { c.entries = JSON.parse(snap); },
    ghostText: '여기에 쓰거나 붙여넣으면 새 줄',
    attachEditor: (ed) => attachStudentSuggest(ed, () => store.work.students, () => store.work.people, () => store.tagList()),
    columns: [
      { key: 'team', title: '팀', width: 8, get: (e) => e.team || '', set: (e, v) => { e.team = v.trim(); } },
      { key: 'members', title: '학생 (학번·이름)', width: 16, wrap: true, get: (e) => (e.members || []).map(label).join(', '),
        set: (e, v) => { const { uids, miss } = parseMembers(v); e.members = uids; return miss.length ? `학생을 찾지 못했습니다: ${miss.join(', ')}` : ''; } },
      ...c.stages.map((stg) => ({ key: stg.id, title: stg.name, width: 5.5, type: 'list', options: RESULTS,
        get: (e) => e.results?.[stg.id] || '', set: (e, v) => { e.results ||= {}; if (v.trim()) e.results[stg.id] = v.trim(); else delete e.results[stg.id]; } })),
      { key: 'award', title: '수상', width: 7, type: 'list', options: AWARDS, get: (e) => e.award || '', set: (e, v) => { e.award = v.trim(); } },
      ...(c.completion ? [{ key: 'done', title: '수료', width: 3.5, type: 'bool', get: (e) => !!e.done, set: (e, v) => { if (v) e.done = true; else delete e.done; } }] : []),
      { key: 'memo', title: '메모', width: 12, wrap: true, get: (e) => e.memo || '', set: (e, v) => { e.memo = v; }, render: (e) => memoLinks(e.memo) },
    ],
  });
  const entriesCard = h('div.contest-block',
    h('div.card-head', { style: { margin: '18px 0 8px' } }, sumEl,
      h('div.row', { style: { margin: 0, gap: '6px' } },
        h('button.small', { title: '신청서·구글 폼 결과 같은 명단 글을 붙여 넣으면 팀·학생·지도교사를 나눠 넣어요', onclick: () => pasteRoster(app, c) }, '📋 참가 명단 붙여넣기'),
        h('button.small', { onclick: () => downloadBlob(xlsxBlob(contestSheets(c, label, store.work.students)), `${safe(c.name)}.xlsx`) }, '⬇ 엑셀로 내려받기'))),
    h('p.muted.small.sheet-help', '스프레드시트처럼 칸을 눌러 바로 쓰고, 엑셀·구글 시트에서 복사한 표를 Ctrl+V 로 붙여 넣을 수 있어요. 학생 칸은 "20101 20102"처럼 학번이나 이름을 쉼표·띄어쓰기로. 줄 번호를 눌러 고른 뒤 Delete 로 줄 지우기, Ctrl+Z 되돌리기. ', sheet.statusEl),
    sheet);

  const certCard = certBlock(app, c);

  const st = contestStatus(c, t);
  const nx = nextEvent(c, t);
  return h('section.card.contest-detail',
    h('div.card-head', h('h2', `${c.kind || DEFAULT_KIND} · ${STATUS[st]}`, nx && st !== 'done' ? h(`span.due-btn${ddClass(nx.n)}`, `${nx.label} ${dd(nx.n)}`) : null),
      h('div.row', { style: { margin: 0, gap: '6px' } },
        h('button.small', { onclick: () => { app.contestView.sel = ''; app.render(); } }, '닫기'),
        h('button.small.danger', { onclick: async () => {
          if (!(await confirmDialog('대회·활동 지우기', `"${c.name}"과 참가 기록을 모두 지울까요? 올린 파일도 지웁니다.`, '지우기'))) return;
          for (const f of c.files || []) { try { await store.backend.deleteFile?.(store.year, FILES_FOLDER, f.file); } catch { /* 없음 */ } }
          store.work.contests = store.work.contests.filter((x) => x !== c); dirty(); app.contestView.sel = ''; app.render();
        } }, '지우기'))),
    head,
    summaryCard,
    stagesCard,
    resCard,
    entriesCard,
    certCard);
}

// ----- 상장·증빙: 참가 줄마다 파일(PDF·사진) 올리기, 썸네일 -----
const CERT_ACCEPT = 'application/pdf,image/*';
const THUMB_SIZE = 480;

/** 첫 쪽(또는 사진)을 작은 그림으로 */
async function makeThumb(file) {
  if (/\.pdf$/i.test(file.name) || file.type === 'application/pdf') {
    const { images } = await pdfToImages(file, { maxPages: 1, longSide: THUMB_SIZE });
    return images[0] || null;
  }
  if ((file.type || '').startsWith('image/')) return resizeImage(file, THUMB_SIZE, 0.82, 'image/jpeg');
  return null;
}

const entryName = (store, e) => e.team || (e.members || []).map((u) => store.label(u)).join(', ') || '(이름 없음)';

/** 상장 파일 올리기 → 파일 이름들 */
async function uploadCerts(app, c, e, files) {
  const { store } = app;
  if (!store.backend.putFile) { toast('이 저장소는 파일을 지원하지 않습니다.', 'error'); return; }
  e.certs ||= [];
  let n = 0;
  for (const file of files) {
    const ext = (file.name.match(/\.[^.]+$/)?.[0] || '').toLowerCase();
    const name = `${safe(c.name)}_${safe(entryName(store, e))}_상장_${Date.now().toString(36)}${n}${ext}`;
    toast(`상장을 올리는 중… (${n + 1}/${files.length})`);
    try {
      await store.backend.putFile(store.year, FILES_FOLDER, name, file);
      try { const th = await makeThumb(file); if (th) await store.backend.putFile(store.year, FILES_FOLDER, thumbOf(name), th); } catch { /* 썸네일은 없어도 됨 */ }
      e.certs.push(name);
      n++;
    } catch (err) { toast(`올리지 못했습니다: ${err.message}`, 'error'); }
  }
  if (n) { store.markDirty(); await app.save({ silent: true }); toast(`상장 ${n}개를 올렸어요.`, 'ok'); }
}

/** 썸네일 하나 (누르면 크게 보기) */
export function certThumb(app, c, e, file, { onDelete, size = 'normal' } = {}) {
  const { store } = app;
  const box = h(`button.cert-thumb${size === 'small' ? '.small' : ''}`, { type: 'button', title: '크게 보기', onclick: () => viewCert(app, c, e, file, onDelete) },
    h('span.cert-ph', /\.pdf$/i.test(file) ? 'PDF' : '🏅'));
  store.backend.fileUrl?.(store.year, FILES_FOLDER, thumbOf(file)).then((url) => {
    if (url) fill(box, h('img', { src: url, alt: `${entryName(store, e)} 상장`, loading: 'lazy', onerror: (ev) => ev.target.remove() }));
  }).catch(() => {});
  return box;
}

/** 크게 보기: 사진은 그대로, PDF 는 썸네일 + 열기·받기 */
export async function viewCert(app, c, e, file, onDelete) {
  const { store } = app;
  const url = await store.backend.fileUrl?.(store.year, FILES_FOLDER, file).catch(() => null);
  if (!url) { toast('파일을 찾지 못했어요.', 'error'); return; }
  const pdf = /\.pdf$/i.test(file);
  const thumbUrl = pdf ? await store.backend.fileUrl?.(store.year, FILES_FOLDER, thumbOf(file)).catch(() => null) : null;
  const big = h('div.cert-view', pdf
    ? (thumbUrl ? h('img', { src: thumbUrl, alt: '상장 첫 쪽' }) : h('p.muted', 'PDF 파일입니다.'))
    : h('img', { src: url, alt: '상장' }));
  const act = await modal(`${c.name} · ${entryName(store, e)}${e.award ? ` · ${e.award}` : ''}`, big, [
    ...(onDelete ? [{ label: '지우기', value: 'del' }] : []),
    ...(pdf && !isDesktop() ? [{ label: '새 창으로 열기', value: 'open' }] : []),
    { label: '받기', value: 'get' },
    { label: '닫기', value: null, primary: true },
  ]);
  if (act === 'open') window.open(url, '_blank', 'noopener');
  if (act === 'get') downloadBlob(await (await fetch(url)).blob(), file);
  if (act === 'del' && (await confirmDialog('상장 지우기', '이 상장 파일을 지울까요?', '지우기'))) onDelete();
}

function certBlock(app, c) {
  const { store } = app;
  const wrap = h('div.cert-list');
  const draw = () => {
    const list = (c.entries || []).filter((e) => e.team || e.members?.length);
    // 수상한 줄 먼저
    list.sort((a, b) => (b.award ? 1 : 0) - (a.award ? 1 : 0));
    fill(wrap, ...(list.length ? list.map((e) => {
      const input = h('input', { type: 'file', multiple: true, accept: CERT_ACCEPT, style: { display: 'none' },
        onchange: async (ev) => { const fl = [...ev.target.files]; ev.target.value = ''; if (fl.length) { await uploadCerts(app, c, e, fl); draw(); } } });
      const del = (file) => async () => {
        try { await store.backend.deleteFile?.(store.year, FILES_FOLDER, file); await store.backend.deleteFile?.(store.year, FILES_FOLDER, thumbOf(file)); } catch { /* 이미 없음 */ }
        e.certs = (e.certs || []).filter((x) => x !== file);
        if (!e.certs.length) delete e.certs;
        store.markDirty(); await app.save({ silent: true }); draw();
      };
      const row = h('div.cert-row',
        h('div.cert-who', h('strong', entryName(store, e)), e.award ? h('span.award', ` 🏆 ${e.award}`) : null,
          e.team && e.members?.length ? h('div.muted.small', e.members.map((u) => store.label(u)).join(', ')) : null),
        h('div.cert-thumbs', ...(e.certs || []).map((f) => certThumb(app, c, e, f, { onDelete: del(f) })),
          input, h('button.small.cert-add', { type: 'button', title: 'PDF 나 사진(스캔·촬영)을 고르거나 여기로 끌어다 놓으세요', onclick: () => input.click() }, '+ 상장')));
      // 끌어다 놓기
      row.addEventListener('dragover', (ev) => { ev.preventDefault(); row.classList.add('drop'); });
      row.addEventListener('dragleave', () => row.classList.remove('drop'));
      row.addEventListener('drop', async (ev) => {
        ev.preventDefault(); row.classList.remove('drop');
        const fl = [...(ev.dataTransfer?.files || [])].filter((f) => /pdf|image/.test(f.type) || /\.pdf$/i.test(f.name));
        if (fl.length) { await uploadCerts(app, c, e, fl); draw(); }
      });
      return row;
    }) : [h('p.muted.small', '참가 줄을 먼저 넣으면 줄마다 상장을 올릴 수 있어요.')]));
  };
  draw();
  const n = (c.entries || []).reduce((k, e) => k + (e.certs?.length || 0), 0);
  return h('div.contest-block',
    h('div.card-head', { style: { margin: '18px 0 8px' } }, h('h3', { style: { margin: 0 } }, `🏅 상장·증빙${n ? ` (${n})` : ''}`)),
    h('p.muted.small', '수상 상장이나 수료증을 PDF·사진으로 올려 두세요. 첫 쪽을 작은 그림으로 만들어 보여 줘요. 학생관리와 학생 정보 창의 대회·활동에서도 보여요.'),
    wrap);
}

// ----- 참가 명단 붙여넣기: 글 → (AI 또는 규칙) → 미리 보기 → 참가 줄·학생 연락처 -----
async function pasteRoster(app, c) {
  const { store } = app;
  const ai = loadAI();
  const ready = aiReady(ai);
  const ta = h('textarea.roster-paste', { rows: 10, placeholder: '예) 팀 이름, 팀장 학번·이름·전화, 지도교사, 팀원(학번/이름/전화)… 를 한 줄에 한 팀씩\n엑셀·구글 시트에서 복사해 그대로 붙여 넣어도 돼요.' });
  const body = h('div',
    h('p.muted.small', '참가 신청 명단을 붙여 넣으세요. 팀 이름, 팀장, 지도교사, 팀원을 나눠 미리 보여 드리고, 확인한 뒤에 넣어요. 전화번호·메일은 학생관리의 연락처에 넣고(비어 있을 때), 팀장·지도교사는 그 팀의 메모에 적어요.'),
    ta,
    ready ? null : h('p.muted.small', 'AI 가 연결되어 있지 않아 규칙으로 읽어요 (한 줄에 한 팀, 탭으로 나뉜 표). 모양이 다른 명단은 설정 > AI 를 연결하면 더 잘 읽어요.'));
  requestAnimationFrame(() => ta.focus());
  const how = await modal('참가 명단 붙여넣기', body, [
    { label: '취소', value: null },
    ...(ready ? [{ label: '규칙으로 읽기', value: 'local' }, { label: '✨ AI 로 읽기', value: 'ai', primary: true }] : [{ label: '읽기', value: 'local', primary: true }]),
  ]);
  const text = ta.value.trim();
  if (!how || !text) return;
  let teams;
  try {
    if (how === 'ai') { toast('AI 가 명단을 읽는 중…'); teams = normTeams(await parseTeamsAI(ai, text)); } else teams = parseTeamsLocal(text);
  } catch (e) { toast(`명단을 읽지 못했어요: ${e.message}`, 'error'); return; }
  if (!teams.length) { toast('명단에서 팀이나 학생을 찾지 못했어요.', 'error'); return; }
  await rosterPreview(app, c, teams);
}

/** 학번·이름으로 학생 찾기 → { st, state: ok | nameDiff | byName | missing } */
function matchStudent(store, m) {
  const list = store.work.students;
  const no = cleanNo(m.no || '');
  const byNo = no ? list.find((s) => cleanNo(s.studentNo) === no) : null;
  if (byNo) return { st: byNo, state: !m.name || byNo.name === m.name ? 'ok' : 'nameDiff' };
  const named = m.name ? list.filter((s) => s.name === m.name) : [];
  if (named.length === 1) return { st: named[0], state: 'byName' };
  return { st: null, state: 'missing' };
}

async function rosterPreview(app, c, teams) {
  const { store } = app;
  const opt = { contacts: true };
  const rows = teams.map((t) => ({ ...t, on: true, members: t.members.map((m) => ({ ...m, ...matchStudent(store, m), replace: {} })) }));
  const STATE = { ok: ['✓', '명단과 같아요'], nameDiff: ['⚠', '학번은 있는데 이름이 달라요'], byName: ['⚠', '학번이 없거나 달라 이름으로 찾았어요'], missing: ['✗', '학생 명단에 없어요 (메모에만 적어요)'] };
  const contactLine = (m) => {
    if (!m.st) return null;
    const out = [];
    for (const k of ['phone', 'email']) {
      const v = m[k];
      if (!v) continue;
      const cur = m.st[k] || '';
      if (!cur) out.push(h('span.roster-new', `${k === 'phone' ? '☎' : '✉'} 새로 ${v}`));
      else if (cur.replace(/\s/g, '') !== v.replace(/\s/g, '')) {
        out.push(h('label.check.small.roster-diff', h('input', { type: 'checkbox', onchange: (e) => { m.replace[k] = e.target.checked; } }), ` ${k === 'phone' ? '☎' : '✉'} 지금 ${cur} → ${v} 로 바꾸기`));
      }
    }
    return out.length ? h('div.roster-contact', ...out) : null;
  };
  const used = new Map();
  for (const r of rows) for (const m of r.members) if (m.st) used.set(m.st.uid, (used.get(m.st.uid) || 0) + 1);
  const nMissing = rows.reduce((n, r) => n + r.members.filter((m) => !m.st).length, 0);
  const body = h('div',
    h('p.muted.small', `${rows.length}팀 · ${rows.reduce((n, r) => n + r.members.length, 0)}명을 찾았어요.${nMissing ? ` 학생 명단에 없는 ${nMissing}명은 팀 메모에만 적어요.` : ''} 팀 이름·지도교사는 고칠 수 있어요.`),
    h('label.check.small', h('input', { type: 'checkbox', checked: true, onchange: (e) => (opt.contacts = e.target.checked) }), ' 전화번호·메일을 학생관리 연락처에 넣기 (비어 있는 칸만, 다른 번호는 고른 것만 바꿔요)'),
    h('div.tidy-list', rows.map((r) => h('div.tidy-item',
      h('div.row', { style: { margin: 0, gap: '8px', alignItems: 'center' } },
        h('input', { type: 'checkbox', checked: true, 'aria-label': '이 팀 넣기', onchange: (e) => (r.on = e.target.checked) }),
        h('input.roster-team', { value: r.team, placeholder: '팀 이름 (개인 참가면 비워 둬요)', oninput: (e) => (r.team = e.target.value) }),
        h('label.small', '지도교사 ', h('input.roster-teacher', { value: r.teacher, placeholder: '없음', oninput: (e) => (r.teacher = e.target.value) }))),
      h('ul.roster-members', r.members.map((m) => h(`li.st-${m.state}`,
        h('span.roster-mark', { title: STATE[m.state][1] }, STATE[m.state][0]), ' ',
        m.leader && r.members.length > 1 ? h('span.chip', '팀장') : null, ' ',
        h('strong', `${m.no} ${m.name}`),
        m.state === 'nameDiff' || m.state === 'byName' ? h('span.muted.small', ` → 명단: ${m.st.studentNo} ${m.st.name}`) : null,
        m.st && used.get(m.st.uid) > 1 ? h('span.muted.small', ' · 다른 팀에도 있어요') : null,
        m.state === 'missing' ? h('span.muted.small', ` · ${STATE.missing[1]}`) : null,
        opt.contacts ? contactLine(m) : null))),
      h('div.muted.small', teamMemo(r, (m) => `${m.no} ${m.name}`.trim()) || ' ')))));
  const ok = await modal('참가 명단 확인', body, [{ label: '취소', value: false }, { label: '넣기', value: true, primary: true }]);
  if (!ok) return;
  c.entries ||= [];
  let added = 0, merged = 0, contacts = 0;
  for (const r of rows) {
    if (!r.on) continue;
    const uids = [...new Set(r.members.filter((m) => m.st).map((m) => m.st.uid))];
    const missing = r.members.filter((m) => !m.st).map((m) => `${m.no} ${m.name}`.trim());
    const memo = [teamMemo(r, (m) => (m.st ? store.label(m.st.uid) : `${m.no} ${m.name}`.trim())), missing.length ? `명단에 없음: ${missing.join(', ')}` : ''].filter(Boolean).join(' · ');
    const team = r.team.trim();
    const same = team ? c.entries.find((e) => e.team === team) : null;
    if (same) {
      same.members = [...new Set([...(same.members || []), ...uids])];
      if (memo && !String(same.memo || '').includes(memo)) same.memo = [same.memo, memo].filter(Boolean).join(' · ');
      merged++;
    } else {
      c.entries.push({ id: newId(), team, members: uids, results: {}, award: '', memo });
      added++;
    }
    if (opt.contacts) {
      for (const m of r.members) {
        if (!m.st) continue;
        for (const k of ['phone', 'email']) {
          if (!m[k]) continue;
          if (!m.st[k] || (m.replace[k] && m.st[k] !== m[k])) { m.st[k] = m[k]; contacts++; }
        }
      }
    }
  }
  store.markDirty();
  await app.save({ silent: true });
  toast(`참가 ${added}팀 넣음${merged ? ` · ${merged}팀은 같은 이름 줄에 합침` : ''}${contacts ? ` · 학생 연락처 ${contacts}개` : ''}`, 'ok');
  app.render();
}

/** 모든 대회·활동 → 엑셀 (대회 목록 + 참가 학생) */
export function exportAll(app) {
  const { store } = app;
  const label = (uid) => store.label(uid);
  const cs = store.work.contests || [];
  const t = today();
  const rows = [['이름', '종류', '주최', '시작', '끝', '상태', '단계', '참가 줄', '참가 학생', '수상']];
  for (const c of cs) {
    const sp = spanOf(c);
    rows.push([c.name, c.kind || '', c.host || '', sp.start, sp.end, STATUS[contestStatus(c, t)], (c.stages || []).map((s) => `${s.name}${s.start || s.end ? `(${[s.start, s.end].filter(Boolean).join('~')})` : ''}`).join(', '),
      String((c.entries || []).length), String(new Set((c.entries || []).flatMap((e) => e.members || [])).size), String(awardCount(c))]);
  }
  downloadBlob(xlsxBlob([{ name: '대회·활동 목록', rows }, { name: '참가 학생', rows: [ACTIVITY_HEAD, ...activityRows(cs, store.work.students, label).map(activityRowCells)] }]), `대회·활동_${store.year}학년도.xlsx`);
}

/** 학생관리용: 학생 한 명의 대회·활동 카드 */
export function studentActivitiesCard(app, uid) {
  const { store } = app;
  const items = [];
  for (const c of store.work.contests || []) for (const e of c.entries || []) if ((e.members || []).includes(uid)) items.push({ c, e });
  items.sort((a, b) => (spanOf(b.c).start || '').localeCompare(spanOf(a.c).start || ''));
  const projects = projectsOf(store, `s:${uid}`);
  return h('section.card',
    h('div.card-head', h('h2', `대회·활동${projects.length ? '·사업' : ''} (${items.length + projects.length})`), h('button.small', { onclick: () => { app.contestView = { ...(app.contestView || {}), sel: '' }; app.tab = 'contests'; app.render(); } }, '대회·활동 메뉴')),
    items.length ? h('ul.activity-list', items.map(({ c, e }) => {
      const sp = spanOf(c);
      return h('li',
        h('button.link', { onclick: () => openContest(app, c.id) }, c.name), ' ', h('span.muted.small', `${c.kind || ''} · ${[sp.start, sp.end].filter(Boolean).join(' ~ ')}`),
        h('div.small', [e.team ? `팀 ${e.team}` : '', resultText(c, e), c.completion ? (e.done ? '수료' : '미수료') : ''].filter(Boolean).join(' · '),
          e.award ? h('strong.award', ` 🏆 ${e.award}`) : null),
        e.certs?.length ? h('div.cert-thumbs', e.certs.map((f) => certThumb(app, c, e, f, { size: 'small' }))) : null);
    })) : projects.length ? null : h('p.muted', '참가한 대회·활동이 없습니다.'),
    projects.length ? h('div.chips', { style: { marginTop: '6px' } }, projects.map((x) => h('button.chip-btn', { onclick: () => { app.tagView = { ...(app.tagView || {}), tag: x.tag, type: '' }; app.tab = 'tags'; app.render(); } }, `#${x.tag}${x.role ? ` · ${x.role}` : ''}`))) : null);
}

