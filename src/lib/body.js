// 몸 그림(앞·뒤)과 칸: 알러지 같은 증상이 난 자리를 칸 단위로 칠하고, 여러 날을 겹쳐 빈도를 본다.
// 좌표계: 가로 100 × 세로 220 (가운데 x=50). 칸 하나는 CELL×CELL.

export const VIEW_W = 100, VIEW_H = 220, CELL = 4;
export const COLS = VIEW_W / CELL, ROWS = VIEW_H / CELL;

// 도형: 원(타원) e, 둥근 사각형 r, 캡슐(두 점 사이 굵은 선) c. side: 'L'(그림 왼쪽) | 'R'(그림 오른쪽) | ''
// part: 부위 이름 열쇠 (앞·뒤 이름은 NAMES 에서)
const mirror = (s) => ({ ...s, side: 'R', ...(s.t === 'e' ? { cx: 100 - s.cx } : {}), ...(s.t === 'c' ? { x1: 100 - s.x1, x2: 100 - s.x2 } : {}) });
const LEFT = [
  { t: 'e', part: 'hand', cx: 18.5, cy: 121, rx: 5, ry: 8.5, side: 'L' },
  { t: 'e', part: 'foot', cx: 40, cy: 205, rx: 6, ry: 5, side: 'L' },
  { t: 'c', part: 'forearm', x1: 24, y1: 78, x2: 19.5, y2: 112, r: 4.6, side: 'L' },
  { t: 'c', part: 'upperarm', x1: 29.5, y1: 40, x2: 24, y2: 78, r: 5.6, side: 'L' },
  { t: 'c', part: 'shin', x1: 41.5, y1: 152, x2: 40.5, y2: 198, r: 6, side: 'L' },
  { t: 'c', part: 'thigh', x1: 42.5, y1: 106, x2: 41.5, y2: 152, r: 8.2, side: 'L' },
];
export const SHAPES = [
  { t: 'e', part: 'head', cx: 50, cy: 16, rx: 10, ry: 12.5, side: '' },
  { t: 'r', part: 'neck', x: 45, y: 27, w: 10, h: 8, rr: 2, side: '' },
  ...LEFT, ...LEFT.map(mirror),
  { t: 'r', part: 'pelvis', x: 33, y: 93, w: 34, h: 17, rr: 6, side: '' },
  { t: 'r', part: 'lower', x: 34, y: 67, w: 32, h: 28, rr: 4, side: '' },
  { t: 'r', part: 'upper', x: 31.5, y: 33, w: 37, h: 36, rr: 8, side: '' },
];

const NAMES = {
  front: { head: '얼굴', neck: '목', upper: '가슴', lower: '배', pelvis: '아랫배·사타구니', upperarm: '위팔', forearm: '아래팔', hand: '손', thigh: '허벅지', shin: '정강이', foot: '발' },
  back: { head: '뒷머리', neck: '뒷목', upper: '등', lower: '허리', pelvis: '엉덩이', upperarm: '위팔 뒤', forearm: '아래팔 뒤', hand: '손등', thigh: '허벅지 뒤', shin: '종아리', foot: '발뒤꿈치' },
};
/** 부위 이름: 앞에서 본 그림의 왼쪽은 그 사람의 오른쪽, 뒤에서 본 그림의 왼쪽은 그 사람의 왼쪽 */
export function partName(view, shape) {
  const n = NAMES[view][shape.part];
  if (!shape.side) return n;
  const personRight = view === 'front' ? shape.side === 'L' : shape.side === 'R';
  const pre = personRight ? '오른' : '왼';
  return /^(손|발|손등)$/.test(n) ? `${pre}${n}` : `${pre}쪽 ${n}`;
}

function inside(s, x, y) {
  if (s.t === 'e') return ((x - s.cx) / s.rx) ** 2 + ((y - s.cy) / s.ry) ** 2 <= 1;
  if (s.t === 'r') {
    if (x < s.x || x > s.x + s.w || y < s.y || y > s.y + s.h) return false;
    const cx = Math.min(Math.max(x, s.x + s.rr), s.x + s.w - s.rr), cy = Math.min(Math.max(y, s.y + s.rr), s.y + s.h - s.rr);
    return (x - cx) ** 2 + (y - cy) ** 2 <= s.rr ** 2;
  }
  const dx = s.x2 - s.x1, dy = s.y2 - s.y1;
  const t = Math.max(0, Math.min(1, ((x - s.x1) * dx + (y - s.y1) * dy) / (dx * dx + dy * dy)));
  return (x - (s.x1 + t * dx)) ** 2 + (y - (s.y1 + t * dy)) ** 2 <= s.r ** 2;
}

/** 칸 번호 → 그 칸이 속한 도형 (몸 밖이면 undefined) */
export const CELL_SHAPE = (() => {
  const m = new Map();
  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < COLS; c++) {
      const x = c * CELL + CELL / 2, y = r * CELL + CELL / 2;
      const s = SHAPES.find((sh) => inside(sh, x, y));
      if (s) m.set(r * COLS + c, s);
    }
  }
  return m;
})();

