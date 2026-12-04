// 몸 그림(앞·뒤) SVG: 손가락·마우스로 칸을 칠하거나(편집), 여러 날을 겹친 빈도를 색 진하기로 보여 준다(보기)
import { SHAPES, VIEW_W, VIEW_H, CELL, COLS, cellAt, brushCells } from '../lib/body.js';

const NS = 'http://www.w3.org/2000/svg';
const el = (tag, attrs = {}, ...kids) => {
  const e = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) if (v != null) e.setAttribute(k, v);
  for (const k of kids) if (k) e.append(k);
  return e;
};
let uid = 0;

function shapeEl(s, attrs) {
  if (s.t === 'e') return el('ellipse', { cx: s.cx, cy: s.cy, rx: s.rx, ry: s.ry, ...attrs });
  if (s.t === 'r') return el('rect', { x: s.x, y: s.y, width: s.w, height: s.h, rx: s.rr, ...attrs });
  // 캡슐: 두 점을 잇는 띠 + 양 끝 반원
  const dx = s.x2 - s.x1, dy = s.y2 - s.y1, len = Math.hypot(dx, dy);
  const nx = (-dy / len) * s.r, ny = (dx / len) * s.r;
  const f = (v) => v.toFixed(2);
  const d = `M${f(s.x1 + nx)},${f(s.y1 + ny)} L${f(s.x2 + nx)},${f(s.y2 + ny)} A${s.r},${s.r} 0 0 0 ${f(s.x2 - nx)},${f(s.y2 - ny)} L${f(s.x1 - nx)},${f(s.y1 - ny)} A${s.r},${s.r} 0 0 0 ${f(s.x1 + nx)},${f(s.y1 + ny)} Z`;
  return el('path', { d, ...attrs });
}

/**
 * @param view 'front' | 'back'
 * @param opts.cells Set<number> (편집할 때 칠한 칸, 직접 바뀐다)
 * @param opts.heat Map<칸, 횟수> (보기: 겹친 빈도)
 * @param opts.onChange () => void (칠할 때마다)
 * @param opts.brush () => 붓 반지름(칸)
 * @param opts.canEdit () => 지금 칠할 수 있나 (잠겨 있으면 손가락으로 화면을 스크롤할 수 있다)
 */
export function bodyMap(view, { cells, heat, onChange, brush = () => 1, label, canEdit = () => true } = {}) {
  const id = `bm${++uid}`;
  const clip = el('clipPath', { id: `${id}-clip` }, ...SHAPES.map((s) => shapeEl(s, {})));
  // 바깥 테두리 → 그 위에 같은 도형을 테두리 없이 덮어 하나로 이어진 몸 모양
  const outline = el('g', { class: 'bm-outline' }, ...SHAPES.map((s) => shapeEl(s, { class: 'o' })));
  const fillG = el('g', { class: 'bm-fill' }, ...SHAPES.map((s) => shapeEl(s, { class: 'f' })));
  const paint = el('g', { 'clip-path': `url(#${id}-clip)`, class: 'bm-paint' });
  const svg = el('svg', { viewBox: `-4 -4 ${VIEW_W + 8} ${VIEW_H + 8}`, class: 'bodymap', role: 'img', 'aria-label': label || (view === 'front' ? '몸 앞면' : '몸 뒷면') },
    el('defs', {}, clip), outline, fillG, paint,
    el('text', { x: 50, y: VIEW_H + 2, 'text-anchor': 'middle', class: 'bm-label' }, document.createTextNode(view === 'front' ? '앞' : '뒤')));
  // 앞면은 그림 왼쪽이 그 사람의 오른쪽
  svg.append(el('text', { x: 2, y: 8, class: 'bm-side' }, document.createTextNode(view === 'front' ? '오른쪽' : '왼쪽')));
  svg.append(el('text', { x: 98, y: 8, 'text-anchor': 'end', class: 'bm-side' }, document.createTextNode(view === 'front' ? '왼쪽' : '오른쪽')));

  const rect = (i, attrs) => el('rect', { x: (i % COLS) * CELL - 0.15, y: Math.floor(i / COLS) * CELL - 0.15, width: CELL + 0.3, height: CELL + 0.3, ...attrs });
  const draw = () => {
    paint.replaceChildren();
    if (heat) {
      const max = Math.max(1, ...heat.values());
      for (const [i, n] of heat) paint.append(rect(i, { class: 'heat', 'fill-opacity': (0.18 + 0.82 * (n / max)).toFixed(2) }));
    } else if (cells) for (const i of cells) paint.append(rect(i, { class: 'on' }));
  };
  draw();

  if (cells) {
    let mode = null; // 'add' | 'erase'
    const pt = (e) => {
      const m = svg.getScreenCTM();
      if (!m) return -1;
      const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(m.inverse());
      return cellAt(p.x, p.y);
    };
    const apply = (e) => {
      const i = pt(e);
      if (i < 0) return;
      let changed = false;
      for (const j of brushCells(i, brush())) {
        if (mode === 'add' && !cells.has(j)) { cells.add(j); changed = true; }
        if (mode === 'erase' && cells.has(j)) { cells.delete(j); changed = true; }
      }
      if (changed) { draw(); onChange?.(); }
    };
    svg.addEventListener('pointerdown', (e) => {
      if (!canEdit()) return;
      const i = pt(e);
      if (i < 0) return;
      e.preventDefault();
      mode = cells.has(i) ? 'erase' : 'add';
      svg.setPointerCapture?.(e.pointerId);
      apply(e);
    });
    svg.addEventListener('pointermove', (e) => { if (mode) apply(e); });
    const end = () => { mode = null; };
    svg.addEventListener('pointerup', end);
    svg.addEventListener('pointercancel', end);
  }
  svg.redraw = draw;
  /** 칠하기 켜고 끄기 (꺼져 있으면 손가락으로 스크롤 가능) */
  svg.setEditable = (on) => svg.classList.toggle('editable', !!on);
  if (cells) svg.setEditable(canEdit());
  return svg;
}
