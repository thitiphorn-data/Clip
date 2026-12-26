// Finds how every part of the picture moves from one frame to the next, so that a frame in between
// can be drawn by moving things half way instead of showing two pictures on top of each other.
//
// Coarse to fine: large movements are found on a tiny version of the picture first. On every size,
// brightness and edges must match between the frames while neighbouring points should move alike,
// except where one thing passes in front of another. (After Brox et al., 2004.)
//
// Plain maths on typed arrays: runs the same in a browser and in Node.

const SMOOTH = 60; // how strongly neighbours stick together
const EDGES = 6; // weight of edges against plain brightness
const WARPS = 3; // once is enough on the full picture, the slowest one
const ROUNDS = 2;
const SWEEPS = 5;
const SOFT = 1e-3 ** 2;

function makeLevel(width, height) {
  const field = () => new Float32Array(width * height);
  return {
    width, height, a: field(), b: field(), u: field(), v: field(), du: field(), dv: field(),
    moved: field(), ix: field(), iy: field(), it: field(), ixx: field(), ixy: field(), iyy: field(), ixt: field(), iyt: field(),
    a11: field(), a12: field(), a22: field(), b1: field(), b2: field(), stick: field(), scratch: field(),
  };
}

function shrink(from, width, height, to, w, h) {
  for (let y = 0; y < h; y++) {
    const y0 = Math.min(height - 1, 2 * y) * width;
    const y1 = Math.min(height - 1, 2 * y + 1) * width;
    for (let x = 0; x < w; x++) {
      const x0 = Math.min(width - 1, 2 * x);
      const x1 = Math.min(width - 1, 2 * x + 1);
      to[y * w + x] = 0.25 * (from[y0 + x0] + from[y0 + x1] + from[y1 + x0] + from[y1 + x1]);
    }
  }
}

/** Reads `from` at a fractional place, staying inside the picture. */
function lookUp(from, width, height, x, y) {
  const cx = x < 0 ? 0 : x > width - 1.001 ? width - 1.001 : x;
  const cy = y < 0 ? 0 : y > height - 1.001 ? height - 1.001 : y;
  const x0 = cx | 0;
  const y0 = cy | 0;
  const fx = cx - x0;
  const fy = cy - y0;
  const i = y0 * width + x0;
  return (from[i] * (1 - fx) + from[i + 1] * fx) * (1 - fy) + (from[i + width] * (1 - fx) + from[i + width + 1] * fx) * fy;
}

function enlarge(from, width, height, to, w, h, factor) {
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      to[y * w + x] = factor * lookUp(from, width, height, ((x + 0.5) * width) / w - 0.5, ((y + 0.5) * height) / h - 0.5);
    }
  }
}

function slopes(from, width, height, dx, dy) {
  for (let y = 0; y < height; y++) {
    const up = y > 0 ? -width : 0;
    const down = y < height - 1 ? width : 0;
    for (let x = 0; x < width; x++) {
      const i = y * width + x;
      dx[i] = 0.5 * (from[x < width - 1 ? i + 1 : i] - from[x > 0 ? i - 1 : i]);
      dy[i] = 0.5 * (from[i + down] - from[i + up]);
    }
  }
}

const nine = new Float32Array(9);
/** Replaces lone wrong answers by the middle one of their neighbourhood. */
function calm(field, width, height, scratch) {
  scratch.set(field);
  for (let y = 1; y < height - 1; y++) {
    for (let x = 1; x < width - 1; x++) {
      const i = y * width + x;
      let n = 0;
      for (let dy = -width; dy <= width; dy += width) {
        for (let dx = -1; dx <= 1; dx++) {
          const value = scratch[i + dy + dx];
          let at = n++;
          while (at > 0 && nine[at - 1] > value) { nine[at] = nine[at - 1]; at -= 1; }
          nine[at] = value;
        }
      }
      field[i] = nine[4];
    }
  }
}

