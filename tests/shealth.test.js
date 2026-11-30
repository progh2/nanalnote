import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fileKind, pickLatest, extract, mergeDays, healthSummary, localOf } from '../src/lib/shealth.js';

test('파일 이름: 종류와 내보낸 시각, 종류마다 최신 파일', () => {
  assert.deepEqual(fileKind('com.samsung.shealth.sleep.20261130192765.csv'), { kind: 'sleep', stamp: '20261130192765' });
  assert.equal(fileKind('com.samsung.shealth.sleep_combined.20261130192765.csv'), null);
  assert.equal(fileKind('com.samsung.shealth.stress.histogram.20261130192765.csv'), null);
  assert.equal(fileKind('com.samsung.health.weight.20261130192765.csv').kind, 'weight');
  assert.deepEqual(pickLatest(['com.samsung.shealth.stress.20261030100000.csv', 'com.samsung.shealth.stress.20261130192765.csv', 'x.csv']),
    { stress: 'com.samsung.shealth.stress.20261130192765.csv' });
});

test('UTC + 시차 → 한국 날짜·시각', () => {
  assert.deepEqual(localOf('2026-11-28 15:10:00.000', 'UTC+0900').date, '2026-11-29');
  assert.equal(localOf('2026-11-28 15:10:00.000', 'UTC+0900').time, '00:10');
});

test('수면·걸음·스트레스·운동·체중 읽기', () => {
  const sleep = [
    'com.samsung.shealth.sleep,6313007,3',
    'com.samsung.health.sleep.start_time,sleep_score,com.samsung.health.sleep.end_time,com.samsung.health.sleep.time_offset,',
    '2026-11-28 14:40:00.000,81,2026-11-28 21:50:00.000,UTC+0900,', // 23:40 ~ 06:50 (11/29)
    '2026-11-29 05:00:00.000,,2026-11-29 05:30:00.000,UTC+0900,', // 낮잠 14:00~14:30
  ].join('\n');
  const steps = [
    'com.samsung.shealth.step_daily_trend,6313003,3',
    'binning_data,update_time,create_time,source_pkg_name,count,speed,distance,calorie,deviceuuid,pkg_name,day_time,datauuid,source_type,',
    ',2026-11-29 12:00:00.000,,,5000,,,,,,1795910400000,a,0,',
    ',2026-11-29 12:00:00.000,,,8120,,,,,,1795910400000,b,-2,',
  ].join('\n');
  const stress = ['com.samsung.shealth.stress,1,1', 'start_time,score,end_time,time_offset,', '2026-11-29 01:00:00.000,40,,UTC+0900,', '2026-11-29 05:00:00.000,44,,UTC+0900,'].join('\n');
  const ex = ['x,1,1', 'com.samsung.health.exercise.start_time,com.samsung.health.exercise.duration,com.samsung.health.exercise.time_offset,', '2026-11-29 09:00:00.000,1800000,UTC+0900,'].join('\n');
  const w = ['x,1,1', 'start_time,weight,time_offset,', '2026-11-29 00:00:00.000,64.23,UTC+0900,'].join('\n');
  const days = mergeDays([extract('sleep', sleep), extract('steps', steps), extract('stress', stress), extract('exercise', ex), extract('weight', w)], '2026-03-01', '2027-02-28');
  assert.deepEqual(days, [{ date: '2026-11-29', sleep: 460, bed: '23:40', wake: '06:50', sleepScore: 81, steps: 8120, stress: 42, exercise: 30, weight: 64.2 }]);
  assert.equal(healthSummary(days[0]), '수면 7시간 40분 (23:40~06:50) · 걸음 8,120 · 운동 30분 · 스트레스 42 · 64.2kg');
  assert.throws(() => extract('stress', 'a,b\nfoo,bar'), /스트레스/);
});
