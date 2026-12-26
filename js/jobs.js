// The steps from photos to a finished clip. The result of every step is kept, so a clip that stops
// halfway continues from there instead of using up the free AI quota again.

import { currentToken, readAccount } from './ai/account.js';
import {
  MOTION_AVOID, REMOVALS, dressPrompt, editPrompt, findHair, findMove, findPart, findStrength, motionPrompt, wantsMore,
} from './ai/prompts.js';
import { runOnFreeSpace } from './ai/spaces.js';
import { AppError, explain } from './errors.js';
import { preparePhoto } from './photos.js';
import { dropUnused, erase, loadFile, newId, readAll, saveFile, write } from './store.js';
import { FACE_FINDER } from './studio/faces.js';
import { hairColour } from './studio/hair.js';
import { keepRest } from './studio/keep.js';
import { renderClip, withoutFace } from './studio/render.js';
import { loadFinder } from './studio/vision.js';

const clips = new Map();
const line = [];
const watchers = new Set();
let current = null;
let extraFiles = () => [];

/** Hears about every change: {id, kind: 'change' | 'progress' | 'removed'} */
export function watchClips(listener) {
  watchers.add(listener);
  return () => watchers.delete(listener);
}

const tell = (id, kind) => watchers.forEach((listener) => listener({ id, kind }));

export const getClip = (id) => clips.get(id);
export const listClips = () => [...clips.values()].sort((a, b) => b.createdAt - a.createdAt);
export const isBusy = (clip) => clip.state === 'working' || clip.state === 'waiting';

async function update(clip, changes) {
  Object.assign(clip, changes, { status: null });
  const { status, ...stored } = clip;
  await write('clips', clip.id, stored);
  tell(clip.id, 'change');
}

/** @param {() => string[]} otherFiles stored files in use outside of clips, such as the draft */
export async function loadClips(otherFiles) {
  extraFiles = otherFiles;
  for (const clip of await readAll('clips')) {
    clips.set(clip.id, { ...clip, status: null });
    if (isBusy(clip)) await update(clips.get(clip.id), { state: 'stopped', error: explain(new AppError('stopped')) });
  }
  await tidy();
}

async function tidy() {
  const used = [...clips.values()].flatMap(({ inputs, files, past = [], edit, lastEdit }) => [
    inputs.pose, inputs.room, inputs.music, ...inputs.products, ...Object.values(files), ...past.map(({ still }) => still), edit?.marked, lastEdit?.marked,
  ]);
  await dropUnused([...used, ...extraFiles()].filter(Boolean));
}

/**
 * @param {object} request
 * @param {object} request.inputs  stored file ids: pose, products[], room, music
 * @param {object} [request.files] already finished parts: still or video
 * @param {object} request.options part, stance, stanceNote, hair, hairNote, dressNote, move, note,
 *        strength, engine ('ai' | 'device'), rounds, preview
 * @param {object} [request.edit]  something to change in the still first: kind ('remove' | 'hair' |
 *        'pose'), things, note, marked (the still with paint over the thing), hair, stance
 */
export async function addClip({ inputs, files = {}, options, edit = null, musicName }) {
  const clip = {
    id: newId(),
    createdAt: Date.now(),
    state: 'waiting',
    step: null,
    status: null,
    inputs: { pose: null, products: [], room: null, music: null, ...inputs },
    files: { still: null, video: null, clip: null, poster: null, ...files },
    options: {
      part: 'auto', stance: 'keep', stanceNote: '', hair: 'keep', hairNote: '', dressNote: '', move: 'hem', note: '', strength: 'normal', engine: 'ai', rounds: 1, preview: false, ...options,
    },
    edit,
    lastEdit: null,
    past: [], // the still and the pose from before each change
    faceless: [], // the stills that were looked at and show nothing of the face
    musicName,
    motion: files.video ? 'own' : null,
    notice: null,
    error: null,
    seconds: null,
  };
  clips.set(clip.id, clip);
  await continueClip(clip.id);
  return clip.id;
}

/** Puts a clip (back) in line, optionally with other choices or with some parts redone. */
export async function continueClip(id, { inputs, files, options, ...rest } = {}) {
  const clip = clips.get(id);
  if (!clip || current?.id === id) return;
  await update(clip, {
    ...rest,
    inputs: { ...clip.inputs, ...inputs },
    files: { ...clip.files, ...files },
    options: { ...clip.options, ...options },
    state: 'waiting',
    error: null,
  });
  if (!line.includes(id)) line.push(id);
  next();
}

const before = ({ files, options, past }) => ({
  files: { ...files, still: past.at(-1).still },
  options: { ...options, ...past.at(-1).pose },
  past: past.slice(0, -1),
});

