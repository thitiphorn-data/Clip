// Makes a still photo move without any AI service: the person sways, turns a little or steps
// toward the mirror while the room behind them stays put. Runs on the phone's own graphics chip.
//
// The person and the room are two layers. The room is the photo with the person painted out
// (only a thin strip next to the body is ever revealed), and the person is the photo bent along
// a smooth curve and cut out along the edges seen in the photo, so lines on the wall stay whole.

const VERTEX = `
attribute vec2 corner;
varying vec2 uv;
void main() {
  uv = vec2(corner.x * .5 + .5, .5 - corner.y * .5);
  gl_Position = vec4(corner, 0., 1.);
}`;

// Distances are measured with the picture height as 1.
const FRAGMENT = `
precision highp float;
varying vec2 uv;
uniform sampler2D photo;
uniform sampler2D room;
uniform sampler2D body;      // r: cut-out edge, g: rounded depth
uniform float aspect;
uniform float headY;
uniform float baseY;
uniform float axisX;
uniform vec4 move;           // lean, hip, turn, close
uniform float breath;
uniform vec4 cam;            // x, y, roll, zoom

vec2 pushed(vec2 s) {
  float up = clamp((baseY - s.y) / (baseY - headY), 0., 1.15);
  vec2 d = (s - vec2(axisX, .46)) * move.w;
  d.x += move.x * up * up;
  d.x += move.y * exp(-pow((up - .38) / .27, 2.));
  d.x += move.z * texture2D(body, vec2(s.x / aspect, s.y)).g;
  d.y -= breath * exp(-pow((up - .66) / .2, 2.));
  return d;
}

void main() {
  vec2 mid = vec2(aspect * .5, .5);
  float c = cos(cam.z), n = sin(cam.z);
  vec2 q = mat2(c, -n, n, c) * (vec2(uv.x * aspect, uv.y) - mid) / cam.w + mid + cam.xy;
  vec2 s = q;
  for (int i = 0; i < 6; i++) s = q - pushed(s);
  vec2 from = vec2(s.x / aspect, s.y);
  float cut = texture2D(body, from).r;
  vec3 wall = texture2D(room, vec2(q.x / aspect, q.y)).rgb;
  gl_FragColor = vec4(mix(wall, texture2D(photo, from).rgb, cut), 1.);
}`;

const GRID_W = 144;
const GRID_H = 256;
const FINE = 2; // the cut-out is this much finer than the grid

let segmenterPromise;

/** Loads the on-device person finder once. About 14 MB the first time, then cached by the browser. */
function loadSegmenter() {
  segmenterPromise ??= (async () => {
    const { FilesetResolver, ImageSegmenter } = await import('../../vendor/mediapipe/vision_bundle.mjs');
    const root = new URL('../../vendor/mediapipe/', import.meta.url);
    const files = await FilesetResolver.forVisionTasks(root.href.replace(/\/$/, ''));
    return ImageSegmenter.createFromOptions(files, {
      baseOptions: { modelAssetPath: new URL('selfie_segmenter.tflite', root).href, delegate: 'CPU' },
      runningMode: 'IMAGE',
      outputConfidenceMasks: true,
      outputCategoryMask: false,
    });
  })().catch((error) => {
    segmenterPromise = undefined;
    throw error;
  });
  return segmenterPromise;
}

/** Person mask on a small grid, values 0..1, or null when nobody can be found. */
export async function findPerson(image) {
  try {
    const segmenter = await loadSegmenter();
    const small = document.createElement('canvas');
    small.width = GRID_W * 2;
    small.height = GRID_H * 2;
    small.getContext('2d').drawImage(image, 0, 0, small.width, small.height);
    const result = segmenter.segment(small);
    const mask = result.confidenceMasks[result.confidenceMasks.length - 1];
    // Drop the unsure parts, usually furniture right behind the person.
    const grid = resample(mask.getAsFloat32Array(), mask.width, mask.height, GRID_W, GRID_H)
      .map((v) => ramp(0.5, 0.85, v));
    result.close?.();
    const covered = grid.reduce((n, v) => n + (v > 0.5 ? 1 : 0), 0) / grid.length;
    return covered > 0.04 && covered < 0.92 ? grid : null;
  } catch (error) {
    console.warn('Person finder unavailable.', error);
    return null;
  }
}

