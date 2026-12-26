import assert from 'node:assert/strict';
import test from 'node:test';
import { followEdges, looseHair } from '../js/studio/puppet.js';

const WIDTH = 120;
const HEIGHT = 100;
const paint = (colourAt) => {
  const rgba = new Uint8ClampedArray(WIDTH * HEIGHT * 4).fill(255);
  for (let y = 0; y < HEIGHT; y++) for (let x = 0; x < WIDTH; x++) rgba.set(colourAt(x, y), (y * WIDTH + x) * 4);
  return rgba;
};
const field = (valueAt) => Float32Array.from({ length: WIDTH * HEIGHT }, (_, i) => valueAt(i % WIDTH, Math.floor(i / WIDTH)));
const WALL = [200, 180, 150];
const SHIRT = [40, 60, 120];

test('the cut-out lands on the edge seen in the photo, not on the rough guess', () => {
  const rgba = paint((x) => (x < 60 ? SHIRT : WALL));
  for (const off of [3, -3]) { // about as wrong as the person finder gets
    const outline = followEdges(field((x) => (x < 60 + off ? 1 : 0)), rgba, WIDTH, HEIGHT);
    const row = 50 * WIDTH;
    assert.ok(outline[row + 57] > 0.8 && outline[row + 60] < 0.3, `${off}: ${outline[row + 57]} ${outline[row + 60]}`);
  }
});

test('loose hair is taken off the wall, a cupboard joint is not', () => {
  const body = field((x) => (x < 40 ? 1 : 0));
  const hair = (x, y) => y > 20 && y < 35 && x === 44;
  const joint = (x, y) => y === 70;
  const rgba = paint((x, y) => (x < 40 ? SHIRT : hair(x, y) || joint(x, y) ? [60, 45, 40] : WALL));
  const found = looseHair(rgba, body, WIDTH, HEIGHT);
  assert.equal(found[28 * WIDTH + 44], 1);
  assert.equal(found[70 * WIDTH + 44], 0);
  assert.equal(found[50 * WIDTH + 80], 0);
});