/** Back to the picture from before the last change, or from before the one that did not work out. */
export async function undoEdit(id) {
  const clip = clips.get(id);
  if (!clip || isBusy(clip)) return;
  if (clip.edit) await update(clip, { edit: null, error: null, state: 'review' });
  else if (clip.past?.length) await update(clip, { ...before(clip), lastEdit: null });
  await tidy();
}

/** The same change once more, starting from the same picture. The result is different each time. */
export function redoEdit(id) {
  const clip = clips.get(id);
  return continueClip(id, { ...before(clip), edit: clip.lastEdit });
}

export async function stopClip(id) {
  if (current?.id === id) {
    current.controller.abort(new AppError('stopped'));
    return;
  }
  const at = line.indexOf(id);
  if (at >= 0) line.splice(at, 1);
  const clip = clips.get(id);
  if (clip && isBusy(clip)) await update(clip, { state: 'stopped', error: explain(new AppError('stopped')) });
}

export async function deleteClip(id) {
  await stopClip(id);
  clips.delete(id);
  await erase('clips', id);
  tell(id, 'removed');
  await tidy();
}

async function next() {
  if (current || !line.length) return;
  const id = line.shift();
  const clip = clips.get(id);
  if (!clip) {
    next();
    return;
  }
  current = { id, controller: new AbortController() };
  const { signal } = current.controller;
  const awake = keepAwake();
  try {
    await work(clip, signal);
  } catch (error) {
    if (error.code !== 'stopped') console.warn(error);
    await rememberQuota(error);
    if (clips.has(id)) await update(clip, { state: 'stopped', error: explain(error) });
  } finally {
    current = null;
    awake.end();
    await tidy().catch(() => {});
    next();
  }
}

/** Where in the picture a change belongs, so that the AI cannot change anything else on the side. */
function placeOf({ kind, things = [], note }, paint) {
  if (kind === 'hair') return { on: 'head' };
  if (kind !== 'remove') return { on: 'person' };
  const worn = things.every((id) => REMOVALS.find((thing) => thing.id === id)?.worn);
  if (note || !worn) return {}; // it can be anywhere
  return { paint, on: things.length ? 'person' : undefined };
}

