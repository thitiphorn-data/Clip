// Pure timing maths for the clip. No browser APIs here, so it can be unit-tested in Node.

/**
 * Which source frame to show at each output frame when a video is played forward and then
 * backward. That is how the reference clips are built: a 5 second take becomes a 10 second loop
 * whose last frame flows into the first.
 *
 * Playback slows down shortly before the far end, so the change of direction reads as the model
 * settling rather than as a bounce. Positions are fractional; the renderer blends neighbours.
 *
 * @param {number} count   number of source frames
 * @param {number} fps     source frames per second
 * @param {{out?: number, turn?: number, floor?: number, from?: number, to?: number, pace?: number}} [opts]
 *        out   = output frames per second, the source's own when left out
 *        turn  = seconds of source footage that get slowed down before the far end
 *        floor = slowest playback speed, right at the far end
 *        from, to = first and last source frame to use; a take that starts in the middle of a
 *                movement also gets a soft change of direction there
 *        pace  = playback speed in between, 1 = as filmed
 * @returns {number[]} source positions, one per output frame
 */
export function loopPositions(count, fps, { out = fps, turn = 0.4, floor = 0.22, from = 0, to = count - 1, pace = 1 } = {}) {
  if (to - from < 1) return [from];
  const last = to;
  const ease = (seconds) => (turn > 0 && seconds < turn ? floor + (1 - floor) * Math.sqrt(seconds / turn) : 1);
  const forward = [];
  let pos = from;
  while (pos < last) {
    forward.push(pos);
    const speed = Math.min(ease((last - pos) / fps), from > 0 ? ease((pos - from) / fps) : 1);
    pos += pace * speed * (fps / out);
  }
  forward.push(last);
  const back = forward.slice(1, -1).reverse();
  return forward.concat(back);
}

/** Straight playback. */
export function oncePositions(count, fps = 1, { out = fps } = {}) {
  const last = Math.max(0, count - 1);
  return Array.from({ length: Math.floor((last * out) / fps + 1e-6) + 1 }, (_, i) => Math.min(last, (i * fps) / out));
}

/** Smooth start and stop, the way a person moves a limb. */
export function settle(x) {
  const t = Math.min(1, Math.max(0, x));
  return t * t * t * (t * (6 * t - 15) + 10);
}

/**
 * Value of a looping track of [time, value] keys at phase 0..1.
 * The first key must be at 0; the track returns to that value at 1.
 */
export function track(keys, phase) {
  const p = ((phase % 1) + 1) % 1;
  for (let i = 0; i < keys.length; i++) {
    const [t0, v0] = keys[i];
    const [t1, v1] = i + 1 < keys.length ? keys[i + 1] : [1, keys[0][1]];
    if (p >= t0 && p <= t1) return t1 === t0 ? v1 : v0 + (v1 - v0) * settle((p - t0) / (t1 - t0));
  }
  return keys[0][1];
}

/** Hand tremor that repeats exactly once per loop, so the loop point stays invisible. */
export function tremor(phase, seconds, seed = 0) {
  const turn = Math.PI * 2 * phase;
  const base = Math.max(1, Math.round(seconds * 0.35));
  return (
    0.55 * Math.sin(turn * base + seed * 1.7) +
    0.3 * Math.sin(turn * (base * 2 + 1) + seed * 3.1 + 1) +
    0.15 * Math.sin(turn * (base * 4 + 1) + seed * 5.3 + 2)
  );
}

const CALM = {
  lean: [[0, 0], [0.12, -0.9], [0.24, -0.8], [0.4, 0.8], [0.55, 0.9], [0.7, -0.4], [0.82, -0.3], [0.95, 0]],
  hip: [[0, 0], [0.1, 0.9], [0.24, 0.7], [0.38, -0.9], [0.55, -0.7], [0.68, 0.5], [0.82, 0.3], [0.94, 0]],
  turn: [[0, 0], [0.16, -0.7], [0.28, -0.5], [0.46, 0.8], [0.58, 0.6], [0.76, -0.3], [0.92, 0]],
  close: [[0, 0]],
};

/** To one side and back to the other, changing every `step` of the loop, starting and ending in the middle. */
function beat(step, size) {
  const turns = Math.round(1 / step);
  return [[0, 0], ...Array.from({ length: turns }, (_, i) => [(i + 0.5) * step, i % 2 ? -size : size])];
}

/** Movements the browser can make on its own from a still photo. Amounts are fractions of the picture height. */
export const DEVICE_MOVES = {
  sway: { keys: CALM, amount: { lean: 0.017, hip: 0.0085, turn: 0.014, close: 0 } },
  closer: {
    keys: {
      ...CALM,
      close: [[0, 0], [0.2, 0.06], [0.4, 1], [0.56, 0.94], [0.76, 0.05], [0.9, 0]],
    },
    amount: { lean: 0.011, hip: 0.006, turn: 0.012, close: 0.13 },
  },
  turn: {
    keys: {
      ...CALM,
      turn: [[0, 0], [0.18, -1], [0.32, -0.9], [0.52, 1], [0.68, 0.9], [0.88, 0]],
    },
    amount: { lean: 0.012, hip: 0.0075, turn: 0.026, close: 0 },
  },
  twist: {
    keys: {
      ...CALM,
      turn: [[0, 0], [0.1, -1], [0.2, -0.85], [0.35, 1], [0.45, 0.85], [0.6, -1], [0.7, -0.85], [0.84, 0.9], [0.95, 0]],
    },
    amount: { lean: 0.009, hip: 0.007, turn: 0.024, close: 0 },
  },
  back: {
    keys: {
      ...CALM,
      close: [[0, 1], [0.14, 0.95], [0.36, 0.03], [0.62, 0], [0.84, 0.95]],
    },
    amount: { lean: 0.011, hip: 0.006, turn: 0.012, close: 0.13 },
  },
  dance: {
    keys: {
      ...CALM,
      lean: beat(0.1, -0.8),
      hip: beat(0.1, 1),
      turn: beat(0.2, 0.8),
    },
    amount: { lean: 0.016, hip: 0.015, turn: 0.016, close: 0 },
  },
};

/**
 * Body and hand-held-camera offsets for one output frame of the "moving photo" mode.
 * @param {number} [strength] 1 = as designed, less = calmer, more = livelier
 */
export function poseAt(move, phase, seconds, strength = 1) {
  const { keys, amount } = DEVICE_MOVES[move] ?? DEVICE_MOVES.sway;
  // Longer loops repeat the routine instead of stretching it into slow motion.
  const repeats = Math.max(1, Math.round(seconds / 10));
  const p = phase * repeats;
  const near = Math.min(1.3, strength) * track(keys.close, p); // any nearer and the head leaves the picture
  return {
    lean: strength * amount.lean * track(keys.lean, p),
    hip: strength * amount.hip * track(keys.hip, p),
    turn: strength * amount.turn * track(keys.turn, p),
    close: amount.close * near,
    breath: 0.0016 * Math.sin(Math.PI * 2 * phase * Math.max(1, Math.round(seconds / 3.6))),
    camX: 0.0014 * tremor(phase, seconds, 1),
    camY: 0.0012 * tremor(phase, seconds, 2),
    camRoll: 0.0016 * tremor(phase, seconds, 3),
    // The phone moves with the person, so the room grows a little too. The extra 2% hides the edges.
    zoom: 1.02 + 0.3 * amount.close * near,
    push: 0.5 - 0.5 * Math.cos(Math.PI * 2 * p),
  };
}
