import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fixDoubleSpacing } from '../src/lib/paste.js';

test('한 줄씩 띄어 들어온 붙여넣기 정리', () => {
  assert.equal(fixDoubleSpacing('가\n\n나\n\n다'), '가\n나\n다');
  assert.equal(fixDoubleSpacing('가\r\n\r\n나\r\n\r\n다\r\n\r\n'), '가\n나\n다\n');
  assert.equal(fixDoubleSpacing('가\n\n나\n\n\n\n다\n\n라'), '가\n나\n\n다\n라');
  assert.equal(fixDoubleSpacing('가\n \n나\n\n다'), '가\n나\n다'); // 빈 줄에 공백
  assert.equal(fixDoubleSpacing('가\n나\n\n다\n\n라'), null); // 홑줄바꿈이 섞이면 원래 글
  assert.equal(fixDoubleSpacing('가\n\n나'), null); // 문단 둘은 그대로
  assert.equal(fixDoubleSpacing('한 줄'), null);
});