function refine(level, warps) {
  const {
    width, height, a, b, u, v, du, dv, moved, ix, iy, it, ixx, ixy, iyy, ixt, iyt, a11, a12, a22, b1, b2, stick, scratch,
  } = level;
  const size = width * height;
  for (let warp = 0; warp < warps; warp++) {
    for (let y = 0, i = 0; y < height; y++) for (let x = 0; x < width; x++, i++) moved[i] = lookUp(b, width, height, x + u[i], y + v[i]);
    for (let i = 0; i < size; i++) { it[i] = moved[i] - a[i]; scratch[i] = 0.5 * (moved[i] + a[i]); }
    slopes(scratch, width, height, ix, iy);
    slopes(ix, width, height, ixx, ixy);
    slopes(iy, width, height, stick, iyy);
    slopes(it, width, height, ixt, iyt);
    du.fill(0);
    dv.fill(0);

    for (let round = 0; round < ROUNDS; round++) {
      for (let y = 0, i = 0; y < height; y++) {
        for (let x = 0; x < width; x++, i++) {
          // Points that cannot be matched, because they are hidden in one frame, count for less.
          const r = it[i] + ix[i] * du[i] + iy[i] * dv[i];
          const rx = ixt[i] + ixx[i] * du[i] + ixy[i] * dv[i];
          const ry = iyt[i] + ixy[i] * du[i] + iyy[i] * dv[i];
          const trust = 1 / Math.sqrt(r * r + SOFT);
          const trustEdges = EDGES / Math.sqrt(rx * rx + ry * ry + SOFT);
          a11[i] = trust * ix[i] * ix[i] + trustEdges * (ixx[i] * ixx[i] + ixy[i] * ixy[i]);
          a12[i] = trust * ix[i] * iy[i] + trustEdges * (ixx[i] * ixy[i] + ixy[i] * iyy[i]);
          a22[i] = trust * iy[i] * iy[i] + trustEdges * (ixy[i] * ixy[i] + iyy[i] * iyy[i]);
          b1[i] = -trust * ix[i] * it[i] - trustEdges * (ixx[i] * ixt[i] + ixy[i] * iyt[i]);
          b2[i] = -trust * iy[i] * it[i] - trustEdges * (ixy[i] * ixt[i] + iyy[i] * iyt[i]);
          const right = x < width - 1 ? i + 1 : i;
          const below = y < height - 1 ? i + width : i;
          const uHere = u[i] + du[i];
          const vHere = v[i] + dv[i];
          const ux = u[right] + du[right] - uHere;
          const uy = u[below] + du[below] - uHere;
          const vx = v[right] + dv[right] - vHere;
          const vy = v[below] + dv[below] - vHere;
          stick[i] = (SMOOTH / 255) / Math.sqrt(ux * ux + uy * uy + vx * vx + vy * vy + SOFT);
        }
      }
      for (let sweep = 0; sweep < SWEEPS; sweep++) {
        for (let y = 0, i = 0; y < height; y++) {
          for (let x = 0; x < width; x++, i++) {
            const l = x > 0 ? stick[i - 1] : 0;
            const t = y > 0 ? stick[i - width] : 0;
            const r = x < width - 1 ? stick[i] : 0;
            const d = y < height - 1 ? stick[i] : 0;
            const sum = l + t + r + d;
            const uHere = u[i];
            const vHere = v[i];
            let su = -sum * uHere;
            let sv = -sum * vHere;
            if (l) { su += l * (u[i - 1] + du[i - 1]); sv += l * (v[i - 1] + dv[i - 1]); }
            if (t) { su += t * (u[i - width] + du[i - width]); sv += t * (v[i - width] + dv[i - width]); }
            if (r) { su += r * (u[i + 1] + du[i + 1]); sv += r * (v[i + 1] + dv[i + 1]); }
            if (d) { su += d * (u[i + width] + du[i + width]); sv += d * (v[i + width] + dv[i + width]); }
            const nu = (b1[i] + su - a12[i] * dv[i]) / (a11[i] + sum + 1e-9);
            du[i] += 1.85 * (nu - du[i]);
            const nv = (b2[i] + sv - a12[i] * du[i]) / (a22[i] + sum + 1e-9);
            dv[i] += 1.85 * (nv - dv[i]);
          }
        }
      }
    }
    for (let i = 0; i < size; i++) { u[i] += du[i]; v[i] += dv[i]; }
    calm(u, width, height, scratch);
    calm(v, width, height, scratch);
  }
}

/**
 * Keeps the working memory between frames. Pictures are brightness 0..1, row by row.
 * @returns {{between: (a: Float32Array, b: Float32Array) => Float32Array | null}}
 */
export function createFlow(width, height) {
  const levels = [makeLevel(width, height)];
  for (;;) {
    const { width: w, height: h } = levels.at(-1);
    if (Math.min(w, h) < 24) break;
    levels.push(makeLevel(Math.ceil(w / 2), Math.ceil(h / 2)));
  }
  const find = (a, b, u, v) => {
    levels[0].a.set(a);
    levels[0].b.set(b);
    for (let i = 1; i < levels.length; i++) {
      const [big, small] = [levels[i - 1], levels[i]];
      shrink(big.a, big.width, big.height, small.a, small.width, small.height);
      shrink(big.b, big.width, big.height, small.b, small.width, small.height);
    }
    for (let i = levels.length - 1; i >= 0; i--) {
      const level = levels[i];
      const coarser = levels[i + 1];
      if (coarser) {
        enlarge(coarser.u, coarser.width, coarser.height, level.u, level.width, level.height, level.width / coarser.width);
        enlarge(coarser.v, coarser.width, coarser.height, level.v, level.width, level.height, level.height / coarser.height);
      } else {
        level.u.fill(0);
        level.v.fill(0);
      }
      refine(level, i ? WARPS : 1);
    }
    u.set(levels[0].u);
    v.set(levels[0].v);
  };

  const size = width * height;
  const [u, v, backU, backV] = [0, 1, 2, 3].map(() => new Float32Array(size));
  return {
    /**
     * The way each point of the frame half way travels from `a` to `b`: pairs of (right, down) as
     * shares of the picture's width and height. Null when following it would not look better than
     * a plain blend, as after a cut.
     */
    between(a, b) {
      find(a, b, u, v);
      find(b, a, backU, backV);
      const way = new Float32Array(size * 2);
      let plain = 0;
      let followed = 0;
      for (let y = 0, i = 0; y < height; y++) {
        for (let x = 0; x < width; x++, i++) {
          const goX = (u[i] - backU[i]) / 2;
          const goY = (v[i] - backV[i]) / 2;
          way[2 * i] = goX / width;
          way[2 * i + 1] = goY / height;
          plain += Math.abs(a[i] - b[i]);
          followed += Math.abs(
            lookUp(a, width, height, x - goX / 2, y - goY / 2) - lookUp(b, width, height, x + goX / 2, y + goY / 2),
          );
        }
      }
      return followed < plain * 0.95 ? way : null;
    },
  };
}