/** 좌표(그림 단위) → 칸 번호 (몸 밖이면 -1) */
export function cellAt(x, y) {
  const c = Math.floor(x / CELL), r = Math.floor(y / CELL);
  if (c < 0 || r < 0 || c >= COLS || r >= ROWS) return -1;
  const i = r * COLS + c;
  return CELL_SHAPE.has(i) ? i : -1;
}

/** 붓: 가운데 칸과 반지름 radius 칸 안의 몸 칸들 */
export function brushCells(i, radius = 1) {
  if (i < 0) return [];
  const r0 = Math.floor(i / COLS), c0 = i % COLS;
  const out = [];
  for (let r = r0 - radius; r <= r0 + radius; r++) {
    for (let c = c0 - radius; c <= c0 + radius; c++) {
      if (r < 0 || c < 0 || r >= ROWS || c >= COLS) continue;
      if ((r - r0) ** 2 + (c - c0) ** 2 > radius * radius + radius) continue;
      const j = r * COLS + c;
      if (CELL_SHAPE.has(j)) out.push(j);
    }
  }
  return out;
}

/** 칠한 칸들 → 부위 이름 목록 (칸이 많은 순) */
export function partsOf(view, cells) {
  const count = new Map();
  for (const i of cells || []) {
    const s = CELL_SHAPE.get(i);
    if (!s) continue;
    const n = partName(view, s);
    count.set(n, (count.get(n) || 0) + 1);
  }
  return [...count].sort((a, b) => b[1] - a[1]).map(([n]) => n);
}

/** 칸 목록 → 글: 줄마다 이어진 칸 묶기 "r12:3-5,8 r13:4" */
export function encodeCells(cells) {
  const rows = new Map();
  for (const i of [...new Set(cells || [])].sort((a, b) => a - b)) {
    const r = Math.floor(i / COLS), c = i % COLS;
    if (!rows.has(r)) rows.set(r, []);
    rows.get(r).push(c);
  }
  return [...rows].map(([r, cs]) => {
    const runs = [];
    for (const c of cs) {
      const last = runs.at(-1);
      if (last && c === last[1] + 1) last[1] = c; else runs.push([c, c]);
    }
    return `r${r}:${runs.map(([a, b]) => (a === b ? `${a}` : `${a}-${b}`)).join(',')}`;
  }).join(' ');
}
export function decodeCells(text) {
  const out = [];
  for (const m of String(text || '').matchAll(/r(\d+):([\d,-]+)/g)) {
    const r = Number(m[1]);
    for (const part of m[2].split(',')) {
      const [a, b = a] = part.split('-').map(Number);
      if (Number.isNaN(a)) continue;
      for (let c = a; c <= b && c < COLS; c++) { const i = r * COLS + c; if (CELL_SHAPE.has(i)) out.push(i); }
    }
  }
  return out;
}

export const TIMES = [['새벽', '0~6시'], ['아침', '6~9시'], ['오전', '9~12시'], ['오후', '12~18시'], ['저녁', '18~22시'], ['밤', '22~24시']];

/** 여러 날의 알러지 기록 모으기 → { days, med, levelAvg, times: Map, front: Map(칸→횟수), back, parts: [[이름, 일수]] , weekdays[7] } */
export function aggregate(list) {
  const res = { days: 0, med: 0, levelAvg: null, times: new Map(TIMES.map(([t]) => [t, 0])), front: new Map(), back: new Map(), parts: [], weekdays: [0, 0, 0, 0, 0, 0, 0] };
  const partDays = new Map();
  let lv = 0, lvN = 0;
  for (const { date, allergy: a } of list) {
    if (!a) continue;
    res.days++;
    if (a.med) res.med++;
    if (a.level) { lv += a.level; lvN++; }
    for (const t of a.times || []) res.times.set(t, (res.times.get(t) || 0) + 1);
    for (const v of ['front', 'back']) for (const i of a[v] || []) res[v].set(i, (res[v].get(i) || 0) + 1);
    for (const n of new Set([...partsOf('front', a.front).map((x) => `앞 ${x}`), ...partsOf('back', a.back).map((x) => `뒤 ${x}`)])) partDays.set(n, (partDays.get(n) || 0) + 1);
    if (date) res.weekdays[new Date(`${date}T00:00:00`).getDay()]++;
  }
  res.levelAvg = lvN ? lv / lvN : null;
  res.parts = [...partDays].sort((a, b) => b[1] - a[1]);
  return res;
}

/** 알러지 한 줄 요약: "앞 목·오른아래팔 / 뒤 등 · 밤 · 약 먹음" */
export function allergySummary(a) {
  if (!a) return '';
  const f = partsOf('front', a.front), b = partsOf('back', a.back);
  const where = [f.length ? `앞 ${f.join('·')}` : '', b.length ? `뒤 ${b.join('·')}` : ''].filter(Boolean).join(' / ');
  return [where, a.level ? `정도 ${a.level}/5` : '', (a.times || []).join('·'), a.med ? `약 먹음${a.medNote ? `(${a.medNote})` : ''}` : '', a.memo || ''].filter(Boolean).join(' · ');
}