async function work(clip, signal) {
  const { inputs, files, options, edit } = clip;
  await update(clip, { state: 'working', step: edit ? 'edit' : files.still || files.video ? clip.step : 'dress' });
  const report = (status) => {
    clip.status = status;
    tell(clip.id, 'progress');
  };
  const ai = (stage, job) => steady(
    async () => runOnFreeSpace(stage, job, { token: await currentToken(), signal, onStatus: report }),
    signal,
  );
  const paint = async ({ pictures, prompt, category = null, needsMany = true }) => {
    const { blob, space } = await ai('dress', { pictures, values: { prompt, width: 928, height: 1664, category }, needsMany });
    return { picture: await preparePhoto(blob, 2048, 0.94), space };
  };
  // The finder of faces is a big file. Fetching it now means no wait later.
  loadFinder(FACE_FINDER).catch(() => {});

  /** Everything but the change itself stays as it was in the old picture. */
  const change = async (still, wish, marked) => {
    const { picture, space } = await paint({ pictures: [marked ?? still], prompt: editPrompt({ ...wish, painted: Boolean(marked) }) });
    const joined = await keepRest(still, picture, placeOf(wish, marked)).catch((error) => {
      console.warn('join', error);
      return picture;
    });
    return { picture: joined, space };
  };

  /** The video starts from this picture, so nothing of the face may be seen in it already. */
  const hideFace = async (still) => {
    const plain = await withoutFace(still);
    if (plain.face !== 'covered') return plain.picture;
    report({ stage: 'face' });
    try {
      const { picture } = await change(still, { kind: 'face' });
      const again = await withoutFace(picture);
      if (again.face !== 'covered') return again.picture;
    } catch (error) {
      if (error.code === 'stopped') throw error;
      console.warn('hide face', error);
    }
    return plain.picture;
  };
  const faceless = clip.faceless ?? [];

  /** A new hairstyle keeps the old colour. One described in the person's own words may name another. */
  const colourFor = async (hair, picture) => (findHair(hair).text
    ? hairColour(picture).catch((error) => { console.warn('hair', error); return null; })
    : null);

  if (edit) {
    const { stance, marked, ...wish } = edit;
    const old = await loadFile(files.still);
    const result = await change(
      old,
      { ...wish, pose: stance ?? options.stance, hairColour: await colourFor(wish.hair, old) },
      marked && await loadFile(marked),
    );
    const still = await saveFile(await hideFace(result.picture));
    await update(clip, {
      files: { ...files, still },
      faceless: [...faceless, still],
      past: [...(clip.past ?? []), { still: files.still, pose: { stance: options.stance, stanceNote: options.stanceNote } }],
      options: { ...options, ...(edit.kind === 'pose' && { stance, stanceNote: edit.note }) },
      edit: null,
      lastEdit: edit,
      dressedBy: result.space,
      state: 'review',
      step: null,
    });
    return;
  }

  if (!files.still && !files.video) {
    const pictures = await Promise.all([inputs.pose, ...inputs.products, inputs.room].filter(Boolean).map(loadFile));
    const hasRoom = Boolean(inputs.room);
    const looks = {
      pose: options.stance,
      poseNote: options.stanceNote,
      hair: options.hair,
      hairNote: options.hairNote,
      hairColour: await colourFor(options.hair, pictures[0]),
    };
    const result = await paint({
      pictures,
      prompt: dressPrompt({ products: inputs.products.length, hasRoom, part: options.part, ...looks, note: options.dressNote }),
      category: findPart(options.part).category,
      needsMany: hasRoom || inputs.products.length > 1 || options.part === 'extra' || wantsMore(looks),
    });
    files.still = await saveFile(await hideFace(result.picture));
    await update(clip, { dressedBy: result.space, faceless: [...faceless, files.still] });
    if (options.preview) {
      await update(clip, { state: 'review' });
      return;
    }
  }

  // A picture that the person brought, or one from before this check was made.
  if (!files.video && !clip.faceless?.includes(files.still)) {
    files.still = await saveFile(await hideFace(await loadFile(files.still)));
    await update(clip, { faceless: [...faceless, files.still] });
  }

  if (!files.video && options.engine === 'ai') {
    await update(clip, { step: 'move', notice: null });
    try {
      const { blob, space } = await ai('move', {
        pictures: [await loadFile(files.still)],
        values: {
          prompt: motionPrompt({ ...options, pose: options.stance }), negative: MOTION_AVOID, seconds: 5, steps: 4, fps: 32, width: 576, height: 1024,
        },
      });
      files.video = await saveFile(blob);
      await update(clip, { motion: 'ai', movedBy: space });
    } catch (error) {
      // The clip still gets made: the phone moves the picture instead.
      if (error.code === 'stopped') throw error;
      await rememberQuota(error);
      await update(clip, { notice: explain(error) });
    }
  }

  await update(clip, { step: 'cut' });
  const music = await loadFile(inputs.music);
  const source = files.video
    ? { video: await loadFile(files.video), loop: true }
    : { image: await loadFile(files.still), move: findMove(options.move).device, strength: findStrength(options.strength).amount };
  const result = await steady(() => renderClip(
    { ...source, music, rounds: options.rounds },
    { signal, onProgress: (share) => report({ stage: 'work', share }) },
  ), signal);
  files.clip = await saveFile(result.blob);
  files.poster = await saveFile(result.poster);
  await update(clip, {
    state: 'done',
    step: null,
    motion: files.video ? clip.motion ?? 'own' : 'device',
    face: result.face,
    seconds: result.seconds,
    finishedAt: Date.now(),
  });
}

/** Tries once more when the first try died because the phone was locked or showed another app. */
async function steady(task, signal) {
  let wasHidden = document.hidden;
  const note = () => { wasHidden ||= document.hidden; };
  document.addEventListener('visibilitychange', note);
  try {
    return await task();
  } catch (error) {
    const final = ['stopped', 'quota', 'guest-quota', 'signed-out'].includes(error.code);
    const interrupted = error.code === 'connection' || (wasHidden && !final);
    if (!interrupted || signal.aborted) throw error;
    await visible(signal);
    return task();
  } finally {
    document.removeEventListener('visibilitychange', note);
  }
}

function visible(signal) {
  if (!document.hidden) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const check = () => {
      if (document.hidden) return;
      document.removeEventListener('visibilitychange', check);
      resolve();
    };
    document.addEventListener('visibilitychange', check);
    signal.addEventListener('abort', () => reject(signal.reason), { once: true });
  });
}

async function rememberQuota({ code, retryAt }) {
  if (code === 'quota' && retryAt && await readAccount()) await write('settings', 'quota', { until: retryAt });
}

function keepAwake() {
  let lock = null;
  let over = false;
  const ask = async () => {
    if (over || document.hidden) return;
    lock = await navigator.wakeLock?.request('screen').catch(() => null);
    if (over) lock?.release();
  };
  ask();
  document.addEventListener('visibilitychange', ask);
  return {
    end() {
      over = true;
      document.removeEventListener('visibilitychange', ask);
      lock?.release().catch(() => {});
    },
  };
}
