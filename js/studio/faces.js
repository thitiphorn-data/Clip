// Nobody's face may be seen in a clip. AI video does not always keep the phone in front of it when
// the model turns, so every frame is checked here, on the device: whatever shows of the face is
// painted over with plain skin, and moments that show a lot of it can be left out of the loop.

import { AppError } from '../errors.js';
import { blur, followEdges } from './puppet.js';
import { loadFinder } from './vision.js';

const CLOSE = 256; // size of the close-up of the head that gets examined
/** The model that tells hair, skin, face, clothes and things apart. A big file, 16 MB. */
export const FACE_FINDER = 'selfie_multiclass_256x256.tflite';
const PARTS = { room: 0, hair: 1, face: 3, thing: 5 }; // numbers of the finder's classes
const HEAD_SHARE = 0.37; // how much of the close-up's width the head takes

/**
 * From this width on, a face counts as seen. It is the widest round spot of face that nothing covers,
 * and 1 is the width of the head. The strips of cheek that tied-up hair leaves on both sides of the
 * phone stay below it, however long they are; once the head turns, eye, nose and mouth come in view.
 */
export const VISIBLE = 0.28;

const ramp = (lo, hi, v) => {
  const t = Math.min(1, Math.max(0, (v - lo) / (hi - lo)));
  return t * t * (3 - 2 * t);
};

/** Groups neighbouring points for which `is` holds. */
export function areas(w, h, is) {
  const seen = new Uint8Array(w * h);
  const all = [];
  for (let start = 0; start < seen.length; start++) {
    if (seen[start] || !is(start)) continue;
    const area = [start];
    seen[start] = 1;
    for (let k = 0; k < area.length; k++) {
      const i = area[k];
      const x = i % w;
      for (const j of [x ? i - 1 : -1, x < w - 1 ? i + 1 : -1, i - w, i + w]) {
        if (j < 0 || j >= seen.length || seen[j] || !is(j)) continue;
        seen[j] = 1;
        area.push(j);
      }
    }
    all.push(area);
  }
  return all;
}

/**
 * Finds the head from its hair and face: the middle of its top, and how wide it is.
 * The width is taken half a head below the top, where long hair does not count yet.
 * @returns {{x: number, y: number, size: number} | null} in pixels of the masks
 */
export function measureHead(hair, face, w, h) {
  let best = null;
  for (const area of areas(w, h, (i) => hair[i] + face[i] >= 0.5)) {
    const worth = area.reduce((sum, i) => sum + hair[i] + 4 * face[i], 0);
    if (!best || worth > best.worth) best = { worth, area };
  }
  if (!best || best.area.length < 24) return null;

  const left = new Float32Array(h).fill(w);
  const right = new Float32Array(h).fill(-1);
  for (const i of best.area) {
    const y = Math.floor(i / w);
    left[y] = Math.min(left[y], i % w);
    right[y] = Math.max(right[y], i % w);
  }
  let top = 0;
  while (right[top] - left[top] < 2 && top < h - 1) top++;
  let from = w;
  let to = 0;
  for (let y = top; y < h; y++) {
    from = Math.min(from, left[y]);
    to = Math.max(to, right[y]);
    if (to - from + 1 <= 2 * (y - top + 1)) break;
  }
  return { x: (from + to + 1) / 2, y: top, size: to - from + 1 };
}

/** A rectangle out of a plane of values that is `w` wide. */
function cutOut(plane, w, left, top, width, height) {
  const piece = new Float32Array(width * height);
  for (let y = 0; y < height; y++) piece.set(plane.subarray((top + y) * w + left, (top + y) * w + left + width), y * width);
  return piece;
}

