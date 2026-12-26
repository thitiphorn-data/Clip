// The small people on the cards for poses, movements and hairstyles. They are drawn from joints, so
// a new card needs a line of numbers and no artwork.

const REST = {
  hips: 0, // how far the hips go sideways
  hem: 0, // how far the skirt swings
  turn: 1, // how wide the body looks: 1 from the front, less from the side
  size: 1, // nearer to the mirror or further away
  lean: 0, // how far the head goes sideways
  lift: 0, // on tiptoe
  elbow: [23, 45],
  hand: [22, 57],
  legs: [[32, 79, 31, 94], [40, 79, 41, 94]], // knee and foot, twice
};

const ON_WAIST = { elbow: [16, 45], hand: [28, 47], hips: 2 };
const IN_POCKET = { elbow: [19, 47], hand: [28, 57], hips: -1.5 };
const CROSSED = [[37, 79, 43, 93], [39, 79, 37, 94]];
const RAISED = { elbow: [19, 43], hand: [17, 28] };

const POSES = {
  straight: {},
  waist: ON_WAIST,
  cross: { legs: CROSSED, hips: 1 },
  side: { turn: 0.56, elbow: [31, 46], hand: [33, 58], legs: [[34, 79, 33, 94], [38, 79, 39, 94]] },
  back: { away: true },
  step: { legs: [[29, 78, 25, 95], [40, 79, 42, 92]], hips: 2 },
  pocket: IN_POCKET,
  hair: { elbow: [18, 44], hand: [25, 31] },
  lean: { wall: true, lean: -7, legs: [[35, 79, 38, 94], [42, 79, 46, 94]], elbow: [21, 46], hand: [25, 58] },
  sit: { seat: true, elbow: [23, 52], hand: [31, 63], legs: [[30, 73, 32, 94], [38, 73, 38, 94]] },
};

/** From one position to another. A chosen card goes there and back twice, then rests. */
const MOVES = {
  hem: [{}, { elbow: [19, 51], hand: [26, 62], hem: -3, hips: 1 }],
  skirt: [{ elbow: [16, 48], hand: [18, 61], hem: -8, hips: 2.5 }, { elbow: [21, 48], hand: [28, 61], hem: 8, hips: -2.5 }],
  turn: [{}, { turn: 0.56, elbow: [30, 46], hand: [31, 58] }],
  twist: [{ hips: -2, turn: 0.72, hem: -3 }, { hips: 2, turn: 1, hem: 3, elbow: [21, 45], hand: [19, 56] }],
  sway: [{ hips: -3.5, lean: 2, hem: -2 }, { hips: 3.5, lean: -2, hem: 2 }],
  closer: [{ size: 0.76 }, { size: 1.02 }],
  back: [{ size: 1.02 }, { size: 0.74 }],
  cross: [{}, { legs: CROSSED, hips: 1.5 }],
  waist: [{}, ON_WAIST],
  pocket: [{}, IN_POCKET],
  hair: [{}, { elbow: [17, 35], hand: [26, 21] }],
  sleeve: [{}, { elbow: [17, 41], hand: [7, 33] }],
  collar: [{}, { elbow: [20, 45], hand: [32, 34] }],
  fabric: [{ elbow: [17, 44], hand: [30, 45] }, { elbow: [18, 50], hand: [28, 60] }],
  tiptoe: [{}, { lift: 5 }],
  wave: [{ elbow: [19, 42], hand: [13, 27], sign: 'wave' }, { elbow: [19, 42], hand: [21, 26] }],
  heart: [{ ...RAISED, sign: 'heart', hips: -1 }, { ...RAISED, hips: 1.5 }],
  peace: [{ ...RAISED, sign: 'peace', hips: -1 }, { ...RAISED, hips: 1.5 }],
  show: [{ sign: 'bag' }, { elbow: [17, 46], hand: [23, 38] }],
  dance: [
    { hips: -4.5, lean: 3, hem: -4, elbow: [18, 42], hand: [12, 50], legs: [[29, 78, 31, 94], [38, 78, 41, 94]] },
    { hips: 4.5, lean: -3, hem: 4, elbow: [24, 44], hand: [30, 53], legs: [[34, 78, 31, 94], [43, 78, 41, 94]] },
  ],
};

