import assert from 'node:assert/strict';
import test from 'node:test';
import { VISIBLE, blankFace, hiddenStretch, measureHead } from '../js/studio/faces.js';

const W = 128;
const H = 128;
const plane = (value) => Float32Array.from({ length: W * H }, (_, i) => value(i % W, Math.floor(i / W)));
const inside = (x, y, cx, cy, rx, ry) => ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 < 1;

/** A head of 48 with hair around it, two dark eyes, and a phone in front from `phoneFrom` to `phoneTo`. */
function portrait([phoneFrom, phoneTo] = [0, -1]) {
  const isPhone = (x, y) => x >= phoneFrom && x <= phoneTo && y > 44 && y < 96;
  const isFace = (x, y) => inside(x, y, 64, 62, 17, 24) && !isPhone(x, y);
  const isHair = (x, y) => !isPhone(x, y) && !isFace(x, y) && inside(x, y, 64, 56, 24, 30);
  const isEye = (x, y) => inside(x, y, 56, 58, 4, 2) || inside(x, y, 72, 58, 4, 2);
  const parts = {
    face: plane((x, y) => (isFace(x, y) ? 0.9 : 0)),
    hair: plane((x, y) => (isHair(x, y) ? 0.9 : 0)),
    thing: plane((x, y) => (isPhone(x, y) ? 0.92 : 0)),
    room: plane((x, y) => (isPhone(x, y) || isFace(x, y) || isHair(x, y) ? 0 : 0.9)),
  };
  const rgba = new Uint8ClampedArray(W * H * 4);
  for (let i = 0; i < W * H; i++) {
    const [x, y] = [i % W, Math.floor(i / W)];
    const colour = isPhone(x, y) ? [240, 200, 210] : isFace(x, y) ? (isEye(x, y) ? [30, 20, 20] : [225, 190, 170]) : isHair(x, y) ? [50, 30, 25] : [200, 200, 200];
    rgba.set([...colour, 255], i * 4);
  }
  return { rgba, parts };
}

const eyeAfter = ({ rgba, parts }, x, y) => {
  const head = measureHead(parts.hair, parts.face, W, H);
  const { shown, rgba: cover } = blankFace(rgba, parts, W, H, head);
  const i = (y * W + x) * 4;
  const share = cover[i + 3] / 255;
  return { shown, red: rgba[i] * (1 - share) + cover[i] * share, head, cover };
};

test('finds the head by its hair and face', () => {
  const { parts } = portrait();
  const head = measureHead(parts.hair, parts.face, W, H);
  assert.ok(Math.abs(head.x - 64) < 2 && Math.abs(head.y - 26) < 3 && head.size > 38 && head.size < 54, JSON.stringify(head));
  assert.equal(measureHead(plane(() => 0), plane(() => 0), W, H), null);
});

test('a face without a phone in front counts as seen, and its eyes disappear', () => {
  const { shown, red } = eyeAfter(portrait(), 56, 58);
  assert.ok(shown > VISIBLE, `${shown}`);
  assert.ok(red > 90, `the eye was 30, now ${red}`);
});

test('behind the phone the face counts as hidden, and the phone stays as it is', () => {
  const picture = portrait([46, 82]);
  const { shown, cover } = eyeAfter(picture, 56, 58);
  assert.ok(shown < 0.02, `${shown}`);
  for (let y = 50; y < 90; y += 5) for (let x = 50; x < 80; x += 5) assert.ok(cover[(y * W + x) * 4 + 3] < 40, `phone at ${x},${y}`);
});

test('an eye that peeps out next to the phone melts away', () => {
  const { shown, red } = eyeAfter(portrait([56, 88]), 53, 58);
  assert.ok(shown > 0.02 && shown < VISIBLE, `${shown}`);
  assert.ok(red > 110, `the eye was 30, now ${red}`);
});

test('cheeks on both sides of the phone are fine, as with a ponytail', () => {
  const { shown } = eyeAfter(portrait([56, 72]), 56, 58);
  assert.ok(shown > 0.1 && shown < VISIBLE, `${shown}`);
});

test('the loop uses the longest stretch without a face', () => {
  const shown = [...Array(40).fill(0.02), ...Array(20).fill(0.3), ...Array(22).fill(0.05)];
  assert.deepEqual(hiddenStretch(shown), { from: 0, to: 37 });
  assert.deepEqual(hiddenStretch(Array(10).fill(0)), { from: 0, to: 9 });
  assert.deepEqual(hiddenStretch([...Array(5).fill(0.4), ...Array(20).fill(0)]), { from: 7, to: 24 });
  const blink = Array(30).fill(0.01);
  blink[12] = 0.5; // one odd reading is not a face
  assert.deepEqual(hiddenStretch(blink), { from: 0, to: 29 });
  assert.ok(hiddenStretch(Array(9).fill(0.5)).to < 0);
});