/** Highest (or, upside down, lowest) value within `reach` steps of each point. */
function stretch(src, w, h, reach, sign) {
  let from = src;
  for (const [step, length, lines, jump] of [[1, w, h, w], [w, h, w, 1]]) {
    const to = new Float32Array(src.length);
    for (let line = 0; line < lines; line++) {
      const start = line * jump;
      for (let k = 0; k < length; k++) {
        let top = -Infinity;
        for (let q = Math.max(0, k - reach); q <= Math.min(length - 1, k + reach); q++) top = Math.max(top, sign * from[start + q * step]);
        to[start + k * step] = sign * top;
      }
    }
    from = to;
  }
  return from;
}

/** @returns {number} how wide the largest round spot is that fits between the points left out of `on` */
function widest(on, w, h) {
  const far = Float32Array.from(on, (v) => (v ? Infinity : 0));
  const at = (x, y) => (x < 0 || y < 0 || x >= w || y >= h ? 0 : far[y * w + x]);
  let top = 0;
  for (const side of [-1, 1]) { // from the top left, then back from the bottom right
    for (let k = 0; k < far.length; k++) {
      const i = side < 0 ? k : far.length - 1 - k;
      if (!far[i]) continue;
      const x = i % w;
      const y = Math.floor(i / w);
      far[i] = Math.min(far[i], at(x + side, y) + 1, at(x, y + side) + 1, at(x - 1, y + side) + Math.SQRT2, at(x + 1, y + side) + Math.SQRT2);
      if (side > 0) top = Math.max(top, far[i]);
    }
  }
  return 2 * top;
}

/** Fills an upright thing with straight sides, such as a phone, between the marked points of its rows. */
function fillRows(marked, w, h) {
  const ends = Array.from({ length: h }, (_, y) => {
    const row = marked.subarray(y * w, (y + 1) * w);
    return [row.indexOf(1), row.lastIndexOf(1)];
  });
  const inside = new Float32Array(w * h);
  const middle = (values) => values.sort((a, b) => a - b)[values.length >> 1];
  for (let y = 0; y < h; y++) {
    const around = ends.slice(Math.max(0, y - 3), y + 4).filter(([from]) => from >= 0);
    if (around.length < 4) continue;
    inside.fill(1, y * w + middle(around.map(([from]) => from)), y * w + middle(around.map(([, to]) => to)) + 1);
  }
  return inside;
}

/** The points that surely belong to the phone. Where the finder hesitates, a light phone is told by its colour. */
function findPhone(colours, thing, inReach) {
  const marked = Uint8Array.from(thing, (v, i) => (v > 0.88 && inReach(i) ? 1 : 0));
  const count = marked.reduce((sum, v) => sum + v, 0);
  if (count < 30) return marked;
  const usual = colours.map((values) => values.reduce((sum, v, i) => sum + marked[i] * v, 0) / count);
  if (Math.min(...usual) < 80) return marked; // on a dark phone, lashes and brows would look alike
  for (let i = 0; i < marked.length; i++) {
    if (!marked[i] && thing[i] > 0.4 && inReach(i) && Math.hypot(...usual.map((v, c) => v - colours[c][i])) < 30) marked[i] = 1;
  }
  return marked;
}

/**
 * Takes a face out of a close-up of the head. What clearly is face becomes soft skin. Next to the
 * phone, where an eye may peep out, thin dark things (lashes, brow, pupil) and small bright ones
 * melt into what is around them; hair, fingers and the phone itself stay as they are.
 *
 * @param {Uint8ClampedArray} rgba close-up of the head
 * @param {{face: Float32Array, hair: Float32Array, thing: Float32Array, room: Float32Array}} parts
 *        how surely each point is what, 0..1
 * @param {{x: number, y: number, size: number}} head as found by measureHead()
 * @returns {{shown: number, rgba: Uint8ClampedArray}} how wide a spot of the face could be seen below
 *          the brows (see VISIBLE), and the new colours with how much to cover as alpha
 */
