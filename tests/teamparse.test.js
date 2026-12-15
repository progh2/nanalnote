import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseTeamsLocal, normTeams, normPhone, teamMemo } from '../src/lib/teamparse.js';

// 지어낸 이름·번호 (실제 학생 아님)
const SAMPLE = [
  '별빛\t1108\t홍길동\t010-1111-0001\t김교사 선생님\t1101/성춘향/010-1111-0002\t1116/이몽룡/010-1111-0003',
  '바다 탐험대\t1307\t고은별\t010-1111-0004\t박선생\t1201/정다온/01011110005\t1216/윤나래/01011110006\t',
  '같은팀\t2110\t임하늘\t010-1111-0007\t최교사쌤\t2202 / 한가람 / 010-1111-0008\t2303/서하은/ 010-1111-0009',
  '같은팀\t2110\t임하늘\t010-1111-0007\t최교사쌤\t2202 / 한가람 / 010-1111-0008\t2303/서하은/ 010-1111-0009',
  '혼자\t2401\t문가온\tgaon@example.com\t',
].join('\n');

test('참가 명단 규칙 읽기: 팀·팀장·지도교사·팀원·연락처', () => {
  const teams = parseTeamsLocal(SAMPLE);
  assert.equal(teams.length, 4); // 같은 줄 두 번은 하나로
  assert.deepEqual(teams[0], { team: '별빛', teacher: '김교사', members: [
    { no: '1108', name: '홍길동', phone: '010-1111-0001', leader: true },
    { no: '1101', name: '성춘향', phone: '010-1111-0002' },
    { no: '1116', name: '이몽룡', phone: '010-1111-0003' }] });
  assert.equal(teams[1].team, '바다 탐험대');
  assert.equal(teams[1].teacher, '박선생');
  assert.equal(teams[1].members[2].phone, '010-1111-0006');
  assert.equal(teams[2].teacher, '최교사');
  assert.deepEqual(teams[2].members.map((m) => m.no), ['2110', '2202', '2303']);
  assert.deepEqual(teams[3].members, [{ no: '2401', name: '문가온', email: 'gaon@example.com', leader: true }]);
  assert.equal(teamMemo(teams[0]), '팀장 홍길동 · 지도교사 김교사 선생님');
  assert.equal(teamMemo(teams[3]), ''); // 개인 참가: 팀장 없음
  assert.equal(teamMemo({ ...teams[3], teacher: '김교사' }), '지도교사 김교사 선생님');
});

test('AI 결과 다듬기와 전화번호 모양', () => {
  assert.equal(normPhone('01012345678'), '010-1234-5678');
  assert.equal(normPhone('+82 10-1234-5678'), '010-1234-5678');
  const t = normTeams([{ team: ' A ', teacher: '김교사 선생님', members: [{ no: '1101 ', name: '홍길동', phone: '010 1111 0001', email: 'x' }] }]);
  assert.deepEqual(t, [{ team: 'A', teacher: '김교사', members: [{ no: '1101', name: '홍길동', phone: '010-1111-0001', leader: true }] }]);
});