const HAIR = {
  long: 'M36 6 C28 6 25.5 12 25.4 18 C25.2 25 23.6 30 22.6 36 L49.4 36 C48.4 30 46.8 25 46.6 18 C46.5 12 44 6 36 6 Z',
  dress: 'M29 30.5 Q36 35 43 30.5 L41.4 46 L48 66 L24 66 L30.6 46 Z',
};

/** Path data for each part of a body in one position. */
function shapes(position) {
  const p = { ...REST, ...position };
  const at = (x, y) => {
    const middle = Math.sin(Math.PI * Math.min(1, Math.max(0, (y - 24) / 70))); // most at the hips
    const high = Math.max(0, (66 - y) / 60);
    const down = p.seat && y < 74 ? 6 : 0;
    const left = x + p.hips * middle + p.lean * high + (y > 58 && y < 70 ? p.hem : 0);
    const top = y + down - (y < 90 ? p.lift : 0);
    return [36 + (left - 36) * p.size, 97 + (top - 97) * p.size];
  };
  const place = (path, wide = 1) => path.replace(/(-?[\d.]+) (-?[\d.]+)/g, (_, x, y) => (
    at(36 + (x - 36) * wide, Number(y)).map((v) => v.toFixed(1)).join(' ')));
  const line = (...points) => place(`M${points.map(([x, y]) => `${x} ${y}`).join(' L')}`);
  const wide = p.turn;
  const [[ax, ay, bx, by], [cx, cy, dx, dy]] = p.legs;
  const [hx, hy] = p.hand;
  const signs = {
    wave: `M${hx - 7} ${hy - 6} Q${hx - 9} ${hy - 1} ${hx - 6} ${hy + 3} M${hx + 6} ${hy - 7} Q${hx + 9} ${hy - 3} ${hx + 7} ${hy + 2}`,
    heart: `M${hx} ${hy - 5} C${hx - 7} ${hy - 11} ${hx - 3} ${hy - 16} ${hx} ${hy - 12} C${hx + 3} ${hy - 16} ${hx + 7} ${hy - 11} ${hx} ${hy - 5} Z`,
    peace: `M${hx} ${hy - 2} L${hx - 4} ${hy - 11} M${hx} ${hy - 2} L${hx + 3} ${hy - 12}`,
    bag: `M${hx - 6} ${hy + 6} L${hx + 6} ${hy + 6} L${hx + 7} ${hy + 16} L${hx - 7} ${hy + 16} Z M${hx - 3} ${hy + 6} Q${hx} ${hy - 4} ${hx + 3} ${hy + 6}`,
  };
  return {
    legs: `${line([32, 62], [ax, ay], [bx, by])} ${line([40, 62], [cx, cy], [dx, dy])}`,
    dress: place(HAIR.dress, wide),
    arm: line([36 - 7.5 * wide, 32.5], p.elbow, p.hand),
    hair: place(HAIR.long, 0.8 + 0.2 * wide),
    other: p.away ? line([43, 32], [53, 37], [54, 23]) : line([36 + 7 * wide, 32.5], [36 + 16 * wide, 43], [41, 25]),
    phone: p.away ? place('M51 9 L58 9 L58 21 L51 21 Z') : place('M31.5 11.5 L40.5 11.5 L40.5 25.5 L31.5 25.5 Z'),
    lens: p.away ? '' : line([33.8, 14], [33.8, 14]),
    sign: (key) => (key ? place(signs[key]) : ''),
  };
}

function person(from, to = null) {
  const a = shapes(from);
  const b = to && shapes(to);
  const part = (name, look) => {
    const [one, two] = name === 'sign' ? [a.sign(from.sign), b?.sign(from.sign)] : [a[name], b?.[name]];
    if (!one) return '';
    // Cards rest in the second position, which tells more.
    const still = two ?? one;
    const move = two && two !== one
      ? `<animate attributeName="d" dur="2.4s" begin="indefinite" repeatCount="2" calcMode="spline" keyTimes="0;.5;1" keySplines=".45 0 .55 1;.45 0 .55 1" values="${two};${one};${two}"/>` : '';
    return `<path class="${look}" d="${still}">${move}</path>`;
  };
  const both = { ...from, ...to };
  return [
    both.wall ? '<path class="line faint" d="M18 4 V97"/>' : '',
    both.seat ? '<path class="line" d="M23 74 H47 M27 75 L25 96 M43 75 L45 96"/>' : '',
    '<path class="line faint" d="M8 97 H64"/>',
    part('legs', 'limb'),
    part('dress', 'line fill'),
    part('arm', 'limb edge'),
    part('arm', 'limb'),
    part('hair', 'hair'),
    part('other', 'limb edge'),
    part('other', 'limb'),
    part('phone', 'phone'),
    part('lens', 'lens'),
    part('sign', from.sign === 'heart' ? 'sign full' : from.sign === 'bag' ? 'sign soft' : 'sign'),
  ].join('');
}

