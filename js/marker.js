// Painting over a thing in a picture with a finger.

import { readPicture } from './photos.js';
import { findRest } from './studio/spread.js';
import { h } from './ui.js';

/** A colour that hardly occurs in photos and that the instructions for the AI name: bright pink. */
const PAINT = '#ff1493';

/** Widths of the brush, as shares of the picture's width. */
export const BRUSHES = [
  { id: 0.045, label: 'เล็ก' },
  { id: 0.09, label: 'กลาง' },
  { id: 0.17, label: 'ใหญ่' },
];

const sheet = (width, height) => h('canvas', { width, height });

const SMALL = 256; // long side of the copy that gets searched for the rest of a thing

/**
 * Draws the strokes in solid paint, and dots on the points of `rest`, which belong to a grid.
 * `extra` makes all of it a little wider than what was seen.
 */
function paintOn(context, strokes, { width, height }, { rest = [], grid = null, extra = 0 } = {}) {
  context.strokeStyle = context.fillStyle = PAINT;
  context.lineCap = context.lineJoin = 'round';
  for (const { size, points } of strokes) {
    context.lineWidth = (size + extra) * width;
    context.beginPath();
    points.forEach(([x, y], i) => context[i ? 'lineTo' : 'moveTo'](x * width, y * height));
    if (points.length === 1) context.lineTo(points[0][0] * width + 0.1, points[0][1] * height);
    context.stroke();
  }
  if (!rest.length) return;
  const step = width / grid.width;
  const radius = 1.3 * step + (extra * width) / 2;
  context.beginPath();
  for (const i of rest) {
    const [x, y] = [((i % grid.width) + 0.5) * step, (Math.floor(i / grid.width) + 0.5) * (height / grid.height)];
    context.moveTo(x + radius, y);
    context.arc(x, y, radius, 0, 2 * Math.PI);
  }
  context.fill();
}

/**
 * @param {Blob} blob the picture
 * @param {{size?: number, onChange?: () => void}} [options]
 */
export async function createMarker(blob, { size = BRUSHES[1].id, onChange = () => {} } = {}) {
  const picture = await readPicture(blob);
  const scale = Math.min(1, 1000 / picture.height);
  const view = h('canvas', {
    class: 'marker',
    width: Math.round(picture.width * scale),
    height: Math.round(picture.height * scale),
    role: 'img',
    'aria-label': 'ภาพนางแบบ ใช้นิ้วระบายทับของที่จะลบ หรือเลือกจากรายการข้างล่างแทนก็ได้',
  });
  const context = view.getContext('2d', { alpha: false });
  const plain = sheet(view.width, view.height);
  plain.getContext('2d', { alpha: false }).drawImage(picture, 0, 0, view.width, view.height);
  const layer = sheet(view.width, view.height);
  const share = SMALL / Math.max(picture.width, picture.height);
  const grid = sheet(Math.round(picture.width * share), Math.round(picture.height * share));
  const search = grid.getContext('2d', { willReadFrequently: true });
  search.imageSmoothingQuality = 'high';
  search.drawImage(picture, 0, 0, grid.width, grid.height);
  const colours = search.getImageData(0, 0, grid.width, grid.height).data;
  const strokes = [];
  let rest = []; // what the finger missed, see spread.js
  let stroke = null;
  let due = false;

  function show() {
    due = false;
    const paint = layer.getContext('2d');
    paint.clearRect(0, 0, layer.width, layer.height);
    paintOn(paint, strokes, layer, { rest, grid });
    context.drawImage(plain, 0, 0);
    context.globalAlpha = 0.62; // what is under the paint stays visible
    context.drawImage(layer, 0, 0);
    context.globalAlpha = 1;
  }
  const showSoon = () => { if (!due) { due = true; requestAnimationFrame(show); } };

  function finishEdges() {
    search.clearRect(0, 0, grid.width, grid.height);
    paintOn(search, strokes, grid);
    const { data } = search.getImageData(0, 0, grid.width, grid.height);
    rest = findRest(colours, Uint8Array.from({ length: data.length / 4 }, (_, i) => (data[i * 4 + 3] > 127 ? 1 : 0)), grid.width, grid.height);
  }

  const place = ({ clientX, clientY }) => {
    const box = view.getBoundingClientRect();
    return [(clientX - box.left) / box.width, (clientY - box.top) / box.height];
  };
  view.addEventListener('pointerdown', (event) => {
    if (!event.isPrimary || event.button > 0) return;
    event.preventDefault();
    view.setPointerCapture(event.pointerId);
    stroke = { size, points: [place(event)] };
    strokes.push(stroke);
    showSoon();
  });
  view.addEventListener('pointermove', (event) => {
    if (!stroke || !event.isPrimary) return;
    const steps = event.getCoalescedEvents?.() ?? [];
    stroke.points.push(...(steps.length ? steps : [event]).map(place));
    showSoon();
  });
  const lift = () => {
    if (!stroke) return;
    stroke = null;
    finishEdges();
    showSoon();
    onChange();
  };
  view.addEventListener('pointerup', lift);
  view.addEventListener('pointercancel', lift);
  show();

  return {
    view,
    get empty() { return strokes.length === 0; },
    set size(value) { size = value; },
    undo() { strokes.pop(); finishEdges(); show(); onChange(); },
    /** The picture in its own size with solid paint on it. */
    async marked() {
      const full = sheet(picture.width, picture.height);
      const paint = full.getContext('2d', { alpha: false });
      paint.drawImage(picture, 0, 0);
      paintOn(paint, strokes, full, { rest, grid, extra: 0.012 });
      const result = await new Promise((resolve) => full.toBlob(resolve, 'image/jpeg', 0.95));
      full.width = full.height = 0;
      return result;
    },
    close() {
      picture.close();
      for (const canvas of [view, plain, layer, grid]) canvas.width = canvas.height = 0;
    },
  };
}
