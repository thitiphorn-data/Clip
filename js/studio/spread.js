// A finger paints in a hurry and hardly ever covers a thing right up to its edge. Whatever stays
// uncovered, an AI takes for something that belongs there: it leaves the hem of the old trousers
// around the shoe. So the paint runs on by itself to where the thing ends.

import { areas } from './faces.js';
import { blur } from './puppet.js';

const REACH = 0.08; // how far the paint may run, as a share of the picture's long side

/** Steps from every point to the nearest painted one, up to `most`. Further away it is `most + 1`. */
function stepsFrom(paint, w, h, most) {
  const steps = new Uint16Array(w * h).fill(most + 1);
  let edge = [];
  paint.forEach((on, i) => { if (on) { steps[i] = 0; edge.push(i); } });
  for (let step = 1; step <= most && edge.length; step++) {
    const next = [];
    for (const i of edge) {
      const x = i % w;
      for (const j of [x ? i - 1 : -1, x < w - 1 ? i + 1 : -1, i - w, i + w]) {
        if (j < 0 || j >= steps.length || steps[j] <= step) continue;
        steps[j] = step;
        next.push(j);
      }
    }
    edge = next;
  }
  return steps;
}

/**
 * Finds the rest of a thing that was painted over: next to the paint, and of a colour that is
 * common under the paint but rare a bit further away. What is behind the thing goes on there.
 * @param {Uint8ClampedArray} rgba the picture without paint
 * @param {ArrayLike<number>} paint of the same size, not 0 where the finger was
 * @returns {number[]} points that need paint as well
 */
export function findRest(rgba, paint, w, h) {
  const reach = Math.round(REACH * Math.max(w, h));
  const steps = stepsFrom(paint, w, h, 2 * reach);
  const [LIGHT, TINT] = [7, 37]; // number of steps for brightness, and for each of the two tints
  const shade = (i) => {
    const [r, g, b] = [rgba[i * 4], rgba[i * 4 + 1], rgba[i * 4 + 2]];
    const light = 0.299 * r + 0.587 * g + 0.114 * b;
    return [Math.floor(light / 40), Math.floor((b - light + 256) / 14), Math.floor((r - light + 256) / 14)];
  };
  const under = new Float32Array(LIGHT * TINT * TINT);
  const beyond = new Float32Array(under.length);
  const total = [0, 0];
  for (let i = 0; i < steps.length; i++) {
    const which = steps[i] === 0 ? 0 : steps[i] > reach && steps[i] <= 2 * reach ? 1 : -1;
    if (which < 0) continue;
    const [l, u, v] = shade(i);
    [under, beyond][which][(l * TINT + u) * TINT + v] += 1;
    total[which] += 1;
  }
  if (!total[0] || !total[1]) return [];

  const share = (counts, sum, [l, u, v]) => {
    let found = 0;
    for (let a = Math.max(0, l - 1); a <= Math.min(LIGHT - 1, l + 1); a++) {
      for (let b = Math.max(0, u - 1); b <= Math.min(TINT - 1, u + 1); b++) {
        for (let c = Math.max(0, v - 1); c <= Math.min(TINT - 1, v + 1); c++) found += counts[(a * TINT + b) * TINT + c];
      }
    }
    return found / sum;
  };
  const belongs = (i) => {
    const colour = shade(i);
    const here = share(under, total[0], colour);
    return here > 0.05 && share(beyond, total[1], colour) < 0.3 * here;
  };

  const covered = Float32Array.from(paint, (v) => (v ? 1 : 0));
  let edge = [];
  for (let i = 0; i < steps.length; i++) if (steps[i] === 0) edge.push(i);
  while (edge.length) {
    const next = [];
    for (const i of edge) {
      const x = i % w;
      for (const j of [x ? i - 1 : -1, x < w - 1 ? i + 1 : -1, i - w, i + w]) {
        if (j < 0 || j >= steps.length || covered[j] || steps[j] > reach || !belongs(j)) continue;
        covered[j] = 1;
        next.push(j);
      }
    }
    edge = next;
  }
  // Without points that stick out, without pinholes, and without a seam along the edge of the paint.
  const smooth = blur(covered, w, h, 1.7);
  const rest = areas(w, h, (i) => steps[i] > 0 && smooth[i] > 0.45)
    .filter((area) => area.some((i) => steps[i] > 2))
    .flat()
    .filter((i) => steps[i] > 1 || [1, -1, w, -w].some((d) => steps[i + d] === 2 && smooth[i + d] > 0.45));
  // Small gaps with paint all around them.
  const done = new Set(rest);
  const gaps = areas(w, h, (i) => !paint[i] && !done.has(i)).filter((area) => area.length < 40);
  return [...rest, ...gaps.flat()];
}
