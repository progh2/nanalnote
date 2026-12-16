import { test } from 'node:test';
import assert from 'node:assert/strict';
import { daysLeft, ddayText, upcomingGoals, studyDays, streak, weekGrid } from '../src/lib/goals.js';

test('D-day 와 공부한 날', () => {
  assert.equal(daysLeft('2026-12-25', '2026-12-16'), 9);
  assert.equal(ddayText(0), 'D-day');
  assert.deepEqual(upcomingGoals([{ title: 'A', date: '2026-12-01' }, { title: 'B', date: '2027-04-20' }, { title: '', date: '2027-01-01' }], '2026-12-16').map((g) => g.title), ['B']);
  const work = {
    days: [{ date: '2026-12-14', study: '기출 20문제' }, { date: '2026-12-15', study: '' }],
    tasks: [{ text: '실기 2장 #자격증', doneDate: '2026-12-15' }, { text: '#자격증반 회의', doneDate: '2026-12-16' }, { text: '#자격증 정리', doneDate: null }],
  };
  const d = studyDays(work, [{ tag: '자격증' }], '2026-12-01', '2026-12-31');
  assert.deepEqual([...d.keys()].sort(), ['2026-12-14', '2026-12-15']); // #자격증반 은 다른 태그
  assert.equal(streak(d, '2026-12-16'), 2); // 오늘은 아직, 어제까지 이틀
  assert.equal(streak(d, '2026-12-15'), 2);
  const g = weekGrid('2026-12-01', '2026-12-14'); // 12-01 화요일
  assert.equal(g.length, 3);
  assert.equal(g[0][0], null); assert.equal(g[0][2], '2026-12-01'); assert.equal(g[2][1], '2026-12-14');
});