function resample(src, sw, sh, dw, dh) {
  const out = new Float32Array(dw * dh);
  for (let y = 0; y < dh; y++) {
    const fy = Math.min(sh - 1.001, Math.max(0, ((y + 0.5) * sh) / dh - 0.5));
    const y0 = fy | 0;
    const ty = fy - y0;
    for (let x = 0; x < dw; x++) {
      const fx = Math.min(sw - 1.001, Math.max(0, ((x + 0.5) * sw) / dw - 0.5));
      const x0 = fx | 0;
      const tx = fx - x0;
      const a = src[y0 * sw + x0] * (1 - tx) + src[y0 * sw + x0 + 1] * tx;
      const b = src[(y0 + 1) * sw + x0] * (1 - tx) + src[(y0 + 1) * sw + x0 + 1] * tx;
      out[y * dw + x] = a * (1 - ty) + b * ty;
    }
  }
  return out;
}

/** Three box passes, close to a Gaussian. Edges repeat, so a body cropped by the frame stays solid. */
export function blur(src, w, h, radius) {
  let a = Float32Array.from(src);
  let b = new Float32Array(a.length);
  const r = Math.max(1, Math.round(radius / 1.7));
  const size = r * 2 + 1;
  for (let pass = 0; pass < 3; pass++) {
    for (let y = 0; y < h; y++) {
      const row = y * w;
      let sum = 0;
      for (let i = -r; i <= r; i++) sum += a[row + Math.min(w - 1, Math.max(0, i))];
      for (let x = 0; x < w; x++) {
        b[row + x] = sum / size;
        sum += a[row + Math.min(w - 1, x + r + 1)] - a[row + Math.max(0, x - r)];
      }
    }
    [a, b] = [b, a];
    for (let x = 0; x < w; x++) {
      let sum = 0;
      for (let i = -r; i <= r; i++) sum += a[Math.min(h - 1, Math.max(0, i)) * w + x];
      for (let y = 0; y < h; y++) {
        b[y * w + x] = sum / size;
        sum += a[Math.min(h - 1, y + r + 1) * w + x] - a[Math.max(0, y - r) * w + x];
      }
    }
    [a, b] = [b, a];
  }
  return a;
}

const ramp = (lo, hi, v) => {
  const t = Math.min(1, Math.max(0, (v - lo) / (hi - lo)));
  return t * t * (3 - 2 * t);
};

/**
 * Moves the edge of a rough mask onto the edges seen in the photo: around every point, the mask is
 * redrawn as the mix of colours that explains it best. (Guided filter, He et al., 2010.)
 * @param {Float32Array} rough mask, 0..1
 * @param {Uint8ClampedArray} rgba photo of the same size
 */
