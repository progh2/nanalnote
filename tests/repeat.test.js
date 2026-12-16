import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseRepeat, repeatText, nextOccurrence, repeatShort } from '../src/lib/repeat.js';

test('반복 규칙 읽기·쓰기', () => {
  assert.deepEqual(parseRepeat('매주 월·수·금'), { kind: 'weekly', days: [1, 3, 5] });
  assert.deepEqual(parseRepeat('매주 금수월'), { kind: 'weekly', days: [1, 3, 5] });
  assert.equal(repeatText(parseRepeat('매주 금,월')), '매주 월·금');
  assert.equal(repeatText(parseRepeat('매월 15일')), '매월 15일');
  assert.equal(parseRepeat('가끔'), null);
  assert.equal(repeatShort('매주 월·수·금'), '월·수·금');
});

test('다음 반복 날짜', () => {
  // 2026-12-14 는 월요일
  assert.equal(nextOccurrence('매주 월·수·금', '2026-12-14'), '2026-12-16');
  assert.equal(nextOccurrence('매주 월·수·금', '2026-12-18'), '2026-12-21');
  assert.equal(nextOccurrence('매일', '2026-12-31'), '2027-01-01');
  assert.equal(nextOccurrence('평일', '2026-12-18'), '2026-12-21'); // 금 → 월
  assert.equal(nextOccurrence('매월 15일', '2026-12-14'), '2026-12-15');
  assert.equal(nextOccurrence('매월 15일', '2026-12-15'), '2027-01-15');
  assert.equal(nextOccurrence('매월 31일', '2027-01-31'), '2027-02-28');
});