/* hairstyles, seen from closer */

const CAP = 'M21 40 C18 17 27 11 36 11 C45 11 54 17 51 40 C50 31 45 26 36 22.5 C27 26 22 31 21 40 Z';
const LONG = 'M36 11 C24 11 19.5 19 20 32 L16.5 76 L55.5 76 L52 32 C52.5 19 48 11 36 11 Z';
const HAIRS = {
  straight: { behind: LONG, lines: 'M22.5 46 L21 74 M49.5 46 L51 74' },
  waves: { behind: 'M36 11 C24 11 19 18 20 30 C14 37 21 43 15 50 C9 58 17 62 13 76 L59 76 C55 62 63 58 57 50 C51 43 58 37 52 30 C53 18 48 11 36 11 Z' },
  bangs: { behind: LONG, cap: 'M21 40 C18 17 27 11 36 11 C45 11 54 17 51 40 L49 30 L23 30 Z', lines: 'M29 22 V29 M36 20 V29 M43 22 V29' },
  half: { behind: `${LONG} M30 9 A6 6 0 1 1 42 9 A6 6 0 1 1 30 9 Z`, lines: 'M24 24 Q36 16 48 24' },
  ponytail: { behind: 'M44 12 C58 6 66 22 61 42 C59 52 62 58 57 64 C53 54 54 40 50 26 Z' },
  bun: { behind: 'M27.5 8 A8.5 7 0 1 1 44.5 8 A8.5 7 0 1 1 27.5 8 Z' },
  braid: { front: 'M23 38 C15 42 15 48 22 50 C13 52 13 59 21 61 C13 63 14 70 21 72 L18 79 L27 79 L25 72 C32 70 32 63 25 61 C32 59 32 52 26 50 C32 48 31 42 25 38 Z' },
  bob: { behind: 'M36 10 C21 10 18 20 18.5 32 C18.5 42 17 48 15.5 54 C22 60 50 60 56.5 54 C55 48 53.5 42 53.5 32 C54 20 51 10 36 10 Z' },
};

function bust({ behind = '', cap = CAP, lines = '', front = '' }) {
  const path = (look, d) => (d ? `<path class="${look}" d="${d}"/>` : '');
  return [
    path('hair', behind),
    path('line fill', 'M8 98 C9 84 17 79 31 75 L31 62 L41 62 L41 75 C55 79 63 84 64 98 Z'),
    path('line fill', 'M36 17 C27 17 23 24 23.5 36 C24 50 30 58 36 58 C42 58 48 50 48.5 36 C49 24 45 17 36 17 Z'),
    path('hair', cap),
    path('parting', lines),
    path('hair', front),
    path('phone', 'M29 32 L43 32 L43 56 L29 56 Z'),
    path('lens', 'M32.4 35.6 L32.4 35.6'),
  ].join('');
}

function drawing(content) {
  const holder = document.createElement('template');
  holder.innerHTML = `<svg class="figure-art" viewBox="4 0 64 100" aria-hidden="true">${content}</svg>`;
  return holder.content.firstChild;
}

const DRAW = {
  pose: (id) => POSES[id] && person(POSES[id]),
  move: (id) => MOVES[id] && person(...MOVES[id]),
  hair: (id) => HAIRS[id] && bust(HAIRS[id]),
};

/** The drawing for a card, or nothing for choices that have none. */
export function figure(kind, id) {
  const content = DRAW[kind]?.(id);
  return content ? drawing(content) : null;
}

/** Sets the figure of a card in motion, or stops it. */
export function animate(card, on) {
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  for (const motion of card.querySelectorAll('animate')) {
    if (on && !calm) motion.beginElement();
    else motion.endElement();
  }
}
