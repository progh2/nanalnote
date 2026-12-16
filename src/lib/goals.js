// D-day 목표와 공부 달력
// 공부한 날 = 하루 돌아보기 "공부한 것" 을 쓴 날 + 목표 #태그가 붙은 업무를 끝낸 날

const dayMs = 86400000;
const toMs = (d) => Date.parse(`${d}T00:00:00Z`);
const iso = (ms) => new Date(ms).toISOString().slice(0, 10);

/** 남은 날 (오늘 = 0, 지나면 음수) */
export const daysLeft = (date, today) => Math.round((toMs(date) - toMs(today)) / dayMs);
export const ddayText = (n) => (n === 0 ? 'D-day' : n > 0 ? `D-${n}` : `D+${-n}`);

/** 앞으로 남은(또는 오늘) 목표, 가까운 순 */
export function upcomingGoals(goals, today) {
  return (goals || []).filter((g) => g.title && g.date && daysLeft(g.date, today) >= 0).sort((a, b) => a.date.localeCompare(b.date));
}

/** 기간의 공부한 날 → Map(날짜 → { n: 몇 가지, items: [글] }) */
export function studyDays(work, goals, start, end) {
  const tags = [...new Set((goals || []).map((g) => g.tag).filter(Boolean))];
  const out = new Map();
  const add = (d, text) => {
    if (!d || d < start || d > end) return;
    const x = out.get(d) || { n: 0, items: [] };
    x.n++; x.items.push(text);
    out.set(d, x);
  };
  for (const d of work.days || []) if (String(d.study || '').trim()) add(d.date, d.study.trim());
  if (tags.length) {
    const re = new RegExp(`#(${tags.map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})(?![0-9A-Za-z가-힣_-])`);
    for (const t of work.tasks || []) if (t.doneDate && re.test(`${t.text || ''} ${t.result || ''}`)) add(t.doneDate, `✓ ${t.text}`);
  }
  return out;
}

/** 오늘(또는 어제)까지 이어진 연속 공부 일수 */
export function streak(days, today) {
  let n = 0;
  let ms = toMs(today);
  if (!days.has(iso(ms))) ms -= dayMs; // 오늘 아직 안 했어도 어제까지 이어졌으면 센다
  while (days.has(iso(ms))) { n++; ms -= dayMs; }
  return n;
}

/** 잔디 칸: start~end 를 주(일~토) 단위 열로 → [[{date, n} | null ×7] ...] */
export function weekGrid(start, end) {
  const s = toMs(start), e = toMs(end);
  const first = s - new Date(s).getUTCDay() * dayMs;
  const cols = [];
  for (let w = first; w <= e; w += 7 * dayMs) {
    cols.push(Array.from({ length: 7 }, (_, i) => { const ms = w + i * dayMs; return ms < s || ms > e ? null : iso(ms); }));
  }
  return cols;
}