export function blankFace(rgba, { face, hair, thing, room }, w, h, head) {
  const n = w * h;
  const { size } = head;
  const plane = (value) => Float32Array.from({ length: n }, (_, i) => value(i));
  // The forehead has nothing to hide, so counting starts just above the brows.
  const down = (i) => (Math.floor(i / w) - head.y) / size;
  const below = (i) => ramp(0.34, 0.46, down(i));
  const colours = [0, 1, 2].map((c) => plane((i) => rgba[i * 4 + c]));
  const reach = Math.max(2, Math.round(size * 0.06));
  const small = Math.max(1, Math.round(size * 0.02));
  const calm = colours.map((values) => {
    const noDark = stretch(stretch(values, w, h, reach, 1), w, h, reach, -1);
    return blur(stretch(stretch(noDark, w, h, small, -1), w, h, small, 1), w, h, 1.7);
  });
  const light = ([r, g, b], i) => 0.299 * r[i] + 0.587 * g[i] + 0.114 * b[i];

  const phone = fillRows(findPhone(colours, thing, (i) => (
    down(i) > 0.2 && down(i) < 1.6 && Math.abs((i % w) - head.x) < 0.7 * size)), w, h);
  const byPhone = stretch(phone, w, h, reach, 1);
  // An ear between the hair is no secret: it is neither the main part of the face nor by the phone.
  const parts = areas(w, h, (i) => face[i] > 0.3 && down(i) > 0.34);
  const largest = Math.max(0, ...parts.map((part) => part.length));
  const mine = new Float32Array(n);
  const seen = new Uint8Array(n);
  for (const part of parts) {
    if (part.length < largest && !part.some((i) => byPhone[i])) continue;
    for (const i of part) {
      mine[i] = 1;
      seen[i] = face[i] > 0.5 && down(i) > 0.45 ? 1 : 0;
    }
  }
  const near = stretch(mine, w, h, small + 1, 1);
  const shown = widest(seen, w, h) / size;

  // A little of the face is tidied up next to the phone only. Once a lot shows, all of it is treated.
  const whole = ramp(0.9 * VISIBLE, 1.25 * VISIBLE, shown);
  const beside = stretch(phone, w, h, Math.round(size * 0.17), 1);
  const around = whole ? stretch(mine, w, h, reach, 1) : mine;
  const eyeLevel = (i) => below(i) * (1 - ramp(0.74, 0.86, down(i))) * (1 - ramp(0.5, 0.62, Math.abs((i % w) - head.x) / size));
  const peeping = plane((i) => (phone[i] ? 0 : Math.max(beside[i], whole * around[i]) * eyeLevel(i)
    * (1 - ramp(0.4, 0.8, hair[i])) * (1 - ramp(0.3, 0.7, room[i])) * ramp(5, 14, Math.abs(light(calm, i) - light(colours, i)))));
  const melt = blur(stretch(peeping, w, h, small, 1), w, h, 1.2);

  const fine = shown > 0.03 ? followEdges(face, rgba, w, h, Math.round(size * 0.065), 1e-3) : face;
  const weight = plane((i) => ramp(0.4, 0.9, fine[i]) + 1e-4);
  const amount = blur(weight, w, h, size * 0.1);
  // A cheek becomes plain skin. A whole face without eyes would look odd; that one is blurred.
  const soft = calm.map((values, c) => blur(plane((i) => (values[i] + whole * (colours[c][i] - values[i])) * weight[i]), w, h, size * 0.1));

  const out = new Uint8ClampedArray(n * 4);
  for (let i = 0; i < n; i++) {
    const sure = near[i] * below(i) * ramp(0.25, 0.65, fine[i]) * (1 - (1 - whole) * ramp(0.2, 0.5, hair[i]));
    const cover = Math.max(sure, phone[i] ? 0 : Math.min(1, melt[i] * 1.5));
    if (cover < 0.01) continue;
    for (let c = 0; c < 3; c++) out[i * 4 + c] = calm[c][i] + (sure / cover) * (soft[c][i] / amount[i] - calm[c][i]);
    out[i * 4 + 3] = 255 * cover;
  }
  return { shown, rgba: out };
}

