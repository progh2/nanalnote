// 반복 업무: "매일" · "평일" · "매주 월·수·금" · "매월 15일"
// 완료하면 다음 날짜에 같은 업무가 새로 생긴다 (안 하면 그대로 남아 다음 날로 이어짐 — 보통 업무와 같음)

const WD = ['일', '월', '화', '수', '목', '금', '토'];

/** 글 → { kind: daily | weekdays | weekly | monthly, days?: [0~6], day?: 1~31 } (모르면 null) */
export function parseRepeat(text) {
  const t = String(text || '').trim();
  if (!t) return null;
  if (/^매일$/.test(t)) return { kind: 'daily' };
  if (/^(평일|주중)$/.test(t)) return { kind: 'weekdays' };
  let m = t.match(/^매주\s*(.+)$/);
  if (m) {
    const days = [...new Set([...m[1]].map((ch) => WD.indexOf(ch)).filter((i) => i >= 0))].sort((a, b) => a - b);
    return days.length ? { kind: 'weekly', days } : null;
  }
  m = t.match(/^매월\s*(\d{1,2})일?$/);
  if (m && +m[1] >= 1 && +m[1] <= 31) return { kind: 'monthly', day: +m[1] };
  return null;
}

/** 규칙 → 글 */
export function repeatText(r) {
  if (!r) return '';
  if (r.kind === 'daily') return '매일';
  if (r.kind === 'weekdays') return '평일';
  if (r.kind === 'weekly') return `매주 ${r.days.map((d) => WD[d]).join('·')}`;
  if (r.kind === 'monthly') return `매월 ${r.day}일`;
  return '';
}

/** 짧게 (업무 줄 배지): "월·수·금" · "매일" · "15일" */
export function repeatShort(text) {
  const r = parseRepeat(text);
  if (!r) return '';
  if (r.kind === 'weekly') return r.days.map((d) => WD[d]).join('·');
  if (r.kind === 'monthly') return `매월 ${r.day}일`;
  return repeatText(r);
}

const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

/** date(YYYY-MM-DD) 다음의 반복 날짜 (date 는 넣지 않음) */
export function nextOccurrence(text, date) {
  const r = parseRepeat(text);
  if (!r) return null;
  const d = new Date(`${date}T00:00:00`);
  if (r.kind === 'monthly') {
    // 이번 달부터 차례로: 그 달에 없는 날(31일 등)은 그 달 마지막 날
    for (let i = 0; i <= 24; i++) {
      const y = d.getFullYear(), mo = d.getMonth() + i;
      const c = new Date(y, mo, Math.min(r.day, new Date(y, mo + 1, 0).getDate()));
      if (iso(c) > date) return iso(c);
    }
    return null;
  }
  for (let i = 1; i <= 8; i++) {
    const c = new Date(d); c.setDate(d.getDate() + i);
    const w = c.getDay();
    if (r.kind === 'daily' || (r.kind === 'weekdays' && w >= 1 && w <= 5) || (r.kind === 'weekly' && r.days.includes(w))) return iso(c);
  }
  return null;
}
