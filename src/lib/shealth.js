// 삼성헬스 "개인 데이터 다운로드" CSV → 날짜별 건강 기록
// 파일 이름: com.samsung.shealth.<종류>.<내보낸시각>.csv  (com.samsung.health.* 도 있음)
// 파일 모양: 1줄 = "표이름,버전,…", 2줄 = 열 이름(앞에 com.samsung.health.xxx. 이 붙기도 함), 3줄부터 값
// 시각은 UTC 이고 time_offset 열(예: UTC+0900)로 현지 시각을 만든다.
// 열 이름은 버전마다 조금씩 달라서 끝 이름(start_time, count …)으로 찾는다.

/** 쓰는 종류: 파일 이름의 <종류> → 읽는 함수 */
export const KINDS = {
  sleep: /^com\.samsung\.s?health\.sleep$/,
  steps: /^com\.samsung\.s?health\.step_daily_trend$/,
  stress: /^com\.samsung\.s?health\.stress$/,
  exercise: /^com\.samsung\.s?health\.exercise$/,
  weight: /^com\.samsung\.s?health\.weight$/,
};
export const LABELS = { sleep: '수면', steps: '걸음 수', stress: '스트레스', exercise: '운동', weight: '체중' };

/** 파일 이름 → { kind, stamp } (안 쓰는 파일이면 null) */
export function fileKind(name) {
  const m = String(name).split('/').pop().match(/^(com\.samsung\.s?health\.[\w.]+?)\.(\d{10,})\.csv$/i);
  if (!m) return null;
  const kind = Object.keys(KINDS).find((k) => KINDS[k].test(m[1]));
  return kind ? { kind, stamp: m[2] } : null;
}

/** 여러 파일 이름 중 종류마다 가장 최근 내보낸 파일 → { kind: name } */
export function pickLatest(names) {
  const best = {};
  for (const n of names) {
    const f = fileKind(n);
    if (f && (!best[f.kind] || f.stamp > best[f.kind].stamp)) best[f.kind] = { name: n, stamp: f.stamp };
  }
  return Object.fromEntries(Object.entries(best).map(([k, v]) => [k, v.name]));
}
export const stampOf = (names) => names.map((n) => fileKind(n)?.stamp || '').sort().pop() || '';

/** 따옴표를 지키는 CSV 한 줄 나누기 */
function splitLine(line) {
  const out = [];
  let cur = '', q = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (q) {
      if (ch === '"') { if (line[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += ch;
    } else if (ch === '"') q = true;
    else if (ch === ',') { out.push(cur); cur = ''; } else cur += ch;
  }
  out.push(cur);
  return out;
}

/** CSV 글 → { cols: 끝 이름 배열, rows: 배열의 배열 } */
export function parseCsv(text) {
  const lines = String(text || '').replace(/^﻿/, '').split(/\r?\n/).filter((l) => l.length);
  if (!lines.length) return { cols: [], rows: [] };
  // 첫 줄이 "표이름,버전,…" 이면 건너뛴다 (열 이름 줄에는 start_time·create_time 같은 이름이 있다)
  let hi = 0;
  if (!/(^|[.,])(start_time|create_time|update_time|day_time|datauuid)(,|$)/.test(lines[0]) && lines.length > 1) hi = 1;
  const cols = splitLine(lines[hi]).map((c) => c.trim().split('.').pop().toLowerCase());
  return { cols, rows: lines.slice(hi + 1).map(splitLine) };
}

const col = (cols, ...names) => { for (const n of names) { const i = cols.indexOf(n); if (i >= 0) return i; } return -1; };

/** "UTC+0900" → 분 */
export function offsetMin(s) {
  const m = String(s || '').match(/([+-])(\d{2}):?(\d{2})/);
  if (!m) return 540; // 표시가 없으면 한국 시각
  return (m[1] === '-' ? -1 : 1) * (Number(m[2]) * 60 + Number(m[3]));
}
/** UTC 시각 글(또는 ms) + 시차 → { date: 'YYYY-MM-DD', time: 'HH:MM', ms } */
export function localOf(v, offset) {
  let ms;
  if (/^\d{11,}$/.test(String(v).trim())) ms = Number(v);
  else {
    const m = String(v || '').match(/^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})(?::(\d{2}))?/);
    if (!m) return null;
    ms = Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +(m[6] || 0));
  }
  const d = new Date(ms + offsetMin(offset) * 60000);
  const iso = d.toISOString();
  return { date: iso.slice(0, 10), time: iso.slice(11, 16), ms };
}

const num = (v) => { const n = Number(String(v ?? '').trim()); return Number.isFinite(n) && String(v).trim() !== '' ? n : null; };