/** Reads what is where in a picture: how surely each point is hair, face, a thing, or the room. */
async function readParts(canvas) {
  const finder = await loadFinder(FACE_FINDER);
  const result = finder.segment(canvas);
  const { width, height } = result.confidenceMasks[0];
  const parts = { width, height };
  for (const [name, k] of Object.entries(PARTS)) parts[name] = Float32Array.from(result.confidenceMasks[k].getAsFloat32Array());
  result.close?.();
  return parts;
}

/**
 * Marks somebody in a picture, on a grid of `w` by `h` points.
 * @param {HTMLCanvasElement} canvas
 * @returns {Promise<Record<'person' | 'head' | 'hair', (i: number) => boolean>>} the whole person with
 *          everything worn, the head with all of its hair, and what is hair for certain
 */
export async function whereIsWho(canvas, w, h) {
  const { width, height, room, hair, face } = await readParts(canvas);
  const at = (i) => Math.floor((Math.floor(i / w) + 0.5) * (height / h)) * width + Math.floor(((i % w) + 0.5) * (width / w));
  return {
    person: (i) => room[at(i)] < 0.5,
    head: (i) => hair[at(i)] + face[at(i)] > 0.5,
    hair: (i) => hair[at(i)] > 0.9,
  };
}

const canvasOf = (width, height) => {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  return canvas;
};

/** Follows the head of one person through pictures of the same size, and cleans the face in each. */
export function createFaceGuard(width, height) {
  const whole = canvasOf(Math.round((512 * width) / Math.max(width, height)), Math.round((512 * height) / Math.max(width, height)));
  const close = canvasOf(CLOSE, CLOSE);
  const wide = whole.getContext('2d', { alpha: false, willReadFrequently: true });
  const near = close.getContext('2d', { alpha: false, willReadFrequently: true });
  let box = null; // the close-up: left, top and side in picture pixels

  const boxAround = (head, scale, left, top) => {
    const side = (head.size * scale) / HEAD_SHARE;
    return { x: left + head.x * scale - side / 2, y: top + (head.y - 0.35 * head.size) * scale, side };
  };

  return {
    /**
     * @param {HTMLCanvasElement} picture
     * @returns {Promise<{shown: number, box: object, width: number, height: number, rgba: Uint8ClampedArray} | null>} null = no head
     *          `shown` is how wide a spot of the face can be seen (see VISIBLE), `rgba` what to
     *          lay over `box`, in `width` times `height` points
     */
    async check(picture) {
      for (const again of [false, true]) {
        if (!box) {
          wide.imageSmoothingQuality = 'high';
          wide.drawImage(picture, 0, 0, whole.width, whole.height);
          const parts = await readParts(whole);
          const head = measureHead(parts.hair, parts.face, parts.width, parts.height);
          if (!head) return null;
          box = boxAround(head, width / parts.width, 0, 0);
        }
        const at = box;
        near.fillStyle = '#888';
        near.fillRect(0, 0, CLOSE, CLOSE);
        near.imageSmoothingQuality = 'high';
        near.drawImage(picture, at.x, at.y, at.side, at.side, 0, 0, CLOSE, CLOSE);
        const parts = await readParts(close);
        const head = measureHead(parts.hair, parts.face, CLOSE, CLOSE);
        // A head much larger or smaller than a moment ago means that the wrong thing was followed.
        const share = head ? head.size / CLOSE / HEAD_SHARE : 0;
        if (share < 0.6 || share > 1.7) {
          box = null;
          if (again) return null;
          continue;
        }
        const next = boxAround(head, at.side / CLOSE, at.x, at.y);
        const calm = (a, b) => a + 0.5 * (b - a);
        box = { x: calm(at.x, next.x), y: calm(at.y, next.y), side: calm(at.side, next.side) };
        // Only the head matters from here on, and a smaller piece takes much less time.
        const x = Math.max(0, Math.floor(head.x - 0.85 * head.size));
        const y = Math.max(0, Math.floor(head.y));
        const w = Math.min(CLOSE, Math.ceil(head.x + 0.85 * head.size)) - x;
        const h = Math.min(CLOSE, Math.ceil(head.y + 1.75 * head.size)) - y;
        const piece = Object.fromEntries(Object.keys(PARTS).map((name) => [name, cutOut(parts[name], CLOSE, x, y, w, h)]));
        const scale = at.side / CLOSE;
        return {
          box: { x: at.x + x * scale, y: at.y + y * scale, width: w * scale, height: h * scale },
          width: w,
          height: h,
          ...blankFace(near.getImageData(x, y, w, h).data, piece, w, h, { x: head.x - x, y: head.y - y, size: head.size }),
        };
      }
      return null;
    },
    close() {
      whole.width = whole.height = close.width = close.height = 0;
    },
  };
}

