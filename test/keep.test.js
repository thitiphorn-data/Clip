import assert from 'node:assert/strict';
import test from 'node:test';
import { findChange } from '../js/studio/keep.js';

const W = 72;
const H = 128;
const picture = (colour) => {
  const rgba = new Uint8ClampedArray(W * H * 4);
  for (let i = 0; i < W * H; i++) rgba.set([...colour(i % W, Math.floor(i / W)), 255], i * 4);
  return rgba;
};
const room = (x, y) => [90 + x, 60 + y, 150 - y + 20 * Math.sin(x / 3)];
const inPatch = (x, y) => x > 20 && x < 40 && y > 70 && y < 110;
const at = (x, y) => y * W + x;

test('takes only the changed patch, and undoes the drift of the colours', () => {
  const before = picture((x, y) => (inPatch(x, y) ? [70, 100, 150] : room(x, y)));
  const after = picture((x, y) => (inPatch(x, y) ? [230, 200, 180] : room(x, y)).map((v) => v * 1.04 + 5));
  const { mask, colours } = findChange(before, after, W, H);
  assert.ok(mask[at(30, 90)] > 0.95, 'the patch is new');
  assert.ok(mask[at(60, 20)] === 0 && mask[at(8, 40)] < 0.01, 'the rest is old');
  for (const [k, d] of colours) assert.ok(Math.abs(k * (120 * 1.04 + 5) + d - 120) < 2, `${k} ${d}`);
});

test('leaves pictures alone that do not line up', () => {
  const before = picture(room);
  assert.equal(findChange(before, picture((x, y) => room((x * 7) % W, (y * 5) % H)), W, H), null);
  const { mask } = findChange(before, before, W, H);
  assert.ok(mask.every((v) => v === 0));
});

test('leaves out what the AI changed on its own somewhere else', () => {
  const onWall = (x, y) => x > 48 && y > 10 && y < 60;
  const before = picture(room);
  const after = picture((x, y) => (inPatch(x, y) || onWall(x, y) ? [240, 230, 40] : room(x, y)));
  const wanted = (i) => i % W > 25 && i % W < 45 && Math.floor(i / W) > 60;
  const { mask } = findChange(before, after, W, H, wanted);
  assert.ok(mask[at(30, 90)] > 0.95, 'the change that was asked for');
  assert.ok(mask[at(60, 30)] === 0, 'not the other one');
  const lost = findChange(before, after, W, H, () => false);
  assert.ok(lost.mask[at(30, 90)] > 0.95, 'better all of it than nothing');
});
