import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CELL_SHAPE, cellAt, brushCells, partsOf, encodeCells, decodeCells, aggregate, COLS, allergySummary } from '../src/lib/body.js';

test('몸 칸과 부위 이름 (앞은 그림 왼쪽이 그 사람의 오른쪽)', () => {
  assert.ok(CELL_SHAPE.size > 300);
  assert.equal(cellAt(2, 2), -1); // 몸 밖
  const leftHandFront = cellAt(18.5, 121);
  assert.deepEqual(partsOf('front', [leftHandFront]), ['오른손']);
  assert.deepEqual(partsOf('back', [leftHandFront]), ['왼손등']);
  assert.deepEqual(partsOf('front', [cellAt(50, 50)]), ['가슴']);
  assert.deepEqual(partsOf('back', [cellAt(50, 50)]), ['등']);
  assert.deepEqual(partsOf('front', [cellAt(76, 95)]), ['왼쪽 아래팔']);
  assert.ok(brushCells(cellAt(50, 50), 1).length >= 5);
});

test('칸 글로 바꾸기 왕복', () => {
  const cells = [cellAt(50, 50), cellAt(54, 50), cellAt(46, 50), cellAt(50, 80)].sort((a, b) => a - b);
  const text = encodeCells(cells);
  assert.match(text, /^r12:11-13 r20:12$/);
  assert.deepEqual(decodeCells(text), cells);
  assert.equal(COLS, 25);
});

test('여러 날 겹쳐 모으기', () => {
  const c = cellAt(50, 50);
  const r = aggregate([
    { date: '2026-11-23', allergy: { front: [c], back: [], times: ['밤'], med: true, level: 4 } },
    { date: '2026-11-24', allergy: { front: [c, cellAt(18.5, 121)], back: [], times: ['밤', '아침'], level: 2 } },
    { date: '2026-11-25' },
  ]);
  assert.equal(r.days, 2); assert.equal(r.med, 1); assert.equal(r.levelAvg, 3);
  assert.equal(r.times.get('밤'), 2); assert.equal(r.front.get(c), 2);
  assert.deepEqual(r.parts[0], ['앞 가슴', 2]);
  assert.equal(r.weekdays[1], 1);
  assert.equal(allergySummary({ front: [c], back: [], times: ['밤'], med: true }), '앞 가슴 · 밤 · 약 먹음');
});