/** 종류별 CSV → Map(날짜 → 값 객체). warn: 못 찾은 열 */
export function extract(kind, text) {
  const { cols, rows } = parseCsv(text);
  const out = new Map();
  const at = (r, i) => (i >= 0 ? r[i] : undefined);
  const iStart = col(cols, 'start_time'), iEnd = col(cols, 'end_time'), iOff = col(cols, 'time_offset');
  const need = (...is) => { if (is.some((i) => i < 0)) throw new Error(`${LABELS[kind]}: 필요한 열을 찾지 못했어요 (${cols.slice(0, 12).join(', ')}…)`); };

  if (kind === 'steps') {
    const iDay = col(cols, 'day_time'), iCount = col(cols, 'count', 'step_count'), iSrc = col(cols, 'source_type');
    need(iDay, iCount);
    // source_type -2 = 여러 기기를 합친 값. 그런 줄이 있으면 그것만, 없으면 그날 가장 큰 값
    const hasAll = iSrc >= 0 && rows.some((r) => String(at(r, iSrc)).trim() === '-2');
    for (const r of rows) {
      if (hasAll && String(at(r, iSrc)).trim() !== '-2') continue;
      const d = localOf(at(r, iDay), 'UTC+0000'); // day_time 은 그날 0시(UTC 로 적힘)
      const n = num(at(r, iCount));
      if (!d || n == null) continue;
      out.set(d.date, { steps: Math.max(out.get(d.date)?.steps || 0, Math.round(n)) });
    }
  } else if (kind === 'sleep') {
    need(iStart, iEnd);
    const iScore = col(cols, 'sleep_score');
    // 깬 날짜 기준으로 모은다 (밤잠 + 낮잠은 더하고, 잠든·깬 시각은 가장 긴 잠의 것)
    for (const r of rows) {
      const s = localOf(at(r, iStart), at(r, iOff)), e = localOf(at(r, iEnd), at(r, iOff));
      if (!s || !e || e.ms <= s.ms) continue;
      const min = Math.round((e.ms - s.ms) / 60000);
      if (min > 24 * 60) continue;
      const cur = out.get(e.date) || { sleep: 0 };
      cur.sleep += min;
      if (!cur.mainMin || min > cur.mainMin) { cur.mainMin = min; cur.bed = s.time; cur.wake = e.time; }
      const sc = num(at(r, iScore));
      if (sc) cur.sleepScore = Math.max(cur.sleepScore || 0, Math.round(sc));
      out.set(e.date, cur);
    }
    for (const v of out.values()) delete v.mainMin;
  } else if (kind === 'stress') {
    const iScore = col(cols, 'score');
    need(iStart, iScore);
    const acc = new Map();
    for (const r of rows) {
      const d = localOf(at(r, iStart), at(r, iOff)), n = num(at(r, iScore));
      if (!d || n == null) continue;
      const a = acc.get(d.date) || [0, 0];
      a[0] += n; a[1]++;
      acc.set(d.date, a);
    }
    for (const [k, [s, c]] of acc) out.set(k, { stress: Math.round(s / c) });
  } else if (kind === 'exercise') {
    const iDur = col(cols, 'duration');
    need(iStart, iDur);
    for (const r of rows) {
      const d = localOf(at(r, iStart), at(r, iOff)), ms = num(at(r, iDur));
      if (!d || !ms) continue;
      const cur = out.get(d.date) || { exercise: 0 };
      cur.exercise += Math.round(ms / 60000);
      out.set(d.date, cur);
    }
  } else if (kind === 'weight') {
    const iW = col(cols, 'weight');
    need(iStart, iW);
    for (const r of rows) {
      const d = localOf(at(r, iStart), at(r, iOff)), w = num(at(r, iW));
      if (!d || !w) continue;
      out.set(d.date, { weight: Math.round(w * 10) / 10 }); // 그날 마지막 값
    }
  }
  return out;
}

/** 종류별 Map 들을 날짜별 하나로 합치고 기간(start~end)만 남김 → [{date, …}] */
export function mergeDays(maps, start = '0000', end = '9999') {
  const all = new Map();
  for (const m of maps) for (const [d, v] of m) if (d >= start && d <= end) all.set(d, { ...(all.get(d) || { date: d }), ...v });
  return [...all.values()].sort((a, b) => a.date.localeCompare(b.date));
}

/** 분 → "7시간 10분" */
export const hm = (min) => (min == null ? '' : `${Math.floor(min / 60)}시간${min % 60 ? ` ${min % 60}분` : ''}`);

/** 한 줄 요약: "수면 7시간 10분 (23:40~06:50) · 걸음 8,120 · 운동 30분 · 스트레스 42 · 64.2kg" */
export function healthSummary(x) {
  if (!x) return '';
  return [
    x.sleep ? `수면 ${hm(x.sleep)}${x.bed && x.wake ? ` (${x.bed}~${x.wake})` : ''}` : '',
    x.steps != null ? `걸음 ${x.steps.toLocaleString('ko-KR')}` : '',
    x.exercise ? `운동 ${x.exercise}분` : '',
    x.stress != null ? `스트레스 ${x.stress}` : '',
    x.weight ? `${x.weight}kg` : '',
  ].filter(Boolean).join(' · ');
}

export const HEALTH_FIELDS = ['sleep', 'bed', 'wake', 'sleepScore', 'steps', 'exercise', 'stress', 'weight'];
