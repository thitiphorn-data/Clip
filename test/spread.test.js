import assert from 'node:assert/strict';
import test from 'node:test';
import { findRest } from '../js/studio/spread.js';

const W = 80;
const H = 128;
const at = (x, y) => y * W + x;
const inside = (x, y, [left, top, right, bottom]) => x >= left && x < right && y >= top && y < bottom;
const FLOOR = [170, 120, 80];
const JEANS = [105, 135, 165];

/** A floor with grain, and things on it: [box, colour]. */
function scene(...things) {
  const rgba = new Uint8ClampedArray(W * H * 4);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const [, colour] = things.findLast(([box]) => inside(x, y, box)) ?? [null, FLOOR];
      const grain = 12 * Math.sin(x * 1.7 + y * 0.6);
      rgba.set([...colour.map((v) => v + grain), 255], at(x, y) * 4);
    }
  }
  return rgba;
}
const paintOver = (...box) => Uint8Array.from({ length: W * H }, (_, i) => (inside(i % W, Math.floor(i / W), box) ? 1 : 0));

test('paint runs on to where the thing ends, and not into the floor', () => {
  const rest = new Set(findRest(scene([[30, 40, 50, 100], JEANS]), paintOver(32, 38, 48, 94), W, H));
  assert.ok(rest.has(at(40, 96)) && rest.has(at(31, 70)) && rest.has(at(48, 70)), 'the hem and both sides');
  for (const i of rest) assert.ok(inside(i % W, Math.floor(i / W), [29, 39, 51, 101]), `${i % W} ${Math.floor(i / W)}`);
});

test('paint stays where it is when the colour goes on behind the thing', () => {
  assert.equal(findRest(scene(), paintOver(30, 40, 50, 100), W, H).length, 0, 'nothing but floor');
  const dress = scene([[10, 20, 70, 110], [235, 215, 200]], [[36, 60, 44, 66], [220, 90, 120]]);
  const rest = findRest(dress, paintOver(33, 57, 47, 69), W, H);
  assert.equal(rest.length, 0, 'a bow comes off, the dress stays');
});

test('fills small gaps between two strokes', () => {
  const paint = paintOver(30, 40, 50, 100);
  for (let y = 60; y < 70; y++) paint[at(40, y)] = 0;
  assert.deepEqual(findRest(scene(), paint, W, H).sort((a, b) => a - b), Array.from({ length: 10 }, (_, k) => at(40, 60 + k)));
});

test('paint does not jump over to another thing of the same colour', () => {
  const rest = findRest(scene([[20, 60, 30, 70], JEANS], [[36, 60, 40, 70], JEANS]), paintOver(19, 59, 31, 71), W, H);
  assert.equal(rest.length, 0);
  assert.deepEqual(findRest(scene(), new Uint8Array(W * H), W, H), [], 'no paint, nothing to do');
});
