// The AI repaints the whole picture even when it was asked to change one thing: the colours drift a
// little every time, and now and then the room is not the same either. So only the change that was
// asked for is taken from its picture; everywhere else the old one stays, down to the last pixel.

import { readPicture } from '../photos.js';
import { areas, whereIsWho } from './faces.js';
import { blur } from './puppet.js';

const SMALL = 256; // long side of the copies that get compared

/**
 * Compares two pictures of the same scene.
 * @param {Uint8ClampedArray} before
 * @param {Uint8ClampedArray} after same size
 * @param {((i: number) => boolean) | null} [wanted] which points the change was meant for
 * @returns {{mask: Float32Array, colours: [number, number][]} | null} how much to take from the new
 *          picture at each point (0..1), and factor and offset that turn its reds, greens and blues
 *          into the old ones; null when hardly anything is the same, so the pictures cannot be joined
 */
export function findChange(before, after, w, h, wanted = null) {
  const n = w * h;
  let colours = [[1, 0], [1, 0], [1, 0]];
  const off = new Float32Array(n);
  let same = 0;
  // Points that did not change tell how the colours drifted, and that in turn tells which those are.
  for (const limit of [48, 30, 20, 14, 14]) {
    same = 0;
    for (let i = 0; i < n; i++) {
      off[i] = Math.max(...colours.map(([k, d], c) => Math.abs(before[i * 4 + c] - k * after[i * 4 + c] - d)));
      if (off[i] < limit) same++;
    }
    if (same < 0.4 * n) return null;
    colours = colours.map((_, c) => {
      let [x, y, xx, xy] = [0, 0, 0, 0];
      for (let i = 0; i < n; i++) {
        if (off[i] >= limit) continue;
        const [a, b] = [after[i * 4 + c], before[i * 4 + c]];
        x += a; y += b; xx += a * a; xy += a * b;
      }
      const spread = xx - (x * x) / same;
      const k = spread > same ? Math.min(1.25, Math.max(0.8, (xy - (x * y) / same) / spread)) : 1;
      return [k, (y - k * x) / same];
    });
  }

  // Edges are never drawn quite the same twice. A change is a patch, or a thin line with a lot of difference.
  const calm = blur(off, w, h, 1.7);
  const changed = new Float32Array(n);
  const found = areas(w, h, (i) => calm[i] > 13)
    .filter((area) => area.length * area.reduce((top, i) => Math.max(top, calm[i]), 0) > 500);
  // Whatever changed somewhere else, the AI did on its own.
  const place = wanted ? off.reduce((sum, _, i) => sum + (wanted(i) ? 1 : 0), 0) : 0;
  const meant = found.filter((area) => {
    const inside = wanted ? area.filter(wanted).length : 0;
    return inside > 0.12 * area.length || inside > 0.25 * place;
  });
  for (const area of meant.length ? meant : found) for (const i of area) changed[i] = 1;
  const wide = blur(changed, w, h, 4.5);
  return { mask: blur(Float32Array.from(wide, (v) => (v > 0.04 ? 1 : 0)), w, h, 2.4), colours };
}

function pixels(picture, width, height) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d', { willReadFrequently: true });
  context.imageSmoothingQuality = 'high';
  context.drawImage(picture, 0, 0, width, height);
  return { canvas, context, image: context.getImageData(0, 0, width, height) };
}

/** Tells which points of a picture a change is for. */
async function findPlace(old, made, { on, paint }, w, h) {
  const spots = [];
  if (paint) {
    const marked = await readPicture(paint);
    const [clean, painted] = [old, marked].map((picture) => pixels(picture, w, h).image.data);
    marked.close();
    const under = Float32Array.from({ length: w * h }, (_, i) => (
      Math.max(...[0, 1, 2].map((c) => Math.abs(clean[i * 4 + c] - painted[i * 4 + c]))) > 24 ? 1 : 0));
    const near = blur(under, w, h, 5); // paint is laid on roughly: what is right next to it counts as well
    spots.push((i) => near[i] > 0.02);
  }
  if (on) {
    // Seen in both pictures: long hair that is gone now, and an arm that is somewhere else.
    for (const picture of [old, made]) spots.push((await whereIsWho(pixels(picture, 2 * w, 2 * h).canvas, w, h))[on]);
  }
  return (i) => spots.some((is) => is(i));
}

/**
 * @param {Blob} before the picture that was to be changed
 * @param {Blob} after  what the AI made of it
 * @param {{on?: 'person' | 'head', paint?: Blob}} [place] where the change belongs: on the person, on
 *        the head, or where `paint`, a copy of the old picture, has paint on it. Without it, anywhere.
 * @returns {Promise<Blob>} the old picture with only the changed part of the new one in it, or the
 *          new one as it is when the two do not line up
 */
export async function keepRest(before, after, place = {}) {
  const [old, made] = await Promise.all([readPicture(before), readPicture(after)]);
  try {
    if (Math.abs((old.width * made.height) / (old.height * made.width) - 1) > 0.02) return after;
    const scale = SMALL / Math.max(old.width, old.height);
    const [w, h] = [Math.round(old.width * scale), Math.round(old.height * scale)];
    const wanted = place.on || place.paint
      ? await findPlace(old, made, place, w, h).catch((error) => { console.warn('place', error); return null; })
      : null;
    const change = findChange(pixels(old, w, h).image.data, pixels(made, w, h).image.data, w, h, wanted);
    if (!change) return after;

    const patch = document.createElement('canvas');
    patch.width = w;
    patch.height = h;
    const shape = new ImageData(w, h);
    change.mask.forEach((v, i) => { shape.data[i * 4 + 3] = 255 * v; });
    patch.getContext('2d').putImageData(shape, 0, 0);

    const { width, height } = old;
    const { canvas, context, image } = pixels(made, width, height);
    const tables = change.colours.map(([k, d]) => Uint8ClampedArray.from({ length: 256 }, (_, v) => k * v + d));
    const { data } = image;
    for (let i = 0; i < data.length; i += 4) for (let c = 0; c < 3; c++) data[i + c] = tables[c][data[i + c]];
    context.putImageData(image, 0, 0);
    context.globalCompositeOperation = 'destination-in';
    context.drawImage(patch, 0, 0, width, height);
    context.globalCompositeOperation = 'destination-over';
    context.drawImage(old, 0, 0);
    const joined = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.95));
    canvas.width = canvas.height = 0;
    return joined ?? after;
  } finally {
    old.close();
    made.close();
  }
}
