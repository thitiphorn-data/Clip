// Along with a new hairstyle an AI likes to give the hair a new colour. Asking for "the same colour"
// is not enough, so the colour is measured here and said by its name.

import { readPicture } from '../photos.js';
import { whereIsWho } from './faces.js';

/**
 * @param {number[]} rgb each 0..255
 * @returns {string} what people call hair of this colour, in the light of a room
 */
export function nameHair([r, g, b]) {
  const most = Math.max(r, g, b);
  const range = most - Math.min(r, g, b);
  const light = 0.299 * r + 0.587 * g + 0.114 * b;
  const strong = range / (most || 1);
  if (light < 12 || (light < 24 && strong < 0.3)) return 'black';
  if (strong < 0.14) return light < 60 ? 'black' : light < 150 ? 'dark grey' : 'silver grey';
  const turn = most === r ? ((g - b) / range + 6) % 6 : most === g ? (b - r) / range + 2 : (r - g) / range + 4;
  const hue = turn * 60;
  if (hue > 70 && hue < 340) {
    if (light < 40) return 'black';
    const name = hue < 165 ? 'green' : hue < 255 ? 'blue' : hue < 295 ? 'purple' : 'pink';
    return light < 80 ? `dark ${name}` : name;
  }
  if (light < 45) return 'very dark brown, almost black';
  if ((hue < 14 || hue >= 340) && strong > 0.55) return light < 80 ? 'dark red' : 'red';
  if (light < 80) return 'dark brown';
  if (light < 120) return 'brown';
  return light < 165 ? 'light brown' : 'blonde';
}

/**
 * @param {Blob} picture of a person
 * @returns {Promise<string | null>} the name of the colour, null when there is hardly any hair to see
 */
export async function hairColour(picture) {
  const image = await readPicture(picture);
  const scale = 512 / Math.max(image.width, image.height);
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(image.width * scale);
  canvas.height = Math.round(image.height * scale);
  const context = canvas.getContext('2d', { willReadFrequently: true });
  context.imageSmoothingQuality = 'high';
  context.drawImage(image, 0, 0, canvas.width, canvas.height);
  image.close();
  const { hair } = await whereIsWho(canvas, canvas.width, canvas.height);
  const { data } = context.getImageData(0, 0, canvas.width, canvas.height);
  const points = [];
  for (let i = 0; i < data.length / 4; i++) if (hair(i)) points.push(i * 4);
  if (points.length < 40) return null;
  // Most of it lies in its own shadow. The lighter quarter is what the eye takes for the colour.
  return nameHair([0, 1, 2].map((c) => points.map((i) => data[i + c]).sort((a, b) => a - b)[Math.floor(points.length * 0.75)]));
}
