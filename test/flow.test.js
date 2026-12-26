import assert from 'node:assert/strict';
import test from 'node:test';
import { createFlow } from '../js/studio/flow.js';

const WIDTH = 96;
const HEIGHT = 128;

/** A soft pattern with a brighter square on it. */
function picture(squareX, squareY, seed = 0) {
  const grey = new Float32Array(WIDTH * HEIGHT);
  for (let y = 0; y < HEIGHT; y++) {
    for (let x = 0; x < WIDTH; x++) {
      const dx = x - squareX;
      const dy = y - squareY;
      const inside = dx >= 0 && dx < 30 && dy >= 0 && dy < 40;
      grey[y * WIDTH + x] = inside
        ? 0.7 + 0.2 * Math.sin(dx * 0.7) * Math.sin(dy * 0.5)
        : 0.3 + 0.1 * Math.sin(x * 0.4 + seed) * Math.cos(y * 0.3 + seed * 2);
    }
  }
  return grey;
}

test('follows what moves and leaves the room alone', () => {
  const way = createFlow(WIDTH, HEIGHT).between(picture(30, 40), picture(36, 37));
  const at = (x, y) => [way[2 * (y * WIDTH + x)] * WIDTH, way[2 * (y * WIDTH + x) + 1] * HEIGHT];
  const [x, y] = at(48, 58);
  assert.ok(Math.abs(x - 6) < 0.5 && Math.abs(y + 3) < 0.5, `square moved ${x}, ${y}`);
  const [roomX, roomY] = at(10, 110);
  assert.ok(Math.hypot(roomX, roomY) < 0.3, `room moved ${roomX}, ${roomY}`);
});

test('a still picture stays still and a cut is not followed', () => {
  const flow = createFlow(WIDTH, HEIGHT);
  const still = flow.between(picture(30, 40), picture(30, 40));
  assert.ok(!still || still.every((step) => Math.abs(step) < 1e-3));
  const noise = Float32Array.from({ length: WIDTH * HEIGHT }, (_, i) => (Math.sin(i * 12.9898) * 43758.5453) % 1 * 0.5 + 0.5);
  const cut = flow.between(picture(30, 40), noise);
  assert.ok(!cut || cut.every(Number.isFinite));
});