export function followEdges(rough, rgba, w, h, radius = 9, calm = 4e-4) {
  const n = w * h;
  const plane = (value) => Float32Array.from({ length: n }, (_, i) => value(i));
  const near = (value) => blur(plane(value), w, h, radius);
  const [r, g, b] = [0, 1, 2].map((c) => plane((i) => rgba[i * 4 + c] / 255));
  const [mr, mg, mb, mp] = [r, g, b, rough].map((p) => blur(p, w, h, radius));
  const [rp, gp, bp] = [r, g, b].map((p) => near((i) => p[i] * rough[i]));
  const [rr, rg, rb, gg, gb, bb] = [[r, r], [r, g], [r, b], [g, g], [g, b], [b, b]].map(([p, q]) => near((i) => p[i] * q[i]));
  const [ar, ag, ab, rest] = [0, 1, 2, 3].map(() => new Float32Array(n));
  for (let i = 0; i < n; i++) {
    // How colours vary together here, and how the mask varies with each of them.
    const s0 = rr[i] - mr[i] * mr[i] + calm;
    const s1 = rg[i] - mr[i] * mg[i];
    const s2 = rb[i] - mr[i] * mb[i];
    const s3 = gg[i] - mg[i] * mg[i] + calm;
    const s4 = gb[i] - mg[i] * mb[i];
    const s5 = bb[i] - mb[i] * mb[i] + calm;
    const c0 = rp[i] - mr[i] * mp[i];
    const c1 = gp[i] - mg[i] * mp[i];
    const c2 = bp[i] - mb[i] * mp[i];
    const i0 = s3 * s5 - s4 * s4;
    const i1 = s2 * s4 - s1 * s5;
    const i2 = s1 * s4 - s2 * s3;
    const i3 = s0 * s5 - s2 * s2;
    const i4 = s1 * s2 - s0 * s4;
    const i5 = s0 * s3 - s1 * s1;
    const size = s0 * i0 + s1 * i1 + s2 * i2;
    ar[i] = (i0 * c0 + i1 * c1 + i2 * c2) / size;
    ag[i] = (i1 * c0 + i3 * c1 + i4 * c2) / size;
    ab[i] = (i2 * c0 + i4 * c1 + i5 * c2) / size;
    rest[i] = mp[i] - ar[i] * mr[i] - ag[i] * mg[i] - ab[i] * mb[i];
  }
  const [kr, kg, kb, k] = [ar, ag, ab, rest].map((p) => blur(p, w, h, radius));
  return plane((i) => ramp(0.2, 0.8, kr[i] * r[i] + kg[i] * g[i] + kb[i] * b[i] + k[i]));
}

/** Highest (or, upside down, lowest) value within one step of each point. */
function widen(src, w, h, sign) {
  const row = new Float32Array(src.length);
  const out = new Float32Array(src.length);
  const top = (a, b, c) => sign * Math.max(sign * a, sign * b, sign * c);
  for (let y = 0, i = 0; y < h; y++) {
    for (let x = 0; x < w; x++, i++) row[i] = top(src[x ? i - 1 : i], src[i], src[x < w - 1 ? i + 1 : i]);
  }
  for (let y = 0, i = 0; y < h; y++) {
    for (let x = 0; x < w; x++, i++) out[i] = top(row[y ? i - w : i], row[i], row[y < h - 1 ? i + w : i]);
  }
  return out;
}

/**
 * Loose hair next to the body that the outline missed. Left on the wall, it would stay behind when
 * the person moves. Thin lines that run on into the room, such as cupboard joints, are not hair.
 */
export function looseHair(rgba, outline, w, h, reach = 16) {
  const n = w * h;
  const light = Float32Array.from({ length: n }, (_, i) => (0.299 * rgba[i * 4] + 0.587 * rgba[i * 4 + 1] + 0.114 * rgba[i * 4 + 2]) / 255);
  const noDark = widen(widen(light, w, h, 1), w, h, -1);
  const noBright = widen(widen(light, w, h, -1), w, h, 1);
  const beside = blur(outline, w, h, reach);
  const thin = Float32Array.from({ length: n }, (_, i) => (
    outline[i] < 0.3 && Math.max(noDark[i] - light[i], light[i] - noBright[i]) > 0.022 ? 1 : 0));
  const crowd = blur(thin, w, h, 5); // shelves full of small things are left alone
  const seen = new Uint8Array(n);
  const hair = new Float32Array(n);
  for (let start = 0; start < n; start++) {
    if (!thin[start] || seen[start] || beside[start] < 0.01) continue;
    const line = [start];
    seen[start] = 1;
    let leaves = false;
    let crowded = 0;
    for (let k = 0; k < line.length; k++) {
      const i = line[k];
      const x = i % w;
      if (beside[i] < 0.01) leaves = true;
      crowded += crowd[i];
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const j = i + dy * w + dx;
          if (j < 0 || j >= n || x + dx < 0 || x + dx >= w || seen[j] || !thin[j]) continue;
          seen[j] = 1;
          line.push(j);
        }
      }
    }
    if (!leaves && crowded / line.length < 0.3) for (const i of line) hair[i] = 1;
  }
  return widen(hair, w, h, 1);
}

