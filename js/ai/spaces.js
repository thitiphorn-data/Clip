// Free AI demos the app can use, best first. They are run by other people, so any of them can
// change or disappear: the app reads each one's own description of its inputs and moves on to the
// next when one does not answer. To replace a dead one, edit this list.
//
// Only demos that run the original models belong here. Several popular ones run anonymous
// remixes instead: nobody can say what those do to a picture of a person, or who may sell with it.

import { AppError } from '../errors.js';
import { connect, download, findFile, run, upload } from './gradio.js';

export const SPACES = {
  dress: [
    { id: 'linoyts/Qwen-Image-Edit-2511-Fast', host: 'https://linoyts-qwen-image-edit-2511-fast.hf.space', call: '/infer', many: true },
    { id: 'black-forest-labs/FLUX.2-klein-4B', host: 'https://black-forest-labs-flux-2-klein-4b.hf.space', call: '/infer', many: true },
    { id: 'fashn-ai/fashn-vton-1.5', host: 'https://fashn-ai-fashn-vton-1-5.hf.space', many: false },
  ],
  move: [
    { id: 'zerogpu-aoti/wan2-2-fp8da-aoti-faster', host: 'https://zerogpu-aoti-wan2-2-fp8da-aoti-faster.hf.space', call: '/generate_video' },
    { id: 'linoyts/LTX-2-3-First-Last-Frame', host: 'https://linoyts-ltx-2-3-first-last-frame.hf.space', call: '/generate_video' },
    { id: 'multimodalart/wan-2-2-first-last-frame', host: 'https://multimodalart-wan-2-2-first-last-frame.hf.space', call: '/generate_video' },
  ],
};

// Problems that another Space would not have.
const TRY_NEXT = new Set(['service-down', 'service-changed', 'service', 'busy']);

// Trying a broken Space costs time and some of the free minutes, so for a while the others go first.
const REST = 30 * 60_000;
const failures = new Map(); // id → when it failed
const isResting = ({ id }) => Date.now() - (failures.get(id) ?? -Infinity) < REST;

const FILES = /image|audio|video|file|model3d/i;
const isPicture = (p) => /image|gallery|imageeditor|multimodal/i.test(p.component) && !/mask|sketch/i.test(p.parameter_name);
const name = (p) => `${p.parameter_name ?? ''} ${p.label ?? ''}`.toLowerCase();

/** The function of a Space that takes pictures and gives back the wanted kind of file. */
export function findEndpoint(space, preferred, kind) {
  const entries = Object.entries(space.endpoints);
  const works = ([, endpoint]) => endpoint.parameters.some(isPicture)
    && endpoint.returns.some((r) => (kind === 'video' ? /video|file/i : /image|gallery|file/i).test(r.component));
  const named = entries.find(([key]) => key === preferred);
  if (named && works(named)) return named;
  const best = entries.filter(works).sort((a, b) => b[1].parameters.length - a[1].parameters.length)[0];
  if (!best) throw new AppError('service-changed', { detail: 'no matching function' });
  return best;
}

/**
 * Puts our wishes into a Space's own list of inputs, by name. Anything we don't know keeps the
 * Space's default.
 *
 * @param {object[]} parameters from the Space's description
 * @param {object} wish
 * @param {object[]} wish.files uploaded pictures in order: model, products, room
 * @param {Record<string, unknown>} wish.values keyed by the words below
 */
export function fillInputs(parameters, { files, values }) {
  const pictures = parameters.filter(isPicture);
  const single = pictures.filter((p) => !/gallery|multimodal/i.test(p.component));
  const roles = new Map();
  if (single.length > 1) {
    const person = single.find((p) => /person|model|human|body|first|start|main/.test(name(p))) ?? single[0];
    const product = single.find((p) => p !== person && /garm|cloth|product|item|last|end/.test(name(p)))
      ?? single.find((p) => p !== person);
    // A second box we have nothing for stays empty if it may, and gets the same picture if not.
    roles.set(person, files[0]).set(product, files[1] ?? (/optional/.test(name(product)) ? null : files[0]));
    single.filter((p) => !roles.has(p)).forEach((p, i) => roles.set(p, files[i + 2] ?? null));
  } else if (single.length === 1) {
    roles.set(single[0], files[0]);
  }

  const size = fitSize(parameters, values);
  return parameters.map((p) => {
    if (roles.has(p)) return roles.get(p);
    if (/gallery/i.test(p.component)) return files.map((image) => ({ image, caption: null }));
    if (/multimodal/i.test(p.component)) return { text: values.prompt, files };
    const key = name(p);
    const known = (value, fallback) => (value === undefined || value === null ? fallback : value);
    const initial = p.parameter_has_default ? p.parameter_default : FILES.test(p.component) ? null : p.example_input ?? null;
    if (/negative/.test(key)) return known(values.negative, initial);
    if (/prompt|instruction|description/.test(key) && /text/i.test(p.component)) return values.prompt;
    if (/random/.test(key) && typeof initial === 'boolean') return true;
    if (/\bseed\b/.test(key)) return Math.floor(Math.random() * 2 ** 31);
    if (/duration|seconds/.test(key)) return withinRange(p, known(values.seconds, initial));
    if (/\bheight\b/.test(key)) return known(size.height, initial);
    if (/\bwidth\b/.test(key)) return known(size.width, initial);
    if (/\bsteps\b/.test(key)) return withinRange(p, known(values.steps, initial));
    if (/\bfps\b|frame_multiplier|frame_rate/.test(key)) return known(chooseFrom(p, values.fps), initial);
    if (/\bquality\b/.test(key) && rangeOf(p)) return withinRange(p, 9);
    if (/category|cloth_type|garment_type/.test(key)) return known(chooseFrom(p, values.category), initial);
    if (/rewrite|enhance|refine_prompt/.test(key) && typeof initial === 'boolean') return false;
    return initial;
  });
}

