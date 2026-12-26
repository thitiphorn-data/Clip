import assert from 'node:assert/strict';
import test from 'node:test';
import { loopPositions, oncePositions, poseAt } from '../js/studio/timeline.js';

test('five seconds of video become a ten second loop without a jump', () => {
  const positions = loopPositions(81, 16);
  assert.ok(Math.abs(positions.length / 16 - 10) < 0.6);
  const steps = positions.map((position, i) => Math.abs(positions[(i + 1) % positions.length] - position));
  assert.ok(Math.max(...steps) <= 1.05, 'never skips a frame, not even where the end meets the start');
  assert.ok(Math.min(...positions) >= 0 && Math.max(...positions) <= 80);
});

test('sixteen pictures a second play at thirty without changing speed', () => {
  const positions = loopPositions(81, 16, { out: 30 });
  assert.ok(Math.abs(positions.length / 30 - 10) < 0.6);
  assert.ok(Math.abs(positions[30] - 16) < 1e-9, 'one second in is still one second in');
  const steps = positions.map((position, i) => Math.abs(positions[(i + 1) % positions.length] - position));
  assert.ok(Math.max(...steps) < 0.56);
});

test('playing once keeps every frame', () => {
  assert.deepEqual(oncePositions(4), [0, 1, 2, 3]);
  const positions = oncePositions(17, 16, { out: 30 });
  assert.equal(positions.length, 31);
  assert.equal(positions.at(-1), 16);
});

test('movements made on the phone end where they began', () => {
  for (const move of ['sway', 'closer', 'turn']) {
    const start = poseAt(move, 0, 10);
    const end = poseAt(move, 1, 10);
    for (const key of Object.keys(start)) assert.ok(Math.abs(start[key] - end[key]) < 1e-6, `${move} ${key}`);
  }
});
