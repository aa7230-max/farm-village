/* 정리(.90) 회귀 방지: 공용 헬퍼 값 + 같은 파일 안 함수 중복 정의 금지
   실행: node tools/refactor.test.mjs */
import assert from 'node:assert';
import { readFileSync } from 'node:fs';
import { clamp, clamp01, lerp, smooth, TAU } from '../battle/util.js';

assert.equal(clamp(5, 0, 3), 3);
assert.equal(clamp(-1, 0, 3), 0);
assert.equal(clamp(2, 0, 3), 2);
assert.equal(clamp01(2), 1);
assert.equal(clamp01(-2), 0);
assert.equal(lerp(0, 10, 0.25), 2.5);
assert.equal(smooth(0, 1, 0), 0);
assert.equal(smooth(0, 1, 1), 1);
assert.equal(smooth(0, 1, 0.5), 0.5);
assert.equal(TAU, Math.PI * 2);

const files = ['game.js', 'battle/battle.js', 'battle/vfx.js', 'battle/arena.js',
  'battle/gesture.js', 'titan/titan.js', 'smash/smash.js'];
for (const f of files) {
  const src = readFileSync(new URL('../' + f, import.meta.url), 'utf8');
  const names = [...src.matchAll(/^(?:export\s+)?(?:async\s+)?function\s+(\w+)/gm)].map((m) => m[1]);
  const dup = names.filter((n, i) => names.indexOf(n) !== i);
  assert.deepEqual(dup, [], `${f} 중복 함수 정의: ${dup}`);
  assert.ok(!/^const (clamp|lerp|clamp01|smooth|TAU) =/m.test(src) || f === 'game.js',
    `${f} 공용 헬퍼를 다시 복붙했어요 — battle/util.js에서 import 하세요`);
}
console.log('refactor.test.mjs 통과');