function rangeOf(parameter) {
  const range = /between (-?[\d.]+) and (-?[\d.]+)/i.exec(parameter?.type?.description ?? parameter?.python_type?.description ?? '');
  return range && [Number(range[1]), Number(range[2])];
}

function withinRange(parameter, value) {
  const range = rangeOf(parameter);
  if (!range || typeof value !== 'number') return value;
  return Math.min(range[1], Math.max(range[0], value));
}

/** Shrinks the wanted picture size to what the Space allows, keeping its shape. */
function fitSize(parameters, { width, height }) {
  if (!width || !height) return {};
  const most = (word) => rangeOf(parameters.find((p) => new RegExp(`\\b${word}\\b`).test(name(p))))?.[1] ?? Infinity;
  const scale = Math.min(1, most('width') / width, most('height') / height);
  const even = (side) => Math.round((side * scale) / 32) * 32;
  return { width: even(width), height: even(height) };
}

function chooseFrom(parameter, wanted) {
  const options = parameter.type?.enum;
  if (!wanted) return undefined;
  if (!options) return wanted;
  return options.find((option) => String(option).toLowerCase() === String(wanted));
}

/**
 * A Space quietly counts a request without a valid login against a small quota that everybody
 * shares. The person can do something about that, so it must not look like their own quota is gone.
 */
export function whoseQuota(error, token) {
  if (error.code !== 'quota') return error;
  const shared = /authenticate with a hugging face token|sign ?up|create a free account/i.test(error.detail ?? '');
  if (token && !shared) return error;
  return new AppError(token ? 'signed-out' : 'guest-quota', { ...error, detail: error.detail });
}

/**
 * Runs a job on the first Space that can do it.
 *
 * @param {'dress' | 'move'} stage
 * @param {{pictures: Blob[], values: object, needsMany?: boolean}} job
 * @param {{token?: string, signal?: AbortSignal, onStatus?: Function, skip?: string[]}} [options]
 * @returns {Promise<{blob: Blob, space: string}>}
 */
export async function runOnFreeSpace(stage, { pictures, values, needsMany = false }, { token, signal, onStatus, skip = [] } = {}) {
  const kind = stage === 'move' ? 'video' : 'image';
  const candidates = SPACES[stage]
    .filter((s) => (!needsMany || s.many !== false) && !skip.includes(s.id))
    .sort((a, b) => isResting(a) - isResting(b));
  let problem = null;
  // What the person can act on is worth more than a later "not there".
  const worth = (error) => ['quota', 'guest-quota', 'busy', 'service'].indexOf(error.code) + 1 || 9;
  for (const candidate of candidates) {
    try {
      onStatus?.({ stage: 'connect' });
      const space = await connect(candidate.host, { token, signal });
      const [call, endpoint] = findEndpoint(space, candidate.call, kind);
      onStatus?.({ stage: 'upload' });
      const files = await upload(space, pictures, { signal });
      const inputs = fillInputs(endpoint.parameters, { files, values });
      const result = await run(space, call, inputs, { signal, onStatus });
      const file = findFile(result, kind);
      if (!file) throw new AppError('service-changed', { detail: `${candidate.id} returned no ${kind}` });
      onStatus?.({ stage: 'download' });
      const blob = await download(space, file, { signal });
      failures.delete(candidate.id);
      return { blob, space: candidate.id };
    } catch (failure) {
      const error = whoseQuota(failure, token);
      console.warn(`${candidate.id}: ${error.message}`);
      // With some quota left, another Space may ask for less of it.
      const askLess = error.code !== 'signed-out' && error.left > 0;
      if (!TRY_NEXT.has(error.code) && !askLess) throw error;
      if (!askLess) failures.set(candidate.id, Date.now());
      if (!problem || worth(error) < worth(problem)) problem = error;
    }
  }
  throw problem ?? new AppError('service-down');
}