/** The person's outline on a finer grid, and the loose hair around it. */
function cutOut(photo, grid) {
  const w = GRID_W * FINE;
  const h = GRID_H * FINE;
  const small = document.createElement('canvas');
  small.width = w;
  small.height = h;
  const context = small.getContext('2d', { willReadFrequently: true });
  context.imageSmoothingQuality = 'high';
  context.drawImage(photo, 0, 0, w, h);
  const { data } = context.getImageData(0, 0, w, h);
  const outline = followEdges(resample(grid, GRID_W, GRID_H, w, h), data, w, h);
  return { outline, hair: looseHair(data, outline, w, h) };
}

/** Cut-out and depth maps for the shader, plus where the head, the body axis and the feet are. */
export function measureBody(grid, outline, w = GRID_W, h = GRID_H) {
  const fineW = w * FINE;
  const fineH = h * FINE;
  const near = blur(outline, fineW, fineH, 1.7);
  const inner = resample(blur(grid, w, h, h * 0.045), w, h, fineW, fineH);
  const pixels = new Uint8Array(fineW * fineH * 4);
  for (let i = 0; i < near.length; i++) {
    pixels[i * 4] = Math.round(255 * ramp(0.2, 0.6, near[i]));
    pixels[i * 4 + 1] = Math.round(255 * ramp(0.25, 1.05, inner[i]));
    pixels[i * 4 + 3] = 255;
  }

  let head = -1;
  let foot = h - 1;
  let sumX = 0;
  let n = 0;
  const widths = [];
  for (let y = 0; y < h; y++) {
    let count = 0;
    for (let x = 0; x < w; x++) {
      if (grid[y * w + x] > 0.5) {
        count++;
        if (y < h * 0.75) { sumX += x; n++; }
      }
    }
    if (count >= w * 0.03) {
      if (head < 0) head = y;
      foot = y;
      widths.push(count);
    }
  }
  widths.sort((a, b) => a - b);
  const girth = (widths[widths.length >> 1] ?? w * 0.42) / h;
  const footY = foot / h;
  return {
    pixels,
    width: fineW,
    height: fineH,
    headY: head < 0 ? 0.2 : head / h,
    // Legs that leave the frame keep going below it.
    baseY: footY > 0.96 ? 1.12 : footY,
    centreX: n ? sumX / n / w : 0.5,
    // How large the person is compared with the head-to-thigh framing of the reference clips.
    size: Math.min(1.1, Math.max(0.45, girth / 0.236)),
  };
}

