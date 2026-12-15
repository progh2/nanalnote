// 참가 명단 붙여넣기: 신청서·구글 폼 결과 같은 글 → 팀 목록
// 팀: { team, teacher, members: [{ no, name, phone, email, leader }] }
// AI 가 없을 때 쓰는 규칙 읽기(parseTeamsLocal) 와, AI 결과를 같은 모양으로 다듬는 normTeams 가 있다.

const PHONE = /^(?:\+?82[-\s]?)?0?1[016789][-\s.]?\d{3,4}[-\s.]?\d{4}$/;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const NO = /^(?:임시)?\d{4,5}$/;
const NAME = /^[가-힣]{2,5}$/;
const TEACHER_SUFFIX = /\s*(선생님|선생|쌤|샘|교사|T)$/;
/** "김교사 선생님" → "김교사", "홍길동T" → "홍길동" (떼고 나서 한 글자만 남으면 떼지 않음) */
const stripTitle = (v) => { const s = String(v || '').trim(); const t = s.replace(TEACHER_SUFFIX, '').trim(); return t.length >= 2 ? t : s; };

/** 전화번호 모양 맞추기: 01012345678 → 010-1234-5678 */
export function normPhone(v) {
  const d = String(v || '').replace(/[^\d]/g, '').replace(/^82/, '0');
  if (!/^01\d{8,9}$/.test(d)) return String(v || '').trim();
  return d.length === 11 ? `${d.slice(0, 3)}-${d.slice(3, 7)}-${d.slice(7)}` : `${d.slice(0, 3)}-${d.slice(3, 6)}-${d.slice(6)}`;
}
export const isPhone = (v) => PHONE.test(String(v || '').trim().replace(/\s+/g, ''));

/** 칸 하나("1101/홍길동/010-…" 또는 "1101 홍길동") → 학생 조각 (아니면 null) */
function studentCell(cell) {
  const parts = cell.split(/\s*[/|,]\s*|\s+/).map((x) => x.trim()).filter(Boolean);
  if (parts.length < 2 || !NO.test(parts[0])) return null;
  const s = { no: parts[0], name: '' };
  for (const p of parts.slice(1)) {
    if (!s.name && NAME.test(p)) s.name = p;
    else if (isPhone(p)) s.phone = normPhone(p);
    else if (EMAIL.test(p)) s.email = p;
  }
  return s.name ? s : null;
}

/**
 * 규칙으로 읽기 (탭·두 칸 이상 띄어쓰기로 나뉜 표)
 * - 한 줄 = 한 팀. 첫 칸이 학번이 아니면 팀 이름
 * - "학번 / 이름 / 전화" 를 한 칸에 쓰거나, 학번·이름·전화를 이어진 칸에 써도 된다. 처음 나온 학생이 팀장
 * - 학번이 붙지 않은 이름(… 선생님) 은 지도교사
 */
export function parseTeamsLocal(text) {
  const teams = [];
  for (const raw of String(text || '').replace(/\r/g, '').split('\n')) {
    const cells = raw.split(/\t| {2,}/).map((x) => x.trim()).filter(Boolean);
    if (!cells.length) continue;
    const t = { team: '', teacher: '', members: [] };
    let i = 0;
    if (!NO.test(cells[0]) && !studentCell(cells[0])) { t.team = cells[0]; i = 1; }
    let cur = null;
    for (; i < cells.length; i++) {
      const c = cells[i];
      const sc = studentCell(c);
      if (sc) { cur = sc; t.members.push(sc); continue; }
      if (NO.test(c)) { cur = { no: c, name: '' }; t.members.push(cur); continue; }
      if (cur && !cur.name && NAME.test(c)) { cur.name = c; continue; }
      if (isPhone(c)) { if (cur && !cur.phone) cur.phone = normPhone(c); continue; }
      if (EMAIL.test(c)) { if (cur && !cur.email) cur.email = c; continue; }
      const nm = stripTitle(c);
      if (!t.teacher && NAME.test(nm)) { t.teacher = nm; cur = null; continue; }
    }
    t.members = t.members.filter((m) => m.no || m.name);
    if (t.members[0]) t.members[0].leader = true;
    if (t.members.length || t.team) teams.push(t);
  }
  return dedupeTeams(teams);
}

/** 같은 줄이 두 번 들어온 경우(복사 실수) 하나로, 같은 팀 이름이면 학생을 합친다 */
export function dedupeTeams(teams) {
  const out = [];
  for (const t of teams) {
    const same = out.find((x) => x.team && x.team === t.team);
    if (!same) { out.push({ ...t, members: [...t.members] }); continue; }
    if (!same.teacher) same.teacher = t.teacher;
    for (const m of t.members) if (!same.members.some((x) => (m.no && x.no === m.no) || (!m.no && x.name === m.name))) same.members.push(m);
  }
  return out;
}

/** AI 결과 등 → 같은 모양으로 다듬기 */
export function normTeams(list) {
  return dedupeTeams((list || []).map((t) => {
    const members = (t.members || []).map((m) => ({
      no: String(m.no || '').replace(/\s/g, ''), name: String(m.name || '').trim(),
      ...(m.phone && isPhone(m.phone) ? { phone: normPhone(m.phone) } : {}),
      ...(m.email && EMAIL.test(String(m.email).trim()) ? { email: String(m.email).trim() } : {}),
      ...(m.leader ? { leader: true } : {}),
    })).filter((m) => m.no || m.name);
    if (members.length && !members.some((m) => m.leader)) members[0].leader = true;
    return { team: String(t.team || '').trim(), teacher: stripTitle(t.teacher), members };
  }).filter((t) => t.members.length || t.team));
}

/** 팀 메모: "팀장 홍길동 · 지도교사 김교사 선생님" */
export function teamMemo(t, label = (m) => m.name) {
  // 개인 참가(한 명)는 팀장이 따로 없으니 적지 않는다
  const leader = t.members.length > 1 ? t.members.find((m) => m.leader) : null;
  return [leader ? `팀장 ${label(leader)}` : '', t.teacher ? `지도교사 ${t.teacher} 선생님` : ''].filter(Boolean).join(' · ');
}