/** Lays the cleaned face over the picture it was found in. */
export function createTouchUp() {
  const patch = canvasOf(CLOSE, CLOSE);
  const context = patch.getContext('2d');
  return {
    apply(canvas, found) {
      if (!found) return;
      const { box, width, height, rgba } = found;
      context.clearRect(0, 0, CLOSE, CLOSE);
      context.putImageData(new ImageData(rgba, width, height), 0, 0);
      const picture = canvas.getContext('2d');
      picture.imageSmoothingQuality = 'high';
      picture.drawImage(patch, 0, 0, width, height, box.x, box.y, box.width, box.height);
    },
    close() {
      patch.width = patch.height = 0;
    },
  };
}

/**
 * The longest part of a video in which the face stays hidden.
 * @param {number[]} shown how wide a spot of the face can be seen in each frame
 * @param {number} [margin] frames to leave out next to one that shows the face
 * @returns {{from: number, to: number}} first and last frame; `to` is before `from` if there is none
 */
export function hiddenStretch(shown, margin = 2) {
  const last = shown.length - 1;
  // One odd reading between two others is a mistake of the finder, not a glimpse of the face.
  const sure = shown.map((v, i) => [shown[Math.max(0, i - 1)], v, shown[Math.min(last, i + 1)]].sort((a, b) => a - b)[1]);
  let best = { from: 0, to: -1 };
  for (let from = 0; from <= last; from++) {
    if (sure[from] >= VISIBLE) continue;
    let to = from;
    while (to < last && sure[to + 1] < VISIBLE) to++;
    const part = { from: from ? from + margin : 0, to: to < last ? to - margin : last };
    if (part.to - part.from > best.to - best.from) best = part;
    from = to;
  }
  return best;
}

/**
 * Looks for the face in every frame of a video.
 * @param {Awaited<ReturnType<import('./frames.js').openVideo>>} reader
 * @param {{onProgress?: (share: number) => void, signal?: AbortSignal}} [options]
 * @returns {Promise<{shown: number[], touchUp: (canvas: HTMLCanvasElement, index: number) => void, close: () => void}>}
 */
export async function watchFaces(reader, { onProgress, signal } = {}) {
  const step = reader.fps > 24.5 ? 2 : 1; // people do not move much in a thirtieth of a second
  const guard = createFaceGuard(reader.width, reader.height);
  const found = [];
  try {
    for (let i = 0; i < reader.count; i += step) {
      if (signal?.aborted) throw new AppError('stopped');
      found.push(await guard.check((await reader.at(i)).a));
      onProgress?.(Math.min(1, (i + step) / reader.count));
      await new Promise((resolve) => setTimeout(resolve)); // lets the page react to taps
    }
  } finally {
    guard.close();
  }
  const of = (index) => found[Math.min(found.length - 1, Math.round(index / step))];
  const brush = createTouchUp();
  return {
    shown: Array.from({ length: reader.count }, (_, i) => of(i)?.shown ?? 0),
    touchUp: (canvas, index) => brush.apply(canvas, of(index)),
    close: brush.close,
  };
}