/** The photo with the person painted out, using the colours right next to them. */
function emptyRoom(photo, width, height, { outline, hair }) {
  const w = GRID_W * FINE;
  const h = GRID_H * FINE;
  const small = document.createElement('canvas');
  small.width = w;
  small.height = h;
  const ctx = small.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(photo, 0, 0, w, h);
  const image = ctx.getImageData(0, 0, w, h);
  const known = Float32Array.from(blur(outline, w, h, 3), (v, i) => (1 - ramp(0.03, 0.2, v)) * (1 - hair[i]));
  const colours = [0, 1, 2].map((c) => Float32Array.from(known, (k, i) => k * image.data[i * 4 + c]));
  const filled = colours.map((plane) => Float32Array.from(plane));
  const done = Float32Array.from(known);

  // Reach further and further out until every hidden point has borrowed a colour.
  for (const radius of [3, 6, 12, 24, 48, 96, 192]) {
    const amount = blur(known, w, h, radius);
    const nearby = colours.map((plane) => blur(plane, w, h, radius));
    for (let i = 0; i < done.length; i++) {
      const take = (1 - done[i]) * ramp(0.02, 0.2, amount[i]);
      if (take <= 0) continue;
      for (let c = 0; c < 3; c++) filled[c][i] += (take * nearby[c][i]) / amount[i];
      done[i] += take;
    }
  }
  for (let i = 0; i < done.length; i++) {
    if (done[i] > 0.01) for (let c = 0; c < 3; c++) image.data[i * 4 + c] = filled[c][i] / done[i];
    image.data[i * 4 + 3] = Math.round(255 * (1 - known[i]));
  }
  ctx.putImageData(image, 0, 0);

  const room = document.createElement('canvas');
  room.width = width;
  room.height = height;
  const full = room.getContext('2d');
  full.drawImage(photo, 0, 0, width, height);
  full.imageSmoothingQuality = 'high';
  full.drawImage(small, 0, 0, width, height);
  return room;
}

/**
 * @param {HTMLCanvasElement} photo picture already cropped to the clip's shape
 * @returns {Promise<{canvas: HTMLCanvasElement, found: boolean, draw: Function, dispose: Function} | null>}
 *          null when the browser has no WebGL
 */
export async function createPuppet(photo) {
  const { width, height } = photo;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const gl = canvas.getContext('webgl', { preserveDrawingBuffer: true, antialias: false, alpha: false });
  if (!gl) return null;

  const grid = await findPerson(photo);
  const cut = grid ? cutOut(photo, grid) : { outline: new Float32Array(GRID_W * GRID_H * FINE * FINE) };
  const body = measureBody(grid ?? new Float32Array(GRID_W * GRID_H), cut.outline);

  const program = gl.createProgram();
  for (const [type, code] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, FRAGMENT]]) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, code);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader));
    gl.attachShader(program, shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program));
  gl.useProgram(program);

  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
  const corner = gl.getAttribLocation(program, 'corner');
  gl.enableVertexAttribArray(corner);
  gl.vertexAttribPointer(corner, 2, gl.FLOAT, false, 0, 0);

  const texture = (unit, upload) => {
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
    for (const [key, value] of [
      [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE],
      [gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR],
    ]) gl.texParameteri(gl.TEXTURE_2D, key, value);
    upload();
  };
  const picture = (source) => () => gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
  texture(0, picture(photo));
  texture(1, picture(grid ? emptyRoom(photo, width, height, cut) : photo));
  texture(2, () => gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, body.width, body.height, 0, gl.RGBA, gl.UNSIGNED_BYTE, body.pixels));

  const at = (name) => gl.getUniformLocation(program, name);
  const aspect = width / height;
  gl.uniform1i(at('photo'), 0);
  gl.uniform1i(at('room'), 1);
  gl.uniform1i(at('body'), 2);
  gl.uniform1f(at('aspect'), aspect);
  gl.uniform1f(at('headY'), body.headY);
  gl.uniform1f(at('baseY'), body.baseY);
  gl.uniform1f(at('axisX'), body.centreX * aspect);
  const move = at('move');
  const breath = at('breath');
  const cam = at('cam');
  gl.viewport(0, 0, width, height);

  return {
    canvas,
    found: Boolean(grid),
    draw(pose) {
      const k = grid ? body.size : 0;
      gl.uniform4f(move, pose.lean * k, pose.hip * k, pose.turn * k, pose.close * k);
      gl.uniform1f(breath, pose.breath * k);
      // With nobody to move, a slow push of the camera keeps the clip alive.
      gl.uniform4f(cam, pose.camX, pose.camY, pose.camRoll, pose.zoom + (grid ? 0 : 0.06 * pose.push));
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    },
    dispose() {
      gl.getExtension('WEBGL_lose_context')?.loseContext();
    },
  };
}
